import { AnchorProvider, Program, type Idl } from "@anchor-lang/core";
import { Connection, Keypair, PublicKey, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import idlJson from "./idl.json";
import { PROGRAM_ID_STRING, RPC_URL } from "./config";

export const PROGRAM_ID = new PublicKey(PROGRAM_ID_STRING);

export interface SignerWallet {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
}

/** Billetera de solo lectura: sirve para leer y armar instrucciones sin pedir nada a nadie. */
const readOnlyWallet: SignerWallet = {
  publicKey: Keypair.generate().publicKey,
  signTransaction: () => Promise.reject(new Error("Solo lectura")),
  signAllTransactions: () => Promise.reject(new Error("Solo lectura")),
};

let sharedConnection: Connection | null = null;
export function getConnection(rpcUrl: string = RPC_URL): Connection {
  if (rpcUrl !== RPC_URL) return new Connection(rpcUrl, "confirmed");
  sharedConnection ??= new Connection(RPC_URL, "confirmed");
  return sharedConnection;
}

// El IDL trae su propia dirección; se reemplaza por la configurada para poder cambiar de red.
export function getProgram(connection: Connection, wallet: SignerWallet = readOnlyWallet, programId: PublicKey = PROGRAM_ID): Program<Idl> {
  const provider = new AnchorProvider(connection, wallet, { commitment: "confirmed" });
  return new Program({ ...(idlJson as Idl), address: programId.toBase58() }, provider);
}
