import { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import type { ConnectionConfig } from "../api.js";

interface ConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: ConnectionConfig;
  onSave: (next: ConnectionConfig) => void;
  onSendTest: () => Promise<void>;
}

export function ConnectDialog({
  open,
  onOpenChange,
  config,
  onSave,
  onSendTest,
}: ConnectDialogProps) {
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [ownerToken, setOwnerToken] = useState(config.ownerToken);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setBaseUrl(config.baseUrl);
      setOwnerToken(config.ownerToken);
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const effectiveUrl = (baseUrl.trim() || window.location.origin).replace(/\/+$/, "");
    const params = new URLSearchParams({ url: effectiveUrl });
    if (ownerToken.trim()) params.set("token", ownerToken.trim());
    const deepLink = `attn://connect?${params.toString()}`;

    QRCode.toDataURL(deepLink, { margin: 1, width: 320 })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [open, baseUrl, ownerToken]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({ baseUrl, ownerToken });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog-content">
        <div className="dialog-header">
          <div>
            <DialogTitle className="dialog-title">Connect &amp; Pair iPhone</DialogTitle>
            <DialogDescription className="dialog-desc">
              Configure your attn server and scan from the iOS app to pair instantly.
            </DialogDescription>
          </div>
          <DialogClose className="icon-btn" aria-label="Close">
            Esc
          </DialogClose>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="attn-url">Server URL (leave blank for this host)</label>
            <input
              id="attn-url"
              type="url"
              placeholder={window.location.origin}
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="attn-token">Owner Token (optional in local dev)</label>
            <input
              id="attn-token"
              type="password"
              autoComplete="off"
              placeholder="Paste ATTN_OWNER_TOKEN"
              value={ownerToken}
              onChange={(e) => setOwnerToken(e.target.value)}
            />
          </div>

          {qrDataUrl ? (
            <div className="qr-box">
              <img src={qrDataUrl} alt="Pair with attn iOS app QR code" />
              <div className="qr-caption">
                Open <strong>attn</strong> on iPhone → Settings → Scan Pairing QR
              </div>
            </div>
          ) : null}

          <div className="dialog-actions">
            <button
              type="button"
              className="btn"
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
              {sending ? "Sending…" : "Send Test Ping"}
            </button>
            <button type="submit" className="btn btn-primary">
              Save
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
