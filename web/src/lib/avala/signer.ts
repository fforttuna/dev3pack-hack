import type { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";

/** Lo que se le muestra a la persona antes de firmar, en lenguaje simple. */
export interface SignIntent {
  /** Qué va a pasar, p. ej. «Vas a crear tu red «RedTur»». */
  title: string;
  detail?: string;
  /** Si la acción mueve SOL (garantía), cuánto, en lamports. La confirmación lo muestra. */
  lamports?: bigint;
  /** Si hay garantía: fecha límite (segundos unix) hasta la que queda retenida. */
  deadline?: number;
  /** Cuenta (dirección) de la persona con quien se actúa, p. ej. quien invita; se muestra como código corto. */
  counterpart?: string;
}

/** La persona canceló en la confirmación o en la ventana de firma: no se hizo nada. */
export class SignCancelled extends Error {
  constructor() {
    super("Cancelaste la acción. No se hizo ningún cambio.");
    this.name = "SignCancelled";
  }
}

/**
 * Lo único que la app necesita de quien firma. Las pantallas solo usan esto (vía el hook `useAvalaSigner`),
 * nunca la llave directamente. Por omisión firma una cuenta guardada en el dispositivo; Phantom es opcional.
 */
export interface AvalaSigner {
  /** Dirección pública de quien firma; null si todavía no hay cuenta (o no se conectó la opción externa). */
  publicKey: PublicKey | null;
  connected: boolean;
  connecting: boolean;
  /** Abre el flujo para conectar (solo cuando se usa una billetera externa). */
  connect(): void;
  disconnect(): Promise<void>;
  /**
   * Firma y envía una transacción (o instrucciones sueltas) y devuelve la firma de la transacción.
   * Con la cuenta del dispositivo, antes pide confirmación con `intent`; también asegura saldo de práctica.
   */
  signAndSend(tx: Transaction | TransactionInstruction[], intent?: SignIntent): Promise<string>;
  /** Hay algo con qué firmar en este dispositivo. */
  available: boolean;
}
