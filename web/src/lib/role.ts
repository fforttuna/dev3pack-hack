"use client";

import { useCallback, useSyncExternalStore } from "react";

// «¿Qué quieres hacer?»: la elección se recuerda en este navegador y define el menú.
export type Role = "red" | "operadora" | "constancia" | "reserva" | "verificar";

export interface RoleInfo {
  id: Role;
  titulo: string;
  texto: string;
  href: string;
  menu: { href: string; label: string }[];
}

export const ROLES: RoleInfo[] = [
  { id: "red", titulo: "Represento a una red o asociación de turismo", texto: "Inscribe tu red y autoriza a las empresas que pueden firmar.", href: "/mi-red", menu: [{ href: "/mi-red", label: "Mi red" }] },
  { id: "operadora", titulo: "Tengo una empresa de turismo", texto: "Firma la experiencia de quien trabajó contigo.", href: "/firmar", menu: [{ href: "/firmar", label: "Firmar" }] },
  {
    id: "constancia", titulo: "Trabajo en turismo y quiero mi constancia", texto: "Pídela, compártela con un enlace o un código QR y recibe reservas de tours con garantía.", href: "/mis-constancias",
    menu: [{ href: "/mis-constancias", label: "Mis constancias" }, { href: "/mis-reservas", label: "Mis reservas" }],
  },
  { id: "reserva", titulo: "Soy turista y tengo una reserva", texto: "Mira tus reservas y la garantía de cada una.", href: "/mis-reservas", menu: [{ href: "/mis-reservas", label: "Mis reservas" }] },
  { id: "verificar", titulo: "Quiero comprobar una constancia", texto: "Comprueba una constancia. No necesitas cuenta.", href: "/verificar", menu: [{ href: "/verificar", label: "Verificar" }] },
];

const KEY = "avala:rol";
const EVENT = "avala:rol-cambio";

function read(): Role | null {
  try {
    const v = localStorage.getItem(KEY);
    return ROLES.some((r) => r.id === v) ? (v as Role) : null;
  } catch {
    return null;
  }
}
function subscribe(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/** Rol recordado (null si no hay o antes de hidratar) y forma de cambiarlo. */
export function useRole(): { role: Role | null; setRole: (r: Role | null) => void } {
  const role = useSyncExternalStore(subscribe, read, () => null);
  const setRole = useCallback((r: Role | null) => {
    try {
      if (r) localStorage.setItem(KEY, r);
      else localStorage.removeItem(KEY);
    } catch {
      /* sin almacenamiento: el menú vuelve a mostrar todo */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { role, setRole };
}
