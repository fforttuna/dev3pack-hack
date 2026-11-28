import { b64urlDecode, b64urlEncode } from "./text";
import { MAX_BOOKING_LAMPORTS, MAX_BOOKING_SECONDS, MIN_BOOKING_LAMPORTS } from "./bookings";
import { lamportsToSol, solToLamports } from "./sol";

/** Propuesta de reserva que la guía comparte. Viaja en el fragmento (#) del enlace: no llega al servidor. */
export interface BookingProposal {
  record: string; // dirección de la constancia
  tour: string; // nombre corto del tour
  deadline: number; // segundos unix
  amount: bigint; // lamports
}

export const TOUR_NAME_MAX = 60;
/** Tope de la garantía que se ofrece en el formulario: una cuenta nueva recibe 0,05 SOL de práctica y debe quedarle para los costos. */
export const MAX_FORM_GUARANTEE_LAMPORTS = 40_000_000n; // 0,04 SOL

export function encodeProposal(p: BookingProposal): string {
  return b64urlEncode(JSON.stringify({ v: 1, r: p.record, n: p.tour.normalize("NFC").trim(), d: p.deadline, a: p.amount.toString() }));
}

export function decodeProposal(s: string): BookingProposal | null {
  try {
    const o = JSON.parse(b64urlDecode(s)) as Record<string, unknown>;
    if (typeof o.r !== "string" || typeof o.n !== "string" || !Number.isInteger(o.d) || typeof o.a !== "string" || !/^\d{1,20}$/.test(o.a)) return null;
    return { record: o.r, tour: o.n.slice(0, TOUR_NAME_MAX), deadline: o.d as number, amount: BigInt(o.a) };
  } catch {
    return null;
  }
}

/** Valida lo que escribe la guía. Devuelve un mensaje simple o null si todo está bien. */
export function validateProposalForm(tour: string, deadlineMs: number | null, solText: string, nowMs: number = Date.now()): string | null {
  if (!tour.trim()) return "Escribe el nombre del tour.";
  if (tour.trim().length > TOUR_NAME_MAX) return `El nombre del tour puede tener hasta ${TOUR_NAME_MAX} caracteres.`;
  if (deadlineMs === null || Number.isNaN(deadlineMs)) return "Elige la fecha y hora límite.";
  if (deadlineMs <= nowMs) return "La fecha límite debe estar en el futuro.";
  if (deadlineMs > nowMs + MAX_BOOKING_SECONDS * 1000) return "La fecha límite puede estar a lo más a un año.";
  const l = solToLamports(solText);
  if (l === null) return "Escribe la garantía en SOL, por ejemplo 0,02.";
  if (l < MIN_BOOKING_LAMPORTS) return `La garantía mínima es ${lamportsToSol(MIN_BOOKING_LAMPORTS)} SOL.`;
  const max = MAX_FORM_GUARANTEE_LAMPORTS < MAX_BOOKING_LAMPORTS ? MAX_FORM_GUARANTEE_LAMPORTS : MAX_BOOKING_LAMPORTS;
  if (l > max) return `La garantía máxima es ${lamportsToSol(max)} SOL, para que una cuenta nueva pueda cubrirla.`;
  return null;
}
