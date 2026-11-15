import React, { useState } from "react";
import { ChevronDown, Check } from "lucide-react";
import StatusChip from "@/components/dashboard/StatusChip";
import { formatDate } from "@/lib/format";

export default function PastOrderPicker({ orders, selected, onToggle }) {
  const [openId, setOpenId] = useState(null);
  return (
    <section aria-label="Past orders">
      <h2 className="font-heading text-3xl tracking-wide mb-3">Past orders</h2>
      {orders.length ? (
        <ul className="space-y-2">
          {orders.map((o) => {
            const open = openId === o.id;
            const picked = (o.lines || []).filter((l) => selected[l.sku]).length;
            return (
              <li key={o.id} className="rounded-2xl bg-card border border-border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : o.id)}
                  aria-expanded={open}
                  className="w-full flex items-center gap-3 p-4 text-left select-none active:opacity-80"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold">{o.id}</span>
                      <StatusChip status={o.status} />
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">
                      {o.location} · {o.fulfillment === "delivery" ? "Delivery" : "Pickup"} · {formatDate(o.date)}
                    </p>
                    {picked > 0 && <p className="text-xs font-semibold text-primary mt-1">{picked} selected</p>}
                  </div>
                  <ChevronDown className={`h-5 w-5 text-muted-foreground shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {open && (
                  <ul className="border-t border-border divide-y divide-border">
                    {(o.lines || []).map((l) => {
                      const on = !!selected[l.sku];
                      return (
                        <li key={l.sku}>
                          <button
                            type="button"
                            onClick={() => onToggle(l)}
                            aria-pressed={on}
                            className="w-full flex items-center gap-3 px-4 py-3 text-left select-none active:opacity-80"
                          >
                            <span className={`h-6 w-6 shrink-0 rounded-md border-2 grid place-items-center ${on ? "bg-primary border-primary text-primary-foreground" : "border-input"}`}>
                              {on && <Check className="h-4 w-4" aria-hidden="true" />}
                            </span>
                            <span className="min-w-0 flex-1 text-sm">
                              {l.qty} × {l.name}{l.size ? ` · ${l.size}` : ""}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground rounded-2xl border border-dashed border-border p-4">No past orders yet.</p>
      )}
    </section>
  );
}