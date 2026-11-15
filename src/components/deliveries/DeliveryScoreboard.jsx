import React from "react";
import { Zap, Users, Truck, Package } from "lucide-react";

export default function DeliveryScoreboard({ stats }) {
  const {
    autoDeliveries = 0,
    autoPickups = 0,
    staffDeliveries = 0,
    staffPickups = 0,
  } = stats || {};
  const autoTotal = autoDeliveries + autoPickups;
  const staffTotal = staffDeliveries + staffPickups;
  const total = autoTotal + staffTotal;

  const lead =
    total === 0 ? "none" : autoTotal === staffTotal ? "tied" : autoTotal > staffTotal ? "auto" : "staff";
  const tagline =
    total === 0
      ? "No assignments yet today — let's get going!"
      : lead === "tied"
      ? "Neck and neck — all square today!"
      : lead === "auto"
      ? "Automation is in the lead today!"
      : "Staff are pulling ahead today!";

  const Side = ({ label, icon, deliveries, pickups, total: t, leading }) => (
    <div
      className={`flex-1 rounded-2xl border-2 p-4 ${
        leading ? "border-primary bg-accent" : "border-border bg-card"
      }`}
    >
      <div className="flex items-center gap-2 mb-3">
        {icon}
        <span className="font-heading text-xl tracking-wide">{label}</span>
        <span className="ml-auto text-3xl font-heading leading-none">{t}</span>
      </div>
      <div className="space-y-1.5 text-sm">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">Deliveries</span>
          <span className="font-bold text-foreground">{deliveries}</span>
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">Pickups</span>
          <span className="font-bold text-foreground">{pickups}</span>
        </div>
      </div>
    </div>
  );

  return (
    <section className="mt-2 rounded-2xl bg-card border border-border p-4">
      <div className="flex items-baseline justify-between mb-1">
        <h2 className="font-heading text-2xl tracking-wide">Today's scoreboard</h2>
        <span className="text-xs text-muted-foreground">{total} assigned</span>
      </div>
      <p className="text-sm text-muted-foreground mb-3">{tagline}</p>
      <div className="flex gap-3">
        <Side
          label="Auto-assign"
          icon={<Zap className="h-5 w-5 text-primary" aria-hidden="true" />}
          deliveries={autoDeliveries}
          pickups={autoPickups}
          total={autoTotal}
          leading={lead === "auto"}
        />
        <Side
          label="Staff"
          icon={<Users className="h-5 w-5 text-primary" aria-hidden="true" />}
          deliveries={staffDeliveries}
          pickups={staffPickups}
          total={staffTotal}
          leading={lead === "staff"}
        />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Team totals only — individual stats stay private.</p>
    </section>
  );
}