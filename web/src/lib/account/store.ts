// Cuentas locales del dispositivo. Versión de hackatón (red de prueba): las llaves viven en localStorage,
// sin cifrar, porque es lo más simple y compatible. Quien limpie los datos del navegador pierde la cuenta.
import { Keypair } from "@solana/web3.js";

const ACCOUNTS_KEY = "avala:cuentas:v1";
const MODE_KEY = "avala:modo";

export type SignMode = "local" | "phantom";

export interface LocalAccount {
  id: string;
  name: string;
  keypair: Keypair;
}

interface StoredAccount {
  id: string;
  name: string;
  secret: number[];
}
interface StoredState {
  active: string | null;
  accounts: StoredAccount[];
}

export interface AccountsState {
  active: string | null;
  accounts: LocalAccount[];
}

export const PRESET_NAMES = ["Red", "Operadora", "Trabajadora", "Turista"] as const;

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export function createLocalAccount(name: string): LocalAccount {
  return { id: newId(), name: name.trim().slice(0, 24) || "Mi cuenta", keypair: Keypair.generate() };
}

export function loadAccounts(): AccountsState {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return { active: null, accounts: [] };
    const parsed = JSON.parse(raw) as StoredState;
    const accounts: LocalAccount[] = [];
    for (const a of parsed.accounts ?? []) {
      try {
        accounts.push({ id: a.id, name: a.name, keypair: Keypair.fromSecretKey(Uint8Array.from(a.secret)) });
      } catch {
        /* cuenta dañada: se omite */
      }
    }
    const active = accounts.some((a) => a.id === parsed.active) ? parsed.active : (accounts[0]?.id ?? null);
    return { active, accounts };
  } catch {
    return { active: null, accounts: [] };
  }
}

export function saveAccounts(state: AccountsState): void {
  try {
    const stored: StoredState = {
      active: state.active,
      accounts: state.accounts.map((a) => ({ id: a.id, name: a.name, secret: Array.from(a.keypair.secretKey) })),
    };
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(stored));
  } catch {
    /* sin almacenamiento: la cuenta vive solo mientras la página siga abierta */
  }
}

export function loadMode(): SignMode {
  try {
    return localStorage.getItem(MODE_KEY) === "phantom" ? "phantom" : "local";
  } catch {
    return "local";
  }
}
export function saveMode(mode: SignMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    /* no pasa nada */
  }
}

// Libreta de nombres: nombre que se le puso a una dirección (p. ej. desde un enlace de invitación).
const NAME_PREFIX = "avala:nombre:";
export function saveName(address: string, name: string): void {
  try {
    if (name.trim()) localStorage.setItem(NAME_PREFIX + address, name.trim().slice(0, 80));
  } catch {
    /* no pasa nada */
  }
}
export function loadName(address: string): string | null {
  try {
    return localStorage.getItem(NAME_PREFIX + address);
  } catch {
    return null;
  }
}
