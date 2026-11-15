import React from "react";

const OPTIONS = [["pickup", "Pickup"], ["delivery", "Delivery"]];

export default function FulfillmentPicker({ value, onChange }) {
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label="Pickup or delivery" className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-secondary">
        {OPTIONS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={value === key}
            onClick={() => onChange(key)}
            className={`h-12 rounded-xl font-semibold transition-all ${value === key ? "bg-card shadow-sm text-foreground" : "text-muted-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">
        {value === "delivery"
          ? "The store schedules all deliveries. SCR Stars Club members get the next available slot."
          : "The store verifies stock at your location and assigns a pickup time. SCR Stars Club members get the next available time."}
      </p>
    </div>
  );
}