"use client";

import type { PublicKey, TransactionInstruction } from "@solana/web3.js";
import {
  BOOKING_STATUS_LABEL, cancelBookingIx, confirmTourIx, describeAmount, TEST_COIN_NOTE, explorerUrl, settleExpiredBookingIx, splitAmounts, lamportsToSol,
  type BookingView, type SignIntent,
} from "@/lib/avala";
import { Button, TxResult, short } from "@/components/ui";
import { useAvalaSigner } from "@/hooks/use-avala-signer";
import { useAction } from "@/hooks/use-action";
import { formatRemaining, useNow } from "@/hooks/use-now";

const TONE: Record<BookingView["status"], string> = {
  open: "bg-warn/15 text-warn",
  completed: "bg-ok/15 text-ok",
  cancelled: "bg-muted/15 text-muted",
  split: "bg-sea/15 text-sea",
};

function fmtDateTime(unix: number): string {
  return new Date(unix * 1000).toLocaleString("es", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Una reserva con las acciones que le tocan a quien está conectado (guía o turista). */
export function BookingCard({ booking, title, onChanged }: { booking: BookingView; title?: string; onChanged?: () => void }) {
  const { program, publicKey, signAndSend } = useAvalaSigner();
  const now = useNow();
  const act = useAction();
  const me = publicKey?.toBase58();
  const isGuide = me === booking.guide.toBase58();
  const isTourist = me === booking.tourist.toBase58();
  const open = booking.status === "open";
  const expired = now >= booking.deadline;
  const split = splitAmounts(booking.amount);

  async function run(build: (me: PublicKey) => Promise<TransactionInstruction>, intent: SignIntent) {
    if (!publicKey) return;
    if (await act.run(async () => ({ signature: await signAndSend([await build(publicKey)], intent) }))) onChanged?.();
  }

  return (
    <div className="space-y-2 py-1">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{title ?? `Reserva ${short(booking.address.toBase58())}`}</p>
          <p className="text-sm text-muted">
            Garantía: <strong className="text-ink">{describeAmount(booking)}</strong> {TEST_COIN_NOTE} · {isGuide ? "Recibiste esta reserva" : isTourist ? "Reservaste tú" : "Reserva de otra persona"}
          </p>
          <p className="text-sm text-muted">
            Fecha límite: {fmtDateTime(booking.deadline)}
            {open && <> · <strong className={expired ? "text-bad" : "text-ink"}>{formatRemaining(booking.deadline - now)}</strong></>}
          </p>
        </div>
        <span className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${TONE[booking.status]}`}>{BOOKING_STATUS_LABEL[booking.status]}</span>
      </div>

      {open && !expired && (isGuide || isTourist) && (
        <p className="text-sm text-muted">
          {isTourist ? "Cuando hagas el tour, confírmalo: la garantía pasa a la guía." : "Si no puedes hacer el tour, cancela: la garantía vuelve entera a quien reservó."}
        </p>
      )}
      {open && expired && (isGuide || isTourist) && (
        <p className="text-sm text-muted">Llegó la fecha límite y nadie confirmó ni canceló. Al cerrarla, la garantía se reparte por mitades: {lamportsToSol(split.guide)} SOL a la guía y {lamportsToSol(split.tourist)} SOL a quien reservó.</p>
      )}
      {booking.status === "split" && <p className="text-sm text-muted">Se repartió por mitades: {lamportsToSol(split.guide)} SOL a la guía y {lamportsToSol(split.tourist)} SOL a quien reservó. No suma a los tours confirmados.</p>}

      <div className="flex flex-wrap gap-2">
        {open && isTourist && !expired && (
          <Button loading={act.loading} onClick={() => run((p) => confirmTourIx(program, p, booking), { title: "¿Confirmas que hiciste el tour?", detail: `La garantía de ${describeAmount(booking)} pasa a la guía.` })}>Confirmo que hice el tour</Button>
        )}
        {open && isGuide && !expired && (
          <Button variant="ghost" loading={act.loading} onClick={() => void run((p) => cancelBookingIx(program, p, booking), { title: "¿Cancelar la reserva?", detail: "La garantía vuelve entera a quien reservó." })}>Cancelar reserva</Button>
        )}
        {open && expired && (isGuide || isTourist) && (
          <Button loading={act.loading} onClick={() => run((p) => settleExpiredBookingIx(program, p, booking), { title: "Vas a cerrar la reserva vencida.", detail: `La garantía se reparte por mitades: ${lamportsToSol(split.guide)} SOL a la guía y ${lamportsToSol(split.tourist)} SOL a quien reservó.` })}>Cerrar reserva vencida</Button>
        )}
        <a className="inline-flex min-h-11 items-center text-sm underline" href={explorerUrl("address", booking.address.toBase58())} target="_blank" rel="noreferrer">Ver en el explorador de Solana</a>
      </div>
      <TxResult error={act.error} signature={act.signature} />
    </div>
  );
}
