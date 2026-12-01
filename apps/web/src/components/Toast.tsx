import { type LucideIcon, X } from "lucide-react";
import {
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastRegion,
  Toast as ToastRoot,
  ToastTitle,
  createToaster,
} from "@ui-sdk/react/toast";

export interface ToastData {
  icon: LucideIcon;
  message: string;
  /** The item the change applied to, shown muted after the message so stacked toasts can be told apart. */
  detail?: string;
  /** Errors use the danger icon color and stay until dismissed or retried. */
  error?: boolean;
  action?: { label: string; onAction: () => void };
}

const TOAST_MS = 4000;

/** App-wide toast queue. Toasts stack, and each keeps its own action (Undo, Retry). */
export const toaster = createToaster({ duration: TOAST_MS });

export function showToast(data: ToastData): void {
  toaster(data.message, {
    description: data.detail,
    type: data.error ? "error" : undefined,
    duration: data.error ? Infinity : TOAST_MS,
    action: data.action ? { label: data.action.label, onAction: () => data.action?.onAction() } : undefined,
    data,
  });
}

export function Toasts() {
  return (
    <ToastRegion
      toaster={toaster}
      side="top"
      align="center"
      maxVisible={3}
      aria-label="Notifications"
      className="toast-region"
    >
      {(toast) => {
        const data = toast.data as ToastData | undefined;
        const Icon = data?.icon;
        return (
          <ToastRoot className="toast">
            {Icon ? <Icon className="toast-icon" size={15} strokeWidth={2} aria-hidden="true" /> : null}
            <ToastTitle className="toast-message" />
            {data?.detail ? <ToastDescription className="toast-detail" /> : null}
            {data?.action ? <ToastAction className="toast-action" /> : null}
            {data?.error ? (
              <ToastClose className="toast-dismiss" aria-label="Dismiss">
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </ToastClose>
            ) : null}
          </ToastRoot>
        );
      }}
    </ToastRegion>
  );
}
