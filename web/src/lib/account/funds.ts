import type { Connection, PublicKey } from "@solana/web3.js";
import { lamportsToSol } from "@/lib/avala/sol";

/** Saldo mínimo (en lamports) a partir del cual la app no pide más SOL de práctica. Igual al umbral del servidor. */
export const LOW_BALANCE = 20_000_000;

export type FundsResult = { ok: true; funded: boolean } | { ok: false; message: string; code?: string };

const NO_CAPACITY_MESSAGE = "En este momento no podemos preparar cuentas nuevas. Intenta más tarde.";

/** Pide SOL de práctica para la dirección. Nunca lanza: devuelve un mensaje amable si algo falla. */
export async function requestFunds(address: string): Promise<FundsResult> {
  try {
    const res = await fetch("/api/fondos", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ address }),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; funded?: boolean; error?: string; code?: string } | null;
    if (res.ok && body?.ok) return { ok: true, funded: !!body.funded };
    // «sin-cupo»: la caja de práctica está vacía o se llegó al tope por hora. Mensaje claro, nunca un error técnico.
    if (body?.code === "sin-cupo") return { ok: false, message: NO_CAPACITY_MESSAGE, code: body.code };
    return { ok: false, message: body?.error ?? "No pudimos preparar tu cuenta ahora. Inténtalo de nuevo en un momento.", code: body?.code };
  } catch {
    return { ok: false, message: "No pudimos preparar tu cuenta: revisa tu conexión e inténtalo de nuevo." };
  }
}

async function balanceOf(connection: Connection, key: PublicKey): Promise<number> {
  return connection.getBalance(key, "confirmed");
}

/**
 * Se asegura de que la cuenta tenga saldo de práctica: si está bajo, lo pide y espera a verlo.
 * `needed` es lo que la acción siguiente necesita (garantía incluida), en lamports.
 * Devuelve null si todo bien, o un mensaje amable si no alcanzó.
 */
export function ensureFunds(connection: Connection, key: PublicKey, needed = 0): Promise<string | null> {
  const id = `${key.toBase58()}:${needed}`;
  let p = inFlight.get(id);
  if (!p) {
    p = doEnsure(connection, key, needed).finally(() => inFlight.delete(id));
    inFlight.set(id, p);
  }
  return p;
}
const inFlight = new Map<string, Promise<string | null>>();

async function doEnsure(connection: Connection, key: PublicKey, needed: number): Promise<string | null> {
  let balance = await balanceOf(connection, key).catch(() => -1);
  if (balance >= Math.max(LOW_BALANCE, needed)) return null;
  const r = await requestFunds(key.toBase58());
  if (r.ok && r.funded) {
    for (let i = 0; i < 8; i++) {
      balance = await balanceOf(connection, key).catch(() => balance);
      if (balance >= LOW_BALANCE) break;
      await new Promise((ok) => setTimeout(ok, 700));
    }
  }
  if (needed > 0 && balance >= 0 && balance < needed) {
    if (!r.ok && r.code === "sin-cupo") return `${NO_CAPACITY_MESSAGE} Tu cuenta no tiene saldo suficiente para esta garantía.`;
    return `Tu cuenta no tiene saldo de práctica suficiente para esta garantía (necesita ${lamportsToSol(needed)} SOL (moneda de prueba, sin valor real) y tiene ${lamportsToSol(Math.max(balance, 0))} SOL). Pídele a la guía una garantía menor.`;
  }
  if (!r.ok && balance <= 0) return r.message;
  return null;
}
