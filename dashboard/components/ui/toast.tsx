"use client";
import { X } from "lucide-react";
import * as React from "react";
import { cn } from "../../lib/cn";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant?: "info" | "pass" | "fail";
}

const ToastContext = React.createContext<{
  push: (item: Omit<ToastItem, "id">) => void;
}>({ push: () => {} });

export function useToast() {
  return React.useContext(ToastContext);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);

  const push = React.useCallback((item: Omit<ToastItem, "id">) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setItems((prev) => [...prev, { ...item, id }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }, 4000);
  }, []);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[var(--z-toast)] flex flex-col gap-2 w-[min(90vw,22rem)]"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              "flex items-start justify-between gap-3 rounded-[var(--radius-lg)] border bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-md)]",
              item.variant === "fail"
                ? "border-[var(--fail-border)]"
                : item.variant === "pass"
                  ? "border-[var(--pass-border)]"
                  : "border-[var(--border-default)]",
            )}
          >
            <div>
              <p className="text-sm font-medium text-[var(--fg-primary)] m-0">
                {item.title}
              </p>
              {item.description && (
                <p className="text-xs text-[var(--fg-secondary)] mt-0.5 mb-0">
                  {item.description}
                </p>
              )}
            </div>
            <button
              type="button"
              data-ui="true"
              aria-label="Dismiss notification"
              onClick={() =>
                setItems((prev) => prev.filter((x) => x.id !== item.id))
              }
              className="rounded p-0.5 text-[var(--fg-muted)] hover:text-[var(--fg-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
