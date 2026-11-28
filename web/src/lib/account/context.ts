"use client";

import { createContext } from "react";
import type { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import type { SignIntent } from "@/lib/avala";
import type { SignMode } from "./store";

export interface AccountInfo {
  id: string;
  name: string;
  address: string;
}

export interface AccountContextValue {
  /** false hasta que el navegador leyó sus datos (evita diferencias al hidratar). */
  ready: boolean;
  mode: SignMode;
  accounts: AccountInfo[];
  activeId: string | null;
  /** Dirección de quien firma (cuenta local activa, o Phantom si se eligió). */
  publicKey: PublicKey | null;
  /** Se está cargando SOL de práctica a la cuenta. */
  preparing: boolean;
  prepareMessage: string | null;
  /** Crea la primera cuenta si todavía no hay ninguna (no hace nada con Phantom). */
  ensureAccount(): void;
  addAccount(name: string): void;
  switchAccount(id: string): void;
  choosePhantom(): void;
  chooseLocal(): void;
  phantomInstalled: boolean;
  phantomConnecting: boolean;
  signAndSend(tx: Transaction | TransactionInstruction[], intent?: SignIntent): Promise<string>;
}

export const AccountContext = createContext<AccountContextValue | null>(null);
