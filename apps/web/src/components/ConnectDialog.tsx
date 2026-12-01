import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { ChevronRight, QrCode, X } from "lucide-react";
import {
  type ConnectionConfig,
  type SessionStatus,
  fetchSession,
  signInSession,
  signOutSession,
} from "../api.js";
import { type Density, usePresence } from "../hooks.js";
import { SegmentedControl } from "./SegmentedControl.js";

const DENSITY_OPTIONS = [
  { value: "comfortable", label: "Comfortable" },
  { value: "compact", label: "Compact" },
] as const;

interface ConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: ConnectionConfig;
  onSave: (next: ConnectionConfig) => void;
  onSendTest: () => Promise<void>;
  density: Density;
  onDensityChange: (next: Density) => void;
}

export function ConnectDialog({
  open,
  onOpenChange,
  config,
  onSave,
  onSendTest,
  density,
  onDensityChange,
}: ConnectDialogProps) {
  const { rendered, closing } = usePresence(open ? true : null);
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [ownerToken, setOwnerToken] = useState(config.ownerToken);
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBaseUrl(config.baseUrl);
    setOwnerToken(config.ownerToken);
    setShowQr(false);
    setError(null);
    void fetchSession(config).then(setSession).catch(() => setSession(null));
  }, [open, config]);

  useEffect(() => {
    if (!open || !showQr) return;
    const effectiveUrl = (baseUrl.trim() || window.location.origin).replace(/\/+$/, "");
    const params = new URLSearchParams({ url: effectiveUrl });
    if (ownerToken.trim()) params.set("token", ownerToken.trim());
    const deepLink = `attn://connect?${params.toString()}`;

    QRCode.toDataURL(deepLink, { margin: 1, width: 320 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [open, showQr, baseUrl, ownerToken]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanBase = baseUrl.trim().replace(/\/+$/, "");
    const cleanToken = ownerToken.trim();

    if (!cleanBase && cleanToken) {
      // Same-origin: exchange owner token for an HttpOnly session cookie (never stored in localStorage)
      setSaving(true);
      try {
        await signInSession({ baseUrl: "", ownerToken: "" }, cleanToken);
        onSave({ baseUrl: "", ownerToken: "" });
        setOwnerToken("");
        onOpenChange(false);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to sign in.");
      } finally {
        setSaving(false);
      }
      return;
    }

    onSave({ baseUrl: cleanBase, ownerToken: cleanBase ? cleanToken : "" });
    onOpenChange(false);
  }

  async function handleSignOut() {
    setError(null);
    await signOutSession(config).catch(() => {});
    setOwnerToken("");
    setSession({ authenticated: false, mode: "none", configured: true });
    onSave({ baseUrl: config.baseUrl, ownerToken: "" });
  }

  return (
    <Dialog open={rendered !== null} onOpenChange={onOpenChange}>
      <DialogBackdrop className="scrim" data-closing={closing || rendered === null} />
      <DialogContent className="sheet sheet-settings" data-closing={closing || rendered === null}>
        <div className="sheet-header settings-header">
          <DialogTitle className="sheet-title">Settings</DialogTitle>
          <DialogClose className="icon-btn peek-close" aria-label="Close">
            <X size={16} />
          </DialogClose>
        </div>

        <div className="settings-group">
          <div className="settings-row">
            <span className="settings-row-label">Row density</span>
            <SegmentedControl
              ariaLabel="Row density"
              options={DENSITY_OPTIONS}
              value={density}
              onChange={onDensityChange}
            />
          </div>
          {session?.authenticated && session.mode === "cookie" ? (
            <div className="settings-row">
              <span className="settings-row-label">Session</span>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => void handleSignOut()}>
                Sign out
              </button>
            </div>
          ) : null}
          <button
            type="button"
            className="settings-row settings-row-btn"
            aria-expanded={showQr}
            onClick={() => setShowQr((v) => !v)}
          >
            <span className="settings-row-label settings-row-icon-label">
              <QrCode size={15} aria-hidden="true" />
              <span>Pair iPhone</span>
            </span>
            <ChevronRight className="settings-chevron" size={15} aria-hidden="true" />
          </button>
          {showQr && qrDataUrl ? (
            <div className="qr-box">
              <img src={qrDataUrl} alt="Pair with attn iOS app QR code" />
              <div className="qr-caption">
                {ownerToken.trim()
                  ? "Scan from attn on iPhone → Settings → Scan Pairing QR"
                  : "Paste your owner token below to include it in the pairing QR"}
              </div>
            </div>
          ) : null}
        </div>

        <h3 className="sheet-section-label">Connection</h3>

        {error ? (
          <div className="banner" role="alert">
            <span className="banner-text">{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="form-stack">
          <div className="field">
            <label htmlFor="attn-url">Server URL</label>
            <input
              id="attn-url"
              type="url"
              placeholder={`${window.location.origin} (this host)`}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="attn-token">
              {session?.mode === "cookie" ? "Owner token (to pair or switch)" : "Owner token"}
            </label>
            <input
              id="attn-token"
              type="password"
              autoComplete="off"
              placeholder="Paste ATTN_OWNER_TOKEN"
              value={ownerToken}
              onChange={(e) => setOwnerToken(e.target.value)}
            />
          </div>

          <div className="sheet-actions settings-actions">
            <button
              type="button"
              className="btn btn-ghost settings-test-btn"
              data-loading={sending}
              disabled={sending}
              onClick={async () => {
                setSending(true);
                try {
                  await onSendTest();
                  onOpenChange(false);
                } finally {
                  setSending(false);
                }
              }}
            >
              <span className="btn-label">Send test ping</span>
              {sending ? <span className="spinner" aria-label="Sending" /> : null}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? "Signing in…" : "Save"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
