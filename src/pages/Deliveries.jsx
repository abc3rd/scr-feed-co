import React, { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Star, Clock, ChevronRight, Truck, Zap, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { formatDate } from "@/lib/format";
import BackHeader from "@/components/layout/BackHeader";
import DeliveryScheduleSheet from "@/components/deliveries/DeliveryScheduleSheet";
import DeliveryScoreboard from "@/components/deliveries/DeliveryScoreboard";
import PullToRefresh from "@/components/dashboard/PullToRefresh";
import { useToast } from "@/components/ui/use-toast";

const STORE_FILTERS = [["all", "All"], ["LaBelle", "LaBelle"], ["Fort Myers", "Fort Myers"]];

const starsFirst = (a, b) =>
  (b.customer.memberTier === "stars") - (a.customer.memberTier === "stars") ||
  a.customer.name.localeCompare(b.customer.name);

const byDateSlot = (a, b) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : (a.delivery_slot || "zz").localeCompare(b.delivery_slot || "zz");

export default function Deliveries() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [store, setStore] = useState("all");
  const [scheduling, setScheduling] = useState(null);
  const [autoBusy, setAutoBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["deliveries"],
    queryFn: () => api.getDeliveries(),
    enabled: user?.role === "admin",
  });

  const deliveries = data?.deliveries || [];
  const slots = data?.slots || [];

  const filtered = useMemo(
    () => deliveries.filter((d) => store === "all" || d.location === store),
    [deliveries, store]
  );
  const unscheduled = useMemo(() => filtered.filter((d) => !d.date).sort(starsFirst), [filtered]);
  const scheduled = useMemo(() => filtered.filter((d) => d.date).sort(byDateSlot), [filtered]);
  const groups = useMemo(() => {
    const map = new Map();
    for (const d of scheduled) {
      if (!map.has(d.date)) map.set(d.date, []);
      map.get(d.date).push(d);
    }
    return [...map.entries()];
  }, [scheduled]);

  const toggleStar = async (delivery) => {
    const next = delivery.customer.memberTier === "stars" ? "standard" : "stars";
    try {
      await api.setMemberTier(delivery.user_id, next);
      queryClient.invalidateQueries({ queryKey: ["deliveries"] });
    } catch (e) {
      toast({ title: "Couldn't update membership", description: e.message });
    }
  };

  const onScheduled = async (id, date, slotId) => {
    await api.scheduleDelivery(id, date, slotId);
    setScheduling(null);
    queryClient.invalidateQueries({ queryKey: ["deliveries"] });
    toast({ title: "Delivery scheduled" });
  };

  const autoAssign = async () => {
    setAutoBusy(true);
    try {
      const res = await api.autoScheduleStars();
      queryClient.invalidateQueries({ queryKey: ["deliveries"] });
      toast({ title: `${res.assigned} order${res.assigned === 1 ? "" : "s"} auto-assigned`, description: "Stars Club members get the next available slot." });
    } catch (e) {
      toast({ title: "Couldn't auto-assign", description: e.message });
    } finally {
      setAutoBusy(false);
    }
  };

  const handleRefresh = async () => { await queryClient.invalidateQueries({ queryKey: ["deliveries"] }); };

  const itemCount = (d) => (d.lines || []).reduce((n, l) => n + (l.qty || 0), 0);

  const Row = ({ d }) => (
    <li className="rounded-2xl bg-card border border-border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold truncate">{d.customer.name}</p>
            <button
              type="button"
              onClick={() => toggleStar(d)}
              aria-pressed={d.customer.memberTier === "stars"}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                d.customer.memberTier === "stars"
                  ? "bg-yellow-300/40 text-foreground"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              <Star className="h-3 w-3" aria-hidden="true" />
              {d.customer.memberTier === "stars" ? "Stars" : "Mark Stars"}
            </button>
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {d.location} · {d.fulfillment === "delivery" ? "Delivery" : "Pickup"} · {itemCount(d)} item{itemCount(d) === 1 ? "" : "s"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setScheduling(d)}
          className="shrink-0 inline-flex items-center gap-1 h-10 px-3 rounded-xl bg-primary text-primary-foreground text-sm font-bold"
        >
          {d.date ? "Edit" : "Schedule"}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {d.date && (
        <p className="mt-3 text-sm text-muted-foreground flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {formatDate(d.date)} · {slots.find((s) => s.id === d.delivery_slot)?.label || "Slot TBD"}
        </p>
      )}
    </li>
  );

  return (
    <PullToRefresh onRefresh={handleRefresh}>
    <div>
      <BackHeader title="Scheduling" />
      <div className="flex gap-1 p-1 rounded-2xl bg-secondary mt-2">
        {STORE_FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setStore(key)}
            className={`flex-1 h-10 rounded-xl text-sm font-semibold ${
              store === key ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {data?.stats && <DeliveryScoreboard stats={data.stats} />}

      {isLoading ? (
        <p role="status" className="py-10 text-center text-muted-foreground">Loading deliveries…</p>
      ) : error ? (
        <p role="alert" className="py-10 text-center text-destructive font-medium">{error.message}</p>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">No delivery orders to schedule.</p>
      ) : (
        <div className="mt-5 space-y-8">
          {unscheduled.length > 0 && (
            <section>
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="font-heading text-2xl tracking-wide">Unscheduled · {unscheduled.length}</h2>
                <button
                  type="button"
                  onClick={autoAssign}
                  disabled={autoBusy}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-primary text-primary-foreground text-sm font-bold disabled:opacity-50"
                >
                  {autoBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Zap className="h-4 w-4" aria-hidden="true" />}
                  Auto-assign priority
                </button>
              </div>
              <ul className="space-y-3">
                {unscheduled.map((d) => <Row key={d.id} d={d} />)}
              </ul>
            </section>
          )}
          {groups.map(([date, list]) => (
            <section key={date}>
              <h2 className="font-heading text-2xl tracking-wide mb-3 flex items-center gap-2">
                <Truck className="h-5 w-5 text-primary" aria-hidden="true" />
                {formatDate(date)}
              </h2>
              <ul className="space-y-3">
                {list.map((d) => <Row key={d.id} d={d} />)}
              </ul>
            </section>
          ))}
        </div>
      )}

      <DeliveryScheduleSheet
        open={!!scheduling}
        onOpenChange={(o) => !o && setScheduling(null)}
        delivery={scheduling}
        slots={slots}
        onConfirm={onScheduled}
      />
    </div>
    </PullToRefresh>
  );
}