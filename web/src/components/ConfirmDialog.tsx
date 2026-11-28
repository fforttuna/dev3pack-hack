"use client";

import { useEffect, useRef } from "react";
import { lamportsToSol, type SignIntent } from "@/lib/avala";
import { Button, short } from "@/components/ui";

/** Confirmación propia antes de firmar: qué va a pasar y, si mueve SOL, cuánto. */
export function ConfirmDialog({ intent, onConfirm, onCancel }: { intent: SignIntent; onConfirm: () => void; onCancel: () => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-4 sm:items-center" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-2xl border border-line bg-card p-5 shadow-lg">
        <h2 id="confirm-title" className="text-lg font-semibold">{intent.title}</h2>
        {intent.detail && <p className="mt-2 text-sm">{intent.detail}</p>}
        {intent.counterpart && (
          <p className="mt-2 text-sm">
            Código de la cuenta que invita: <strong className="font-mono">{short(intent.counterpart)}</strong>. Compáralo con el que te dio esa persona.
          </p>
        )}
        {intent.lamports !== undefined && (
          <p className="mt-2 rounded-xl bg-warn/10 p-3 text-sm">
            Se retendrán <strong>{lamportsToSol(intent.lamports)} SOL</strong> (moneda de prueba, sin valor real) como garantía
            {intent.deadline !== undefined && <>, hasta el <strong>{fmtLimit(intent.deadline)}</strong> como máximo</>}.
          </p>
        )}
        <p className="mt-2 text-sm text-muted">Se firma con tu cuenta de este dispositivo.</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>Cancelar</Button>
          <button
            ref={ok}
            onClick={onConfirm}
            className="min-h-11 rounded-xl bg-brand px-4 py-2 text-base font-medium text-white transition hover:bg-brand-dark"
          >
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
}

function fmtLimit(unix: number): string {
  return new Date(unix * 1000).toLocaleString("es", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
