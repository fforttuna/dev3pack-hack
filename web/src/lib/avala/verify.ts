import { PublicKey } from "@solana/web3.js";
import type { Program, Idl } from "@anchor-lang/core";
import { fetchNetwork, fetchOperator, fetchRecord, type NetworkView, type OperatorView, type RecordView } from "./accounts";
import { bytesEqual, hashRecordText, type RecordText } from "./text";

export type TextCheck = "matches" | "tampered" | "no-text";

export interface Verification {
  state: "found" | "not-found" | "bad-address";
  record?: RecordView;
  operator?: OperatorView | null;
  network?: NetworkView | null;
  textCheck?: TextCheck;
  text?: RecordText | null;
}

/** Verificación pública: solo lee la cadena, sin billetera. */
export async function verifyRecord(program: Program<Idl>, address: string, text: RecordText | null): Promise<Verification> {
  let key: PublicKey;
  try {
    key = new PublicKey(address);
  } catch {
    return { state: "bad-address" };
  }
  const record = await fetchRecord(program, key);
  if (!record) return { state: "not-found" };
  const [operator, network] = await Promise.all([fetchOperator(program, record.operator), fetchNetwork(program, record.network)]);
  let textCheck: TextCheck = "no-text";
  if (text) {
    const hash = await hashRecordText(text);
    textCheck = bytesEqual(hash, record.contentHash) ? "matches" : "tampered";
  }
  return { state: "found", record, operator, network, textCheck, text: textCheck === "matches" ? text : null };
}
