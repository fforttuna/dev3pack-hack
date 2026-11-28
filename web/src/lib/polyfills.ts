// web3.js y Anchor usan Buffer, que el navegador no trae. Se asegura antes de cargar nada más.
import { Buffer } from "buffer";

if (typeof globalThis !== "undefined" && !(globalThis as { Buffer?: unknown }).Buffer) {
  (globalThis as { Buffer?: unknown }).Buffer = Buffer;
}
