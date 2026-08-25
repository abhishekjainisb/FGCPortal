"use client";
import { createContext, useCallback, useContext, useState, ReactNode } from "react";

type ToastTone = "good" | "bad" | "accent";
type ToastItem = { id: number; message: string; tone: ToastTone };

const ToastContext = createContext<{ showToast: (message: string, tone?: ToastTone) => void } | null>(null);

const toneStyles: Record<ToastTone, string> = {
  good: "border-good-200 bg-good-50 text-good-700",
  bad: "border-bad-200 bg-bad-50 text-bad-700",
  accent: "border-accent-200 bg-accent-50 text-accent-700",
};

let nextId = 1;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, tone: ToastTone = "good") => {
    const id = nextId++;
    setToasts((t) => [...t, { id, message, tone }]);
    // Auto-dismiss after a few seconds — long enough to read, short enough
    // to not pile up if someone fires off several actions in a row.
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 4000);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="pointer-events-none fixed right-4 top-4 z-50 flex w-full max-w-sm flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto animate-[toast-in_0.15s_ease-out] rounded-lg border px-4 py-3 text-sm font-semibold shadow-lg ${toneStyles[t.tone]}`}
          >
            {t.message}
          </div>
        ))}
      </div>
      <style>{`
        @keyframes toast-in {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </ToastContext.Provider>
  );
}

/** Falls back to a no-op if used outside the provider, so it's never a hard crash. */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) return { showToast: () => {} };
  return ctx;
}
