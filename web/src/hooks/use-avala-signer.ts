"use client";

import { useContext, useEffect, useMemo } from "react";
import { useConnection } from "@solana/wallet-adapter-react";
import { getProgram, type AvalaSigner } from "@/lib/avala";
import { AccountContext, type AccountContextValue } from "@/lib/account/context";

export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error("AccountProvider ausente");
  return ctx;
}

/**
 * ÚNICO punto de la app que habla con quien firma. Por omisión es la cuenta creada sola en este dispositivo
 * (ver AccountProvider); Phantom queda como opción secundaria. Las pantallas no cambian entre una y otra.
 */
export function useAvalaSigner(): AvalaSigner & { connection: ReturnType<typeof useConnection>["connection"]; program: ReturnType<typeof getProgram> } {
  const { connection } = useConnection();
  const a = useAccount();
  // Para leer cuentas y armar instrucciones basta una billetera de solo lectura; firmar pasa por signAndSend.
  const program = useMemo(() => getProgram(connection), [connection]);
  return {
    connection,
    program,
    publicKey: a.publicKey,
    connected: !!a.publicKey,
    connecting: a.phantomConnecting,
    connect: a.choosePhantom,
    disconnect: async () => a.chooseLocal(),
    signAndSend: a.signAndSend,
    available: true,
  };
}

/** Las pantallas que necesitan firmar lo llaman: la primera vez se crea la cuenta del dispositivo. */
export function useRequireAccount(): void {
  const { ready, ensureAccount } = useAccount();
  useEffect(() => {
    if (ready) ensureAccount();
  }, [ready, ensureAccount]);
}
