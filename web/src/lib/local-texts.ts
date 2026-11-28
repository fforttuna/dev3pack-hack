// El texto de cada constancia no está en la cadena: lo guarda este navegador (clave: dirección de la constancia).
import { canonicalize, decodeTextFromLink, encodeTextForLink, type RecordText } from "@/lib/avala";

const PREFIX = "avala:texto:";

export function saveText(record: string, text: RecordText): void {
  try {
    localStorage.setItem(PREFIX + record, encodeTextForLink(text));
  } catch {
    /* sin almacenamiento: la persona aún puede copiar los enlaces */
  }
}
export function loadText(record: string): RecordText | null {
  try {
    const v = localStorage.getItem(PREFIX + record);
    return v ? decodeTextFromLink(v) : null;
  } catch {
    return null;
  }
}
export { canonicalize };

export function origin(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}
export function verifyLink(record: string, text: RecordText | null): string {
  return `${origin()}/verificar/${record}${text ? "#t=" + encodeTextForLink(text) : ""}`;
}
/** Enlace de entrega: la operadora se lo pasa a la trabajadora para que reciba la constancia y su texto. */
export function deliveryLink(record: string, text: RecordText): string {
  return `${origin()}/mis-constancias#r=${record}&t=${encodeTextForLink(text)}`;
}
/** Lee un fragmento tipo `#r=...&t=...` o `#t=...`. */
export function parseFragment(hash: string): { r?: string; t?: string; p?: string } {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  return { r: p.get("r") ?? undefined, t: p.get("t") ?? undefined, p: p.get("p") ?? undefined };
}
