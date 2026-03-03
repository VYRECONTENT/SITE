"use client";

import { useEffect, useMemo, useState } from "react";

type ToastType = "success" | "error" | "info";

type ToastItem = {
  id: string;
  type: ToastType;
  message: string;
};

type ToastListener = (t: ToastItem) => void;

const listeners: ToastListener[] = [];

function emitToast(type: ToastType, message: string) {
  const item: ToastItem = {
    id: `${Date.now()}_${Math.random().toString(16).slice(2)}`,
    type,
    message,
  };
  for (const l of listeners) l(item);
}

// API simples (compatível com o uso atual no app)
export const toast = {
  success: (msg: string) => emitToast("success", msg),
  error: (msg: string) => emitToast("error", msg),
  info: (msg: string) => emitToast("info", msg),
};

export default function ToastProvider() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const listener: ToastListener = (t) => {
      setItems((prev) => [...prev, t]);
      // auto-dismiss
      window.setTimeout(() => {
        setItems((prev) => prev.filter((x) => x.id !== t.id));
      }, 3500);
    };
    listeners.push(listener);
    return () => {
      const idx = listeners.indexOf(listener);
      if (idx >= 0) listeners.splice(idx, 1);
    };
  }, []);

  const visible = useMemo(() => items.slice(-4), [items]);

  if (visible.length === 0) return null;

  return (
    <div className="fixed right-4 top-4 z-[9999] flex flex-col gap-2">
      {visible.map((t) => (
        <div
          key={t.id}
          className={`min-w-[260px] max-w-[420px] rounded-xl border px-3 py-2 shadow-lg backdrop-blur bg-black/40 ${
            t.type === "success"
              ? "border-emerald-400/40"
              : t.type === "error"
                ? "border-rose-400/40"
                : "border-white/15"
          }`}
        >
          <div className="text-xs opacity-70">
            {t.type === "success" ? "OK" : t.type === "error" ? "Erro" : "Info"}
          </div>
          <div className="text-sm whitespace-pre-wrap">{t.message}</div>
        </div>
      ))}
    </div>
  );
}
