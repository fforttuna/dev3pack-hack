"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchBookingsByGuide, fetchBookingsByTourist, type BookingView } from "@/lib/avala";
import { Card, Notice } from "@/components/ui";
import { NeedAccount } from "@/components/NeedAccount";
import { BookingCard } from "@/components/BookingCard";
import { useAvalaSigner, useRequireAccount } from "@/hooks/use-avala-signer";
import { loadText } from "@/lib/local-texts";

export default function MisReservas() {
  useRequireAccount();
  const { program, publicKey } = useAvalaSigner();
  const [asGuide, setAsGuide] = useState<BookingView[]>([]);
  const [asTourist, setAsTourist] = useState<BookingView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const key = publicKey?.toBase58();

  // Al cambiar de cuenta se descartan los datos de la anterior: nunca se muestran mientras carga la nueva.
  useEffect(() => {
    setAsGuide([]); setAsTourist([]); setLoaded(false); setLoadError(null);
  }, [key]);

  const refresh = useCallback(async () => {
    if (!publicKey) return;
    try {
      const [g, t] = await Promise.all([fetchBookingsByGuide(program, publicKey), fetchBookingsByTourist(program, publicKey)]);
      setAsGuide(g.reverse());
      setAsTourist(t.reverse());
      setLoadError(null);
    } catch {
      setLoadError("No pudimos leer tus reservas. Revisa tu conexión e inténtalo de nuevo.");
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program, key]);
  useEffect(() => { void refresh(); }, [refresh]);

  if (!publicKey) return <><h1 className="text-2xl font-bold">Mis reservas</h1><NeedAccount /></>;

  const list = (rows: BookingView[], empty: string) => (
    <ul className="divide-y divide-line">
      {rows.length === 0 && <li className="py-2 text-sm text-muted">{empty}</li>}
      {rows.map((b) => (
        <li key={b.address.toBase58()} className="py-3">
          <BookingCard booking={b} title={loadText(b.record.toBase58())?.rol ?? undefined} onChanged={refresh} />
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <h1 className="text-2xl font-bold">Mis reservas</h1>
      {loadError && <Notice kind="bad">{loadError}</Notice>}
      {!loaded && <p className="text-muted">Buscando tus reservas…</p>}
      {loaded && (
        <>
          <Card title="Reservas que recibiste">{list(asGuide, "Todavía nadie ha reservado un tour contigo. Si tienes una constancia aceptada, crea un enlace de reserva desde ella.")}</Card>
          <Card title="Reservas que hiciste">{list(asTourist, "Todavía no has reservado ningún tour.")}</Card>
        </>
      )}
    </>
  );
}
