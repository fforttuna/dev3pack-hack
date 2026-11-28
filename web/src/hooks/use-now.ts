"use client";

import { useEffect, useState } from "react";

/** Hora actual en segundos, actualizada cada segundo. Solo sirve para mostrar; el plazo real lo decide la cadena. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatRemaining(seconds: number): string {
  if (seconds <= 0) return "vencida";
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  if (d > 0) return `vence en ${d} d ${h} h`;
  if (h > 0) return `vence en ${h} h ${m} min`;
  if (m > 0) return `vence en ${m} min ${s} s`;
  return `vence en ${s} s`;
}
