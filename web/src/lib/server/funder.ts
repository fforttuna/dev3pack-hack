// Lógica del servidor de la carga de SOL de práctica. Solo se importa desde Route Handlers.
import { readFileSync } from "node:fs";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";

export const FUND_AMOUNT = 0.05 * LAMPORTS_PER_SOL; // lo que se transfiere
export const FUND_THRESHOLD = 0.02 * LAMPORTS_PER_SOL; // solo se carga si el saldo está por debajo
export const MAX_FUNDS_PER_ADDRESS = 3;
export const MAX_FUNDS_PER_HOUR = 20;
const FUNDER_RESERVE = 0.01 * LAMPORTS_PER_SOL; // la cargadora nunca queda en cero
const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

/**
 * LÍMITE CONOCIDO (versión de hackatón): los topes viven en la memoria del proceso. En un servidor sin estado
 * (p. ej. Vercel) cada instancia lleva su propia cuenta y se reinician al reciclarla, así que no son un tope
 * duro. Lo que realmente acota el gasto es el saldo de la llave cargadora (devnet, sin valor).
 */
const perAddress = new Map<string, number>();
let hourly: number[] = [];
const inFlight = new Set<string>();
let sending = 0; // envíos en curso: se descuentan del saldo de la cargadora al decidir si alcanza

/** Código que la web reconoce para mostrar un mensaje claro cuando no se pueden preparar cuentas nuevas. */
export const NO_CAPACITY_CODE = "sin-cupo";
export const NO_CAPACITY_MESSAGE = "En este momento no podemos preparar cuentas nuevas. Intenta más tarde.";

export class FundError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    /** Si el envío falló sin duda alguna, el cupo reservado se devuelve. Si es dudoso (p. ej. tardó), se conserva. */
    public definitive = false,
  ) {
    super(message);
  }
}

export function loadFunder(env: NodeJS.ProcessEnv = process.env): Keypair | null {
  try {
    const path = env.FUNDER_KEYPAIR_PATH?.trim();
    const inline = env.FUNDER_SECRET_KEY?.trim();
    const raw = path ? readFileSync(path, "utf8") : inline;
    if (!raw) return null;
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw) as number[]));
  } catch {
    return null; // nunca se imprime el motivo: podría revelar algo de la llave
  }
}

function isLocalHost(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "127.0.0.1" || h === "localhost" || h === "::1" || h === "[::1]";
  } catch {
    return false;
  }
}

/** Solo devnet o un validador local; si no se puede comprobar, se niega. */
export async function assertTestNetwork(connection: Connection, rpcUrl: string, cluster: string): Promise<void> {
  const refuse = new FundError(403, "Esta función solo está disponible en la red de prueba.");
  if (cluster === "mainnet-beta" || cluster === "testnet") throw refuse;
  if (isLocalHost(rpcUrl)) return;
  if (/mainnet/i.test(rpcUrl)) throw refuse;
  if (/devnet/i.test(rpcUrl)) return;
  try {
    if ((await connection.getGenesisHash()) === DEVNET_GENESIS) return;
  } catch {
    /* se niega abajo */
  }
  throw refuse;
}

export function parseAddress(value: unknown): PublicKey | null {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) return null;
  try {
    return new PublicKey(value);
  } catch {
    return null;
  }
}

/** Espera la confirmación consultando (sin WebSocket, que no funciona bien dentro del servidor de Next). */
async function waitConfirmed(connection: Connection, signature: string, lastValidBlockHeight: number): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const st = value[0];
    if (st?.err) throw new FundError(502, "No se pudo completar la carga. Inténtalo de nuevo.", undefined, true);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    if ((await connection.getBlockHeight("confirmed")) > lastValidBlockHeight) break;
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new FundError(502, "La carga tardó demasiado. Inténtalo de nuevo en un momento.");
}

export interface FundOutcome {
  funded: boolean;
  balance: number;
  signature?: string;
}

export async function fundAddress(connection: Connection, funder: Keypair, target: PublicKey): Promise<FundOutcome> {
  const key = target.toBase58();
  if (inFlight.has(key)) throw new FundError(429, "Ya estamos preparando esta cuenta. Espera un momento.");
  inFlight.add(key);
  try {
    const balance = await connection.getBalance(target, "confirmed");
    if (balance >= FUND_THRESHOLD) return { funded: false, balance };

    const used = perAddress.get(key) ?? 0;
    if (used >= MAX_FUNDS_PER_ADDRESS) throw new FundError(429, "Esta cuenta ya recibió el máximo de saldo de práctica permitido.");
    const now = Date.now();
    hourly = hourly.filter((t) => now - t < 3_600_000);
    if (hourly.length >= MAX_FUNDS_PER_HOUR) throw new FundError(429, NO_CAPACITY_MESSAGE, NO_CAPACITY_CODE);

    // Se reserva el cupo (hora y dirección) ANTES de enviar: sin ningún await entre la comprobación y la reserva,
    // así una ráfaga de solicitudes no puede saltarse el tope. Se devuelve si el envío falla sin duda alguna.
    perAddress.set(key, used + 1);
    hourly.push(now);
    sending++;
    let released = false;
    const release = (): void => {
      if (released) return;
      released = true;
      const left = (perAddress.get(key) ?? 1) - 1;
      if (left > 0) perAddress.set(key, left);
      else perAddress.delete(key);
      const i = hourly.indexOf(now);
      if (i >= 0) hourly.splice(i, 1);
    };
    let maybeSent = false; // desde que se envía, un fallo dudoso conserva el cupo (la transferencia podría haber llegado)
    try {
      const funderBalance = await connection.getBalance(funder.publicKey, "confirmed");
      if (funderBalance < sending * FUND_AMOUNT + FUNDER_RESERVE) throw new FundError(503, NO_CAPACITY_MESSAGE, NO_CAPACITY_CODE, true);

      const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: target, lamports: FUND_AMOUNT }));
      const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
      tx.feePayer = funder.publicKey;
      tx.recentBlockhash = blockhash;
      tx.sign(funder);
      maybeSent = true;
      const signature = await connection.sendRawTransaction(tx.serialize());
      await waitConfirmed(connection, signature, lastValidBlockHeight);
      return { funded: true, balance: balance + FUND_AMOUNT, signature };
    } catch (e) {
      const definitive = e instanceof FundError && e.definitive;
      // Antes de enviar, o con un rechazo claro de la red, el cupo vuelve. Si tardó sin respuesta, se conserva.
      if (!maybeSent || definitive || !(e instanceof FundError)) release();
      throw e;
    } finally {
      sending--;
    }
  } finally {
    inFlight.delete(key);
  }
}
