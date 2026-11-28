import { BN, type Program, type Idl } from "@anchor-lang/core";
import { PublicKey, SystemProgram, type GetProgramAccountsFilter, type TransactionInstruction } from "@solana/web3.js";
import { bookingPda } from "./pdas";
import { acc, fetchOperatorsOfNetwork, fetchRecordsByOperator, type OperatorView, type RecordView } from "./accounts";
import { lamportsToSol } from "./sol";

// Mismos límites que anchor/programs/avala/src/constants.rs
export const MIN_BOOKING_LAMPORTS = 10_000_000n; // 0,01 SOL
export const MAX_BOOKING_LAMPORTS = 10_000_000_000n; // 10 SOL
export const MAX_BOOKING_SECONDS = 365 * 24 * 60 * 60;
/** Costo aproximado de guardar el registro de la reserva (renta de la cuenta, no se recupera). */
export const BOOKING_RECORD_COST_SOL = "0,002";

export type BookingStatus = "open" | "completed" | "cancelled" | "split";

export interface BookingView {
  address: PublicKey;
  record: PublicKey;
  tourist: PublicKey;
  guide: PublicKey;
  amount: bigint; // lamports
  deadline: number; // segundos unix
  status: BookingStatus;
  createdAt: number;
  closedAt: number | null;
  nonce: bigint;
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  open: "Garantía retenida",
  completed: "Tour confirmado",
  cancelled: "Cancelada",
  split: "Vencida: repartida por mitades",
};

// Desplazamientos dentro de la cuenta Booking (8 de prefijo + campos en el orden de state.rs)
const BOOKING_RECORD_OFFSET = 8;
const BOOKING_TOURIST_OFFSET = 8 + 32;
const BOOKING_GUIDE_OFFSET = 8 + 32 + 32;

type Raw = Record<string, unknown>;

export function toBooking(address: PublicKey, a: Raw): BookingView {
  const key = Object.keys(a.status as object)[0]?.toLowerCase() ?? "open";
  const status: BookingStatus = key === "completed" ? "completed" : key === "cancelled" ? "cancelled" : key === "split" ? "split" : "open";
  const closed = a.closedAt;
  return {
    address,
    record: a.record as PublicKey,
    tourist: a.tourist as PublicKey,
    guide: a.guide as PublicKey,
    amount: BigInt(String(a.amount)),
    deadline: Number(String(a.deadline)),
    status,
    createdAt: Number(String(a.createdAt)),
    closedAt: closed === null || closed === undefined ? null : Number(String(closed)),
    nonce: BigInt(String(a.nonce)),
  };
}

export function isExpired(b: Pick<BookingView, "deadline">, nowSeconds: number = Math.floor(Date.now() / 1000)): boolean {
  return nowSeconds >= b.deadline;
}

/** Cómo se reparte una reserva vencida: mitad a la guía; si es impar, el lamport sobrante va a quien reservó. */
export function splitAmounts(amount: bigint): { guide: bigint; tourist: bigint } {
  const guide = amount / 2n;
  return { guide, tourist: amount - guide };
}

/** Aclaración uniforme que acompaña la primera mención de un monto en SOL en cada pantalla o cuadro. */
export const TEST_COIN_NOTE = "(moneda de prueba, sin valor real)";

export function describeAmount(b: Pick<BookingView, "amount">): string {
  return `${lamportsToSol(b.amount)} SOL`;
}

// ---- Instrucciones ----

/** Un número aleatorio de 64 bits para distinguir varias reservas del mismo turista sobre la misma constancia. */
export function randomNonce(): bigint {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return new DataView(b.buffer).getBigUint64(0, true);
}

export async function openBookingIx(
  program: Program<Idl>,
  tourist: PublicKey,
  record: PublicKey,
  nonce: bigint,
  amountLamports: bigint,
  deadlineSeconds: number,
): Promise<{ ix: TransactionInstruction; booking: PublicKey }> {
  const booking = bookingPda(program.programId, record, tourist, nonce);
  const ix = await program.methods
    .openBooking(new BN(nonce.toString()), new BN(amountLamports.toString()), new BN(deadlineSeconds))
    .accountsPartial({ tourist, record, booking, systemProgram: SystemProgram.programId })
    .instruction();
  return { ix, booking };
}

export async function confirmTourIx(program: Program<Idl>, tourist: PublicKey, b: BookingView): Promise<TransactionInstruction> {
  return program.methods.confirmTour().accountsPartial({ tourist, record: b.record, booking: b.address, guide: b.guide }).instruction();
}

export async function cancelBookingIx(program: Program<Idl>, guide: PublicKey, b: BookingView): Promise<TransactionInstruction> {
  return program.methods.cancelBooking().accountsPartial({ guide, booking: b.address, tourist: b.tourist }).instruction();
}

export async function settleExpiredBookingIx(program: Program<Idl>, caller: PublicKey, b: BookingView): Promise<TransactionInstruction> {
  return program.methods.settleExpiredBooking().accountsPartial({ caller, booking: b.address, guide: b.guide, tourist: b.tourist }).instruction();
}

// ---- Lectores ----
// `all()` de Anchor ya filtra por tamaño de cuenta y por el prefijo del tipo; sumamos un memcmp por campo.
// Son filtros de getProgramAccounts que el RPC público de devnet sí acepta.

const memcmp = (offset: number, key: PublicKey): GetProgramAccountsFilter => ({ memcmp: { offset, bytes: key.toBase58() } });

async function bookingsWhere(program: Program<Idl>, filters: GetProgramAccountsFilter[]): Promise<BookingView[]> {
  const rows = await acc(program, "booking").all(filters);
  return rows.map((r) => toBooking(r.publicKey, r.account as Raw)).sort((a, b) => a.createdAt - b.createdAt);
}

export async function fetchBooking(program: Program<Idl>, address: PublicKey): Promise<BookingView | null> {
  const a = await acc(program, "booking").fetchNullable(address);
  return a ? toBooking(address, a as Raw) : null;
}
export const fetchBookingsByRecord = (p: Program<Idl>, record: PublicKey) => bookingsWhere(p, [memcmp(BOOKING_RECORD_OFFSET, record)]);
export const fetchBookingsByGuide = (p: Program<Idl>, guide: PublicKey) => bookingsWhere(p, [memcmp(BOOKING_GUIDE_OFFSET, guide)]);
export const fetchBookingsByTourist = (p: Program<Idl>, tourist: PublicKey) => bookingsWhere(p, [memcmp(BOOKING_TOURIST_OFFSET, tourist)]);
/** Reservas de un turista sobre una constancia concreta. */
export const fetchBookingsByTouristAndRecord = (p: Program<Idl>, tourist: PublicKey, record: PublicKey) =>
  bookingsWhere(p, [memcmp(BOOKING_RECORD_OFFSET, record), memcmp(BOOKING_TOURIST_OFFSET, tourist)]);

// ---- Para un futuro asistente que recomienda guías (solo lectura) ----

export interface NetworkGuide {
  operator: OperatorView;
  /** Constancias Aceptadas de esa operadora, con su contador de tours confirmados (touristConfirmations). */
  records: RecordView[];
}

/** Las operadoras activas de una red y, de cada una, sus constancias Aceptadas con su contador de tours confirmados. */
export async function listNetworkGuides(program: Program<Idl>, network: PublicKey): Promise<NetworkGuide[]> {
  const operators = (await fetchOperatorsOfNetwork(program, network)).filter((o) => o.active);
  return Promise.all(
    operators.map(async (operator) => ({
      operator,
      records: (await fetchRecordsByOperator(program, operator.address)).filter((r) => r.status === "accepted"),
    })),
  );
}
