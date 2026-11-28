"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { explorerUrl } from "@/lib/avala";

export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4 sm:p-5 shadow-sm">
      {title && <h2 className="mb-3 text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function Button({
  loading,
  variant = "primary",
  className = "",
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-brand text-white hover:bg-brand-dark",
    ghost: "border border-line bg-card text-ink hover:bg-paper",
    danger: "bg-bad text-white hover:opacity-90",
  }[variant];
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      aria-busy={loading || undefined}
      className={`min-h-11 rounded-xl px-4 py-2 text-base font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${styles} ${className}`}
    >
      {loading ? "Un momento…" : children}
    </button>
  );
}

export function Field({
  label,
  hint,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input {...rest} className="min-h-11 w-full rounded-xl border border-line bg-white px-3 py-2 text-base" />
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  );
}

export function Notice({ kind, children }: { kind: "info" | "ok" | "warn" | "bad"; children: React.ReactNode }) {
  const c = {
    info: "border-sea/40 bg-sea/10",
    ok: "border-ok/40 bg-ok/10",
    warn: "border-warn/50 bg-warn/10",
    bad: "border-bad/40 bg-bad/10",
  }[kind];
  return (
    <div role={kind === "bad" ? "alert" : "status"} className={`rounded-xl border p-3 text-sm ${c}`}>
      {children}
    </div>
  );
}

/** Resultado de una acción: éxito con enlace al explorador, o error ya traducido. */
export function TxResult({ error, signature, note }: { error: string | null; signature: string | null; note?: string | null }) {
  if (error) return <Notice kind="bad">{error}</Notice>;
  if (signature)
    return (
      <Notice kind="ok">
        <p className="font-medium">Listo, quedó registrado.</p>
        {note && <p className="mt-1">{note}</p>}
        <a className="mt-1 inline-block underline" href={explorerUrl("tx", signature)} target="_blank" rel="noreferrer">
          Ver en el explorador de Solana
        </a>
      </Notice>
    );
  return null;
}

export function CopyBox({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <div className="flex gap-2">
        <input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} className="min-h-11 w-full min-w-0 rounded-xl border border-line bg-white px-3 text-sm" />
        <Button
          variant="ghost"
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              /* el campo queda seleccionable para copiar a mano */
            }
          }}
        >
          {copied ? "Copiado" : "Copiar"}
        </Button>
      </div>
    </div>
  );
}

/** Enlace para copiar y, si el dispositivo lo permite, compartir (WhatsApp, correo, etc.). */
export function ShareLink({ label, value, shareText }: { label: string; value: string; shareText: string }) {
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);
  return (
    <div className="space-y-2">
      <CopyBox label={label} value={value} />
      {canShare && (
        <Button
          variant="ghost"
          type="button"
          onClick={() => {
            navigator.share({ text: shareText, url: value }).catch(() => undefined);
          }}
        >
          Compartir…
        </Button>
      )}
    </div>
  );
}

/** Nombre como dato principal y la dirección abreviada como dato secundario. */
export function Who({ name, address }: { name?: string | null; address: string }) {
  return (
    <span title={address}>
      {name ? <strong>{name}</strong> : null}
      <span className={name ? "ml-1 text-sm text-muted" : "font-medium"}>{name ? `(${short(address)})` : short(address)}</span>
    </span>
  );
}

/** Opciones poco usadas, plegadas. */
export function Advanced({ children, label = "Opciones avanzadas" }: { children: React.ReactNode; label?: string }) {
  return (
    <details className="rounded-xl border border-line px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">{label}</summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

export function QrCode({ value, label }: { value: string; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(value, { margin: 2, width: 280, errorCorrectionLevel: "M" })
      .then((u) => alive && setSrc(u))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [value]);
  if (!src) return <p className="text-sm text-muted">Preparando el código QR…</p>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={label} width={280} height={280} className="rounded-xl border border-line bg-white" />;
}

export function StatusBadge({ status }: { status: "pending" | "accepted" | "revoked" }) {
  const m = {
    pending: ["Pendiente de aceptar", "bg-warn/15 text-warn"],
    accepted: ["Aceptada", "bg-ok/15 text-ok"],
    revoked: ["Revocada", "bg-bad/15 text-bad"],
  }[status];
  return <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${m[1]}`}>{m[0]}</span>;
}

export function short(addr: string): string {
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

export function fmtDate(unix: number | null): string {
  if (!unix) return "—";
  return new Date(unix * 1000).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
}
export function fmtDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
}
