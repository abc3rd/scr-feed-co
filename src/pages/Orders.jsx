import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, X } from "lucide-react";
import { api, STORES } from "@/lib/api";
import { indexProducts } from "@/lib/format";
import { setPendingReorder } from "@/lib/deepLink";
import { useSession } from "@/lib/SessionContext";
import OrdersSection from "@/components/dashboard/OrdersSection";
import PastOrderPicker from "@/components/orders/PastOrderPicker";
import BulkAddBar from "@/components/orders/BulkAddBar";
import PullToRefresh from "@/components/dashboard/PullToRefresh";

export default function Orders() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const handleRefresh = async () => { await queryClient.invalidateQueries({ queryKey: ["dashboard"] }); };
  const { customer } = useSession();
  const store = customer?.preferredStore || STORES[0];
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState({});

  const results = useQueries({
    queries: STORES.map((loc) => ({
      queryKey: ["dashboard", loc],
      queryFn: () => api.getDashboard(loc),
    })),
  });
  const isLoading = results.some((r) => r.isLoading);
  const error = results.find((r) => r.error)?.error;
  const activeOrders = results.flatMap((r) => r.data?.activeOrders || []);
  const pastOrders = results.flatMap((r) => r.data?.pastOrders || []);

  const productIndex = indexProducts(results[STORES.indexOf(store)]?.data);
  const picked = Object.values(selected);
  const addable = picked
    .map((l) => {
      const p = productIndex[l.sku];
      if (!p || p.available <= 0) return null;
      return { sku: l.sku, name: p.name, size: p.size, price: p.price, qty: Math.min(l.qty, p.available) };
    })
    .filter(Boolean);
  const skipped = picked.length - addable.length;
  const note =
    picked.length === 0
      ? ""
      : addable.length === 0
        ? `Nothing you picked is in stock at ${store}.`
        : skipped > 0
          ? `${skipped} not available at ${store}`
          : "";

  const toggle = (line) =>
    setSelected((s) => {
      const next = { ...s };
      if (next[line.sku]) delete next[line.sku];
      else next[line.sku] = line;
      return next;
    });

  const cancel = () => { setSelecting(false); setSelected({}); };

  const addToCart = () => {
    if (!addable.length) return;
    setPendingReorder({ location: store, lines: addable });
    navigate("/");
  };

  return (
    <PullToRefresh onRefresh={handleRefresh}>
    <div className="pt-4 space-y-8">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-5xl leading-none">Orders</h1>
          <p className="text-muted-foreground mt-2">All your active and past orders across stores.</p>
        </div>
        {pastOrders.length > 0 && (
          <button
            type="button"
            onClick={selecting ? cancel : () => setSelecting(true)}
            className={`h-11 px-4 rounded-2xl font-bold flex items-center gap-2 select-none active:opacity-80 shrink-0 ${selecting ? "bg-secondary text-foreground" : "bg-primary text-primary-foreground"}`}
          >
            {selecting ? <><X className="h-4 w-4" aria-hidden="true" /> Cancel</> : <><ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Select items</>}
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <div className="w-8 h-8 border-4 border-border border-t-primary rounded-full animate-spin" />
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl bg-card border border-border p-5 text-center">
          <p className="font-semibold text-destructive">{error.message}</p>
        </div>
      ) : (
        <div className="space-y-9">
          <OrdersSection title="Active orders" orders={activeOrders} emptyText="No active orders." />
          {selecting ? (
            <PastOrderPicker orders={pastOrders} selected={selected} onToggle={toggle} />
          ) : (
            <OrdersSection title="Past orders" orders={pastOrders} emptyText="No past orders yet." />
          )}
        </div>
      )}

      {selecting && (
        <BulkAddBar count={addable.length} note={note} onAdd={addToCart} />
      )}
    </div>
    </PullToRefresh>
  );
}