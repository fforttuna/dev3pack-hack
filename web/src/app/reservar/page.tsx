"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PublicKey } from "@solana/web3.js";
import {
  BOOKING_RECORD_COST_SOL, decodeProposal, decodeTextFromLink, describeAmount, TEST_COIN_NOTE, fetchBookingsByTouristAndRecord, openBookingIx, randomNonce,
  verifyRecord, type BookingProposal, type BookingView, type Verification,
} from "@/lib/avala";
import { Button, Card, Notice, TxResult } from "@/components/ui";
import { Seal } from "@/components/Seal";
import { BookingCard } from "@/components/BookingCard";
import { NeedAccount } from "@/components/NeedAccount";
import { useAvalaSigner, useRequireAccount } from "@/hooks/use-avala-signer";
import { useAction } from "@/hooks/use-action";
import { formatRemaining, useNow } from "@/hooks/use-now";
import { parseFragment } from "@/lib/local-texts";

type Parsed = { kind: "none" } | { kind: "bad" } | { kind: "ok"; proposal: BookingProposal; textParam: string | null };

export default function Reservar() {
  useRequireAccount();
  const { program, publicKey, signAndSend } = useAvalaSigner();
  const now = useNow();
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [seal, setSeal] = useState<{ v: Verification; badLink: boolean } | null>(null);
  const [sealError, setSealError] = useState(false);
  const [mine, setMine] = useState<BookingView[]>([]);
  const reserve = useAction();
  const [reserved, setReserved] = useState(false);
  const [mineLoaded, setMineLoaded] = useState(false);

  useEffect(() => {
    const { p, t } = parseFragment(window.location.hash);
    if (!p) return setParsed({ kind: "none" });
    const proposal = decodeProposal(p);
    setParsed(proposal ? { kind: "ok", proposal, textParam: t ?? null } : { kind: "bad" });
  }, []);

  const proposal = parsed?.kind === "ok" ? parsed.proposal : null;
  const textParam = parsed?.kind === "ok" ? parsed.textParam : null;

  const loadSeal = useCallback(async () => {
    if (!proposal) return;
    try {
      const text = textParam ? decodeTextFromLink(textParam) : null;
      setSeal({ v: await verifyRecord(program, proposal.record, text), badLink: !!textParam && !text });
      setSealError(false);
    } catch {
      setSealError(true);
    }
  }, [program, proposal, textParam]);
  useEffect(() => { void loadSeal(); }, [loadSeal]);

  const key = publicKey?.toBase58();

  // Al cambiar de cuenta se descartan los datos de la anterior: nunca se muestran mientras carga la nueva.
  useEffect(() => {
    setMine([]); setMineLoaded(false); setReserved(false); reserve.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const loadMine = useCallback(async () => {
    if (!proposal || !publicKey) return setMine([]);
    try { setMine((await fetchBookingsByTouristAndRecord(program, publicKey, new PublicKey(proposal.record))).reverse()); setMineLoaded(true); } catch { /* se reintenta al recargar */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program, proposal, key]);
  useEffect(() => { void loadMine(); }, [loadMine]);

  if (parsed === null) return <p className="text-muted" role="status">Cargando…</p>;
  if (parsed.kind === "none") return <><h1 className="text-2xl font-bold">Reservar un tour</h1><Notice kind="info">Esta página se abre con el enlace o el código QR que te comparte la guía. Pídele su enlace de reserva.</Notice></>;
  if (parsed.kind === "bad" || !proposal) return <><h1 className="text-2xl font-bold">Reservar un tour</h1><Notice kind="bad">El enlace de reserva está incompleto o dañado. Pídele a la guía que lo envíe de nuevo.</Notice></>;

  const v = seal?.v;
  const rec = v?.record;
  // La cuenta activa ya reservó esta propuesta (en cualquier estado): no se ofrece reservar de nuevo.
  const hasBooking = mine.length > 0;
  const deadlinePassed = now >= proposal.deadline;
  const isGuide = !!publicKey && !!rec && rec.worker.equals(publicKey);

  let blocked: string | null = null;
  if (v?.state === "not-found") blocked = "No encontramos esta constancia en la red. Revisa que el enlace sea el correcto.";
  else if (v?.state === "bad-address") blocked = "La dirección de la constancia en el enlace no es válida.";
  else if (rec && rec.status === "pending") blocked = "La guía todavía no aceptó esta constancia, así que aún no se puede reservar con ella.";
  else if (rec && rec.status === "revoked") blocked = "Esta constancia fue revocada por quien la firmó, así que no se puede reservar con ella.";
  else if (v?.textCheck === "tampered") blocked = "El texto de la constancia fue alterado: no reserves con este enlace.";
  else if (isGuide) blocked = "Eres la guía de esta constancia. Quien reserva no puede ser la misma guía, así que no puedes reservar tu propio tour.";
  else if (deadlinePassed) blocked = "La fecha límite de esta propuesta ya pasó. Pídele a la guía un enlace nuevo.";

  async function doReserve() {
    if (!publicKey) return;
    const ok = await reserve.run(async () => {
      const { ix } = await openBookingIx(program, publicKey, new PublicKey(proposal!.record), randomNonce(), proposal!.amount, proposal!.deadline);
      return { signature: await signAndSend([ix], { title: `Vas a reservar «${proposal!.tour}».`, detail: "La garantía queda retenida hasta que confirmes el tour, la guía cancele o llegue la fecha límite.", lamports: proposal!.amount, deadline: proposal!.deadline }) };
    });
    if (ok) { setReserved(true); await loadMine(); await loadSeal(); }
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Reservar un tour</h1>
      {sealError && <Notice kind="bad">No pudimos consultar la red en este momento. Revisa tu conexión e inténtalo de nuevo.</Notice>}
      {!v && !sealError && <p className="text-muted" role="status">Comprobando la constancia de la guía…</p>}
      {v && v.state === "found" && <Seal v={v} address={proposal.record} badLink={seal?.badLink} heading={false} />}

      <Card title={proposal.tour}>
        <dl className="grid gap-x-4 gap-y-2 text-sm [grid-template-columns:auto_1fr]">
          <dt className="text-muted">Garantía</dt><dd><strong>{describeAmount({ amount: proposal.amount })}</strong> {TEST_COIN_NOTE}</dd>
          <dt className="text-muted">Fecha límite</dt>
          <dd>{new Date(proposal.deadline * 1000).toLocaleString("es", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })} · {formatRemaining(proposal.deadline - now)}</dd>
        </dl>
      </Card>

      {mine.length > 0 && (
        <Card title="Tu reserva">
          <ul className="divide-y divide-line">
            {mine.map((b) => <li key={b.address.toBase58()} className="py-2"><BookingCard booking={b} title={proposal.tour} onChanged={() => { setReserved(false); void loadMine(); void loadSeal(); }} /></li>)}
          </ul>
        </Card>
      )}

      {reserved && hasBooking && (
        <Notice kind="ok">
          <p className="font-medium">Reserva hecha</p>
          <p className="mt-1">Tu garantía quedó retenida. Puedes ver su estado en <Link className="underline" href="/mis-reservas">Mis reservas</Link>.</p>
        </Notice>
      )}

      {blocked && !hasBooking && <Notice kind="warn">{blocked}</Notice>}

      {!blocked && (mineLoaded || !publicKey) && !hasBooking && !reserved && v?.state === "found" && (
        <Card title="Cómo funciona la garantía">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li><strong>Si confirmas que hiciste el tour,</strong> la garantía va a la guía.</li>
            <li><strong>Si la guía cancela,</strong> la garantía vuelve a ti, entera.</li>
            <li><strong>Si llega la fecha límite y nadie hace nada,</strong> la garantía se reparte por mitades entre ustedes.</li>
          </ul>
          <p className="mt-3 text-sm text-muted">Ojo: una parte muy pequeña, el costo de guardar el registro (unos {BOOKING_RECORD_COST_SOL} SOL), no se recupera.</p>
          <div className="mt-3 space-y-3">
            {!publicKey ? <NeedAccount /> : <Button loading={reserve.loading} onClick={doReserve}>Reservar</Button>}
            <TxResult error={reserve.error} signature={null} />
          </div>
        </Card>
      )}
    </>
  );
}
