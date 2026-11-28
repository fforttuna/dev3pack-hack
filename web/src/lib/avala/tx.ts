import { Transaction, type Connection, type TransactionInstruction } from "@solana/web3.js";
import type { SignerWallet } from "./program";

/** Firma y envía una transacción con la billetera. Si no trae pagador ni bloque reciente, se los pone. */
export async function sendTransaction(connection: Connection, wallet: SignerWallet, tx: Transaction): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer ??= wallet.publicKey;
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  const signed = await wallet.signTransaction(tx);
  // La simulación previa (preflight) deja los registros del programa en el error, que luego se traducen.
  const signature = await connection.sendRawTransaction(signed.serialize(), { preflightCommitment: "confirmed" });
  const res = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`custom program error: ${JSON.stringify(res.value.err)}`);
  return signature;
}

/** Firma y envía instrucciones con la billetera. Devuelve la firma de la transacción. */
export function sendInstructions(connection: Connection, wallet: SignerWallet, instructions: TransactionInstruction[]): Promise<string> {
  return sendTransaction(connection, wallet, new Transaction().add(...instructions));
}
