import { SystemProgram, type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import type { Program, Idl } from "@anchor-lang/core";
import { networkPda, operatorPda, recordPda } from "./pdas";
import { isAllZero } from "./text";

// Constructores de instrucciones. No envían nada: devuelven la instrucción lista para firmar.

export async function createNetworkIx(program: Program<Idl>, authority: PublicKey, name: string): Promise<TransactionInstruction> {
  return program.methods
    .createNetwork(name.trim())
    .accountsPartial({
      authority,
      network: networkPda(program.programId, authority),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function authorizeOperatorIx(
  program: Program<Idl>,
  authority: PublicKey,
  operatorWallet: PublicKey,
  name: string,
): Promise<TransactionInstruction> {
  const network = networkPda(program.programId, authority);
  return program.methods
    .authorizeOperator(name.trim())
    .accountsPartial({
      authority,
      network,
      wallet: operatorWallet,
      operator: operatorPda(program.programId, network, operatorWallet),
      systemProgram: SystemProgram.programId,
    })
    .instruction();
}

export async function setOperatorActiveIx(
  program: Program<Idl>,
  authority: PublicKey,
  operatorWallet: PublicKey,
  active: boolean,
): Promise<TransactionInstruction> {
  const network = networkPda(program.programId, authority);
  return program.methods
    .setOperatorActive(active)
    .accountsPartial({
      authority,
      network,
      operator: operatorPda(program.programId, network, operatorWallet),
    })
    .instruction();
}

/** `index` es el contador actual de la operadora (record_count): da la dirección de la nueva constancia. */
export async function issueRecordIx(
  program: Program<Idl>,
  operatorWallet: PublicKey,
  network: PublicKey,
  index: bigint | number,
  contentHash: Uint8Array,
  worker: PublicKey,
): Promise<{ ix: TransactionInstruction; record: PublicKey }> {
  if (contentHash.length !== 32) throw new Error("La huella debe tener 32 bytes.");
  if (isAllZero(contentHash)) throw new Error("La huella no es válida.");
  const operator = operatorPda(program.programId, network, operatorWallet);
  const record = recordPda(program.programId, operator, index);
  const ix = await program.methods
    .issueRecord(Array.from(contentHash), worker)
    .accountsPartial({ operatorWallet, network, operator, record, systemProgram: SystemProgram.programId })
    .instruction();
  return { ix, record };
}

export async function acceptRecordIx(program: Program<Idl>, worker: PublicKey, record: PublicKey): Promise<TransactionInstruction> {
  return program.methods.acceptRecord().accountsPartial({ worker, record }).instruction();
}

export async function revokeRecordIx(program: Program<Idl>, operatorWallet: PublicKey, record: PublicKey): Promise<TransactionInstruction> {
  return program.methods.revokeRecord().accountsPartial({ operatorWallet, record }).instruction();
}
