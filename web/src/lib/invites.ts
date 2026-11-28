"use client";

import { useSyncExternalStore } from "react";
import { PublicKey } from "@solana/web3.js";
import { origin } from "@/lib/local-texts";

// Enlaces de invitación: los datos van en el fragmento (#), que no llega a ningún servidor.

/** La operadora le pide a su red que la autorice. */
export function operatorInviteLink(address: string, name: string): string {
  return `${origin()}/mi-red#${new URLSearchParams({ o: address, n: name.trim() })}`;
}
/** La trabajadora le pide una constancia a su operadora. */
export function workerRequestLink(address: string, name: string): string {
  return `${origin()}/firmar#${new URLSearchParams({ w: address, n: name.trim() })}`;
}

export interface InviteParams {
  o?: string;
  w?: string;
  n?: string;
}
export function parseInvite(hash: string): InviteParams {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const valid = (v: string | null): string | undefined => {
    if (!v) return undefined;
    try {
      return new PublicKey(v).toBase58();
    } catch {
      return undefined;
    }
  };
  return { o: valid(p.get("o")), w: valid(p.get("w")), n: p.get("n")?.slice(0, 80) || undefined };
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}
/** Fragmento actual de la dirección (vacío en el servidor); se actualiza si cambia sin recargar. */
export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash, () => "");
}
