import React, { useState, useEffect } from "react";
import { Loader2, Lock } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { tomorrowISO } from "@/lib/format";

export default function DeliveryScheduleSheet({ open, onOpenChange, delivery, slots, onConfirm }) {
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (delivery) {
      setDate(delivery.date || tomorrowISO());
      const isStars = delivery.customer.memberTier === "stars";
      setSlotId(delivery.delivery_slot || (isStars ? "08-10" : ""));
    }
  }, [delivery]);

  if (!delivery) return null;

  const isStars = delivery.customer.memberTier === "stars";
  const valid = date && slotId && date >= tomorrowISO();

  const submit = async () => {
    setBusy(true);
    try {
      await onConfirm(delivery.id, date, slotId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92vh] overflow-y-auto rounded-t-3xl bg-background px-4"
        style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}
      >
        <div className="max-w-xl mx-auto">
          <SheetHeader className="text-left">
            <SheetTitle className="font-heading text-4xl tracking-wide font-normal">
              {delivery.fulfillment === "pickup" ? "Schedule pickup" : "Schedule delivery"}
            </SheetTitle>
            <SheetDescription>{delivery.customer.name} · {delivery.location}</SheetDescription>
          </SheetHeader>

          {!isStars && (
            <p className="mt-3 text-sm text-muted-foreground">
              Early slots are reserved for SCR Stars Club members.
            </p>
          )}

          <div className="mt-4">
            <label htmlFor="delivery-date" className="block font-semibold mb-2">Delivery date</label>
            <input
              id="delivery-date"
              type="date"
              min={tomorrowISO()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full h-14 rounded-2xl border-2 border-input bg-card px-4 text-lg focus:border-primary"
            />
          </div>

          <div className="mt-4">
            <label className="block font-semibold mb-2">Time slot</label>
            <div className="grid grid-cols-2 gap-2">
              {slots.map((s) => {
                const locked = !isStars && s.starsOnly;
                const active = slotId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={locked}
                    onClick={() => setSlotId(s.id)}
                    className={`h-14 rounded-2xl border-2 flex items-center justify-center gap-1 text-sm font-semibold ${
                      active
                        ? "border-primary bg-accent text-accent-foreground"
                        : locked
                        ? "border-border bg-secondary text-muted-foreground opacity-60"
                        : "border-input bg-card"
                    }`}
                  >
                    {locked ? (
                      <>
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        Stars only
                      </>
                    ) : (
                      s.label
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={submit}
            disabled={!valid || busy}
            className="mt-5 w-full h-14 rounded-2xl bg-primary text-primary-foreground text-lg font-bold flex items-center justify-center gap-2 disabled:opacity-40"
          >
            {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
            Confirm schedule
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}