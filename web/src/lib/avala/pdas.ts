import { PublicKey } from "@solana/web3.js";

// Mismas semillas que anchor/programs/avala/src/constants.rs
const enc = new TextEncoder();

export function u64LE(n: bigint | number): Uint8Array {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, BigInt(n), true);
  return out;
}

export function networkPda(programId: PublicKey, authority: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([enc.encode("network"), authority.toBytes()], programId)[0];
}

export function operatorPda(programId: PublicKey, network: PublicKey, wallet: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc.encode("operator"), network.toBytes(), wallet.toBytes()],
    programId,
  )[0];
}

export function recordPda(programId: PublicKey, operator: PublicKey, index: bigint | number): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc.encode("record"), operator.toBytes(), u64LE(index)],
    programId,
  )[0];
}

export function bookingPda(programId: PublicKey, record: PublicKey, tourist: PublicKey, nonce: bigint | number): PublicKey {
  return PublicKey.findProgramAddressSync(
    [enc.encode("booking"), record.toBytes(), tourist.toBytes(), u64LE(nonce)],
    programId,
  )[0];
}
