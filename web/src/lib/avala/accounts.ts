import { PublicKey, type Connection, type GetProgramAccountsFilter } from "@solana/web3.js";
import type { Program, Idl } from "@anchor-lang/core";
import { networkPda, operatorPda } from "./pdas";

export type RecordStatus = "pending" | "accepted" | "revoked";

export interface NetworkView {
  address: PublicKey;
  authority: PublicKey;
  name: string;
  operatorCount: number;
  createdAt: number;
}
export interface OperatorView {
  address: PublicKey;
  network: PublicKey;
  wallet: PublicKey;
  name: string;
  active: boolean;
  recordCount: number;
  authorizedAt: number;
}
export interface RecordView {
  address: PublicKey;
  network: PublicKey;
  operator: PublicKey;
  operatorWallet: PublicKey;
  worker: PublicKey;
  contentHash: Uint8Array;
  status: RecordStatus;
  issuedAt: number;
  acceptedAt: number | null;
  revokedAt: number | null;
  /** Tours confirmados con garantía pagada. */
  touristConfirmations: number;
  index: number;
}

// Desplazamientos dentro de cada cuenta (8 bytes de prefijo + campos en orden de state.rs)
const OPERATOR_WALLET_OFFSET = 8 + 32;
const OPERATOR_NETWORK_OFFSET = 8;
const RECORD_OPERATOR_OFFSET = 8 + 32;
const RECORD_OPERATOR_WALLET_OFFSET = 8 + 32 + 32;
const RECORD_WORKER_OFFSET = 8 + 32 + 32 + 32;

type Raw = Record<string, unknown>;
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v.toString()));
const optNum = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v.toString()));

function statusOf(v: unknown): RecordStatus {
  const key = Object.keys(v as object)[0]?.toLowerCase();
  if (key === "accepted") return "accepted";
  if (key === "revoked") return "revoked";
  return "pending";
}

export function toNetwork(address: PublicKey, a: Raw): NetworkView {
  return { address, authority: a.authority as PublicKey, name: a.name as string, operatorCount: num(a.operatorCount), createdAt: num(a.createdAt) };
}
export function toOperator(address: PublicKey, a: Raw): OperatorView {
  return {
    address,
    network: a.network as PublicKey,
    wallet: a.wallet as PublicKey,
    name: a.name as string,
    active: a.active as boolean,
    recordCount: num(a.recordCount),
    authorizedAt: num(a.authorizedAt),
  };
}
export function toRecord(address: PublicKey, a: Raw): RecordView {
  return {
    address,
    network: a.network as PublicKey,
    operator: a.operator as PublicKey,
    operatorWallet: a.operatorWallet as PublicKey,
    worker: a.worker as PublicKey,
    contentHash: Uint8Array.from(a.contentHash as number[]),
    status: statusOf(a.status),
    issuedAt: num(a.issuedAt),
    acceptedAt: optNum(a.acceptedAt),
    revokedAt: optNum(a.revokedAt),
    touristConfirmations: num(a.touristConfirmations),
    index: num(a.index),
  };
}

// El IDL se carga como JSON genérico, así que los clientes de cuentas se tipan a mano aquí.
interface AccountClient {
  fetchNullable(address: PublicKey): Promise<unknown>;
  all(filters?: GetProgramAccountsFilter[]): Promise<{ publicKey: PublicKey; account: unknown }[]>;
}
export const acc = (program: Program<Idl>, name: "network" | "operator" | "record" | "booking"): AccountClient =>
  (program.account as unknown as Record<string, AccountClient>)[name];

// fetchNullable devuelve null si la cuenta no existe (o no es de este programa).
export async function fetchNetwork(program: Program<Idl>, address: PublicKey): Promise<NetworkView | null> {
  const a = await acc(program, "network").fetchNullable(address);
  return a ? toNetwork(address, a as Raw) : null;
}
export async function fetchNetworkByAuthority(program: Program<Idl>, authority: PublicKey): Promise<NetworkView | null> {
  return fetchNetwork(program, networkPda(program.programId, authority));
}
export async function fetchOperator(program: Program<Idl>, address: PublicKey): Promise<OperatorView | null> {
  const a = await acc(program, "operator").fetchNullable(address);
  return a ? toOperator(address, a as Raw) : null;
}
export async function fetchOperatorOf(program: Program<Idl>, network: PublicKey, wallet: PublicKey): Promise<OperatorView | null> {
  return fetchOperator(program, operatorPda(program.programId, network, wallet));
}
export async function fetchRecord(program: Program<Idl>, address: PublicKey): Promise<RecordView | null> {
  const a = await acc(program, "record").fetchNullable(address);
  return a ? toRecord(address, a as Raw) : null;
}

const memcmp = (offset: number, key: PublicKey) => ({ memcmp: { offset, bytes: key.toBase58() } });

export async function fetchOperatorsOfNetwork(program: Program<Idl>, network: PublicKey): Promise<OperatorView[]> {
  const rows = await acc(program, "operator").all([memcmp(OPERATOR_NETWORK_OFFSET, network)]);
  return rows.map((r) => toOperator(r.publicKey, r.account as Raw)).sort((a, b) => a.authorizedAt - b.authorizedAt);
}
/** Las redes en las que esta billetera es operadora. */
export async function fetchOperatorsByWallet(program: Program<Idl>, wallet: PublicKey): Promise<OperatorView[]> {
  const rows = await acc(program, "operator").all([memcmp(OPERATOR_WALLET_OFFSET, wallet)]);
  return rows.map((r) => toOperator(r.publicKey, r.account as Raw));
}
export async function fetchRecordsByOperator(program: Program<Idl>, operator: PublicKey): Promise<RecordView[]> {
  const rows = await acc(program, "record").all([memcmp(RECORD_OPERATOR_OFFSET, operator)]);
  return rows.map((r) => toRecord(r.publicKey, r.account as Raw)).sort((a, b) => a.index - b.index);
}
/** Todo lo que firmó esta billetera, en cualquier red. */
export async function fetchRecordsByOperatorWallet(program: Program<Idl>, wallet: PublicKey): Promise<RecordView[]> {
  const rows = await acc(program, "record").all([memcmp(RECORD_OPERATOR_WALLET_OFFSET, wallet)]);
  return rows.map((r) => toRecord(r.publicKey, r.account as Raw)).sort((a, b) => a.issuedAt - b.issuedAt);
}
export async function fetchRecordsByWorker(program: Program<Idl>, worker: PublicKey): Promise<RecordView[]> {
  const rows = await acc(program, "record").all([memcmp(RECORD_WORKER_OFFSET, worker)]);
  return rows.map((r) => toRecord(r.publicKey, r.account as Raw)).sort((a, b) => a.issuedAt - b.issuedAt);
}

export async function walletBalance(connection: Connection, wallet: PublicKey): Promise<number> {
  return connection.getBalance(wallet);
}
