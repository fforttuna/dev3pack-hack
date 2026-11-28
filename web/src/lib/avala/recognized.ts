import { PublicKey } from "@solana/web3.js";

/**
 * Redes reconocidas por Avala, por la dirección de su cuenta Network (la PDA, no la autoridad).
 * Esta lista se mantiene a mano: agrega aquí cada dirección que Avala reconozca.
 * Vacía por ahora. También se puede ampliar con NEXT_PUBLIC_REDES_RECONOCIDAS (separadas por coma).
 */
export const RECOGNIZED_NETWORKS: readonly string[] = [];

function parseList(raw: string | undefined): string[] {
  if (!raw) return [];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const s = part.trim();
    if (!s) continue;
    try {
      out.push(new PublicKey(s).toBase58());
    } catch {
      // entrada inválida: se ignora
    }
  }
  return out;
}

/** Referencia estática para que Next la incluya en el cliente. */
const fromEnv = parseList(process.env.NEXT_PUBLIC_REDES_RECONOCIDAS);
const fromFile = parseList(RECOGNIZED_NETWORKS.join(","));

export function isRecognizedNetwork(address: string | PublicKey | null | undefined): boolean {
  if (!address) return false;
  const a = typeof address === "string" ? address.trim() : address.toBase58();
  return fromFile.includes(a) || fromEnv.includes(a);
}
