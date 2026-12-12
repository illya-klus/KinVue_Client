"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

type Toast = { id: number; text: string; err: boolean };
type ToastFn = (text: string, options?: { error?: boolean }) => void;

const ToastContext = createContext<ToastFn>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const next = useRef(0);

  const push = useCallback<ToastFn>((text, options) => {
    const id = ++next.current;
    setItems((list) => [...list.slice(-2), { id, text, err: Boolean(options?.error) }]);
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        setItems((list) => list.filter((t) => t.id !== id));
      }, 4200),
    );
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearTimeout(t));
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast${t.err ? " err" : ""}`} role="status">
            <Icon name={t.err ? "alert" : "check"} />
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastFn {
  return useContext(ToastContext);
}
