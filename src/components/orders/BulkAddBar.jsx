import React from "react";
import { ShoppingBasket } from "lucide-react";

export default function BulkAddBar({ count, note, onAdd }) {
  if (!count) return null;
  return (
    <div className="fixed inset-x-0 bottom-16 z-40 px-4 pb-2 safe-area-bottom">
      <div className="max-w-xl mx-auto">
        {note && <p className="text-xs text-center mb-1 bg-card border border-border rounded-lg py-1 px-2">{note}</p>}
        <button
          type="button"
          onClick={onAdd}
          className="w-full h-14 rounded-2xl bg-primary text-primary-foreground text-lg font-bold flex items-center justify-center gap-2 shadow-lg active:opacity-80 select-none"
        >
          <ShoppingBasket className="h-5 w-5" aria-hidden="true" />
          Add {count} {count === 1 ? "item" : "items"} to cart
        </button>
      </div>
    </div>
  );
}