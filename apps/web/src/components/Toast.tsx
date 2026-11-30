import { useEffect, useRef, useState } from "react";
import { type LucideIcon, X } from "lucide-react";
import { usePresence } from "../hooks.js";

export interface ToastData {
  id: number;
  icon: LucideIcon;
  message: string;
  /** Errors use the danger icon color and stay until dismissed or retried. */
  error?: boolean;
  action?: { label: string; onAction: () => void };
}

const TOAST_MS = 4000;
const SWIPE_DISMISS_PX = 24;

interface ToastProps {
  toast: ToastData | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  const { rendered, closing } = usePresence(toast);
  const [dragY, setDragY] = useState<number | null>(null);
  const startYRef = useRef<number | null>(null);

  useEffect(() => {
    if (!toast || toast.error) return;
    const timer = window.setTimeout(onDismiss, TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!rendered) return null;
  const Icon = rendered.icon;

  return (
    <div className="toast-layer" aria-live={rendered.error ? "assertive" : "polite"}>
      <div
        key={rendered.id}
        className="toast"
        role={rendered.error ? "alert" : "status"}
        data-closing={closing}
        data-error={Boolean(rendered.error)}
        data-dragging={dragY !== null}
        style={dragY !== null ? { transform: `translateY(${Math.min(0, dragY)}px)` } : undefined}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          startYRef.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (startYRef.current === null) return;
          setDragY(e.clientY - startYRef.current);
        }}
        onPointerUp={() => {
          const dismissed = dragY !== null && dragY < -SWIPE_DISMISS_PX;
          startYRef.current = null;
          setDragY(null);
          if (dismissed) onDismiss();
        }}
        onPointerCancel={() => {
          startYRef.current = null;
          setDragY(null);
        }}
      >
        <Icon className="toast-icon" size={15} strokeWidth={2} aria-hidden="true" />
        <span className="toast-message">{rendered.message}</span>
        {rendered.action ? (
          <button
            type="button"
            className="toast-action"
            onClick={() => {
              rendered.action?.onAction();
            }}
          >
            {rendered.action.label}
          </button>
        ) : null}
        {rendered.error ? (
          <button type="button" className="toast-dismiss" aria-label="Dismiss" onClick={onDismiss}>
            <X size={14} strokeWidth={2} aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  );
}
