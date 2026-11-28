// El texto de la constancia vive fuera de la cadena. Aquí se define su forma fija,
// su serialización canónica y la huella (SHA-256) que sí se guarda en la cadena.

export interface RecordText {
  trabajadora: string;
  rol: string;
  desde: string; // AAAA-MM-DD
  hasta: string; // AAAA-MM-DD
  descripcion: string;
  operadora: string;
  red: string;
}

// Orden fijo de los campos. No cambiar sin cambiar VERSION.
export const FIELD_ORDER = ["trabajadora", "rol", "desde", "hasta", "descripcion", "operadora", "red"] as const;
const VERSION = 1;

export const LIMITS = { trabajadora: 80, rol: 80, descripcion: 400 } as const;

function norm(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Serialización canónica: JSON con orden fijo, sin espacios, NFC, UTF-8. */
export function canonicalize(t: RecordText): string {
  const ordered: Record<string, string | number> = { v: VERSION };
  for (const k of FIELD_ORDER) ordered[k] = norm(String(t[k] ?? ""));
  return JSON.stringify(ordered);
}

export function canonicalBytes(t: RecordText): Uint8Array {
  return new TextEncoder().encode(canonicalize(t));
}

export async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes); // asegura un ArrayBuffer propio
  return new Uint8Array(await crypto.subtle.digest("SHA-256", copy));
}

export function isAllZero(b: Uint8Array): boolean {
  return b.every((x) => x === 0);
}

/** Huella de 32 bytes del texto. Rechaza la huella de solo ceros. */
export async function hashRecordText(t: RecordText): Promise<Uint8Array> {
  const h = await sha256(canonicalBytes(t));
  if (h.length !== 32 || isAllZero(h)) throw new Error("La huella no es válida.");
  return h;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export function toHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// base64url sin relleno, sobre UTF-8
export function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlDecode(s: string): string {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Texto -> fragmento del enlace. Se guarda el texto ya canónico. */
export function encodeTextForLink(t: RecordText): string {
  return b64urlEncode(canonicalize(t));
}

/** Fragmento del enlace -> texto. Devuelve null si no se puede leer o no tiene la forma esperada. */
export function decodeTextFromLink(encoded: string): RecordText | null {
  try {
    const obj: unknown = JSON.parse(b64urlDecode(encoded));
    if (typeof obj !== "object" || obj === null) return null;
    const o = obj as Record<string, unknown>;
    const out = {} as Record<string, string>;
    for (const k of FIELD_ORDER) {
      if (typeof o[k] !== "string") return null;
      out[k] = o[k] as string;
    }
    return out as unknown as RecordText;
  } catch {
    return null;
  }
}

export function validateText(t: RecordText): string | null {
  if (!norm(t.trabajadora)) return "Escribe el nombre de la trabajadora.";
  if (norm(t.trabajadora).length > LIMITS.trabajadora) return "El nombre es demasiado largo.";
  if (!norm(t.rol)) return "Escribe el rol.";
  if (norm(t.rol).length > LIMITS.rol) return "El rol es demasiado largo.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.desde) || !/^\d{4}-\d{2}-\d{2}$/.test(t.hasta)) return "Elige las fechas de inicio y término.";
  if (t.hasta < t.desde) return "La fecha de término no puede ser anterior a la de inicio.";
  if (!norm(t.descripcion)) return "Escribe una descripción corta.";
  if (norm(t.descripcion).length > LIMITS.descripcion) return `La descripción puede tener hasta ${LIMITS.descripcion} caracteres.`;
  return null;
}
