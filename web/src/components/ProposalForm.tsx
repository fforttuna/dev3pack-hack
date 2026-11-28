"use client";

import { useState } from "react";
import { encodeProposal, encodeTextForLink, lamportsToSol, MAX_FORM_GUARANTEE_LAMPORTS, MIN_BOOKING_LAMPORTS, solToLamports, TOUR_NAME_MAX, validateProposalForm, type RecordText } from "@/lib/avala";
import { Button, CopyBox, Field, Notice, QrCode } from "@/components/ui";
import { origin } from "@/lib/local-texts";

/** La guía arma una propuesta de reserva sobre una constancia Aceptada y obtiene enlace + QR. */
export function ProposalForm({ record, text }: { record: string; text: RecordText | null }) {
  const [tour, setTour] = useState("");
  const [when, setWhen] = useState("");
  const [sol, setSol] = useState("0,02");
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const deadlineMs = when ? new Date(when).getTime() : null;
    const bad = validateProposalForm(tour, deadlineMs, sol);
    setLink(null);
    setError(bad);
    if (bad || deadlineMs === null) return;
    const amount = solToLamports(sol)!;
    const p = encodeProposal({ record, tour, deadline: Math.floor(deadlineMs / 1000), amount });
    setLink(`${origin()}/reservar#p=${p}${text ? "&t=" + encodeTextForLink(text) : ""}`);
  }

  return (
    <form className="mt-3 space-y-3 rounded-xl border border-line p-3" onSubmit={submit}>
      <p className="font-medium">Crear enlace de reserva</p>
      <p className="text-sm text-muted">Quien reserva deja una garantía que queda retenida hasta que confirme el tour. El enlace no pasa por ningún servidor.</p>
      <Field label="Nombre del tour" value={tour} onChange={(e) => setTour(e.target.value)} maxLength={TOUR_NAME_MAX} required placeholder="Trekking al mirador" />
      <Field label="Fecha y hora límite" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} required hint="Es el plazo para confirmar. Para una demo puedes elegir pocos minutos." />
      <Field label="Garantía en SOL" inputMode="decimal" value={sol} onChange={(e) => setSol(e.target.value)} required hint={`Entre ${lamportsToSol(MIN_BOOKING_LAMPORTS)} y ${lamportsToSol(MAX_FORM_GUARANTEE_LAMPORTS)} SOL (moneda de prueba, sin valor real). Una cuenta nueva recibe solo 0,05 SOL, así que un monto mayor podría no poder reservarse.`} />
      {error && <Notice kind="bad">{error}</Notice>}
      <Button type="submit">Crear enlace</Button>
      {link && (
        <div className="space-y-3">
          <CopyBox label="Enlace de reserva para el turista" value={link} />
          <QrCode value={link} label="Código QR del enlace de reserva" />
        </div>
      )}
    </form>
  );
}
