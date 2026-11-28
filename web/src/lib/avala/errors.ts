// Traducción de errores del programa (6000+) y de Anchor a español simple.

const PROGRAM_ERRORS: Record<number, string> = {
  6000: "Esta cuenta no administra la red. Solo quien creó la red puede hacer este cambio.",
  6001: "Esta operadora no está autorizada en la red o fue desactivada, así que no puede firmar.",
  6002: "Solo la operadora que firmó la constancia puede revocarla.",
  6003: "Esta constancia es de otra persona. Solo la trabajadora nombrada puede aceptarla.",
  6004: "Esta constancia ya fue aceptada.",
  6005: "Esta constancia fue revocada y ya no se puede cambiar.",
  6006: "El nombre está vacío o es demasiado largo.",
  6007: "Falta la huella del texto de la constancia.",
  6008: "Un contador llegó a su máximo.",
  6009: "Esta reserva ya no está abierta: ya fue confirmada, cancelada o cerrada.",
  6010: "Todavía no llega la fecha límite de la reserva, así que aún no se puede cerrar por vencimiento.",
  6011: "La fecha límite ya pasó. Pide un enlace de reserva nuevo con una fecha futura.",
  6012: "La fecha límite está demasiado lejos (máximo un año).",
  6013: "El monto de la garantía no es válido.",
  6014: "Solo quien dejó la garantía puede confirmar que se hizo el tour.",
  6015: "Solo la guía puede cancelar la reserva.",
  6016: "Solo la guía o quien reservó pueden cerrar una reserva vencida.",
  6017: "Esta constancia todavía no fue aceptada por la guía, así que no se puede reservar.",
  6018: "No puedes reservar tu propio tour: quien reserva no puede ser la guía.",
  6019: "La cuenta de la guía no coincide con la de la reserva.",
  6020: "La cuenta de quien reservó no coincide con la de la reserva.",
  6021: "Esta reserva no corresponde a esta constancia.",
  6022: "La garantía retenida no alcanza para este movimiento.",
  6023: "La garantía es menor al mínimo permitido: 0,01 SOL (moneda de prueba, sin valor real).",
};

// Errores comunes del marco Anchor (códigos < 6000)
const ANCHOR_ERRORS: Record<number, string> = {
  2001: "Esta cuenta no tiene permiso para esta acción.",
  2003: "Los datos enviados no coinciden con lo esperado.",
  2006: "La dirección indicada no corresponde a esta red u operadora.",
  3007: "La dirección indicada no pertenece a esta aplicación.",
  3012: "Esa cuenta todavía no existe. Revisa que la red, la operadora o la constancia estén creadas.",
  3003: "No se pudieron leer los datos de esa cuenta.",
};

/** Error cuyo mensaje ya está escrito para la persona: se muestra tal cual. */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

export interface FriendlyError {
  message: string;
  code?: number;
  raw: string;
}

function collectText(e: unknown): string {
  if (e instanceof Error) {
    const anyE = e as Error & { logs?: string[]; transactionLogs?: string[] };
    const logs = anyE.logs ?? anyE.transactionLogs ?? [];
    return [e.message, ...logs].join("\n");
  }
  try {
    return typeof e === "string" ? e : JSON.stringify(e);
  } catch {
    return String(e);
  }
}

export function extractCode(text: string): number | undefined {
  let m = text.match(/Error Number: (\d+)/);
  if (m) return Number(m[1]);
  m = text.match(/custom program error: 0x([0-9a-fA-F]+)/);
  if (m) return parseInt(m[1], 16);
  m = text.match(/"Custom":\s*(\d+)/);
  if (m) return Number(m[1]);
  return undefined;
}

export function translateError(e: unknown): FriendlyError {
  const raw = collectText(e);
  if (e instanceof UserFacingError) return { message: e.message, raw };
  const code = extractCode(raw);
  if (code !== undefined) {
    const msg = PROGRAM_ERRORS[code] ?? ANCHOR_ERRORS[code];
    if (msg) return { message: msg, code, raw };
  }
  const low = raw.toLowerCase();
  if (/already in use/.test(low)) return { message: "Eso ya existe: la red, la operadora o la constancia ya fue creada con estos datos.", raw };
  if (/user rejected|rejected the request|declined|cancel/.test(low)) return { message: "Cancelaste la firma. No se hizo ningún cambio.", raw };
  if (/insufficient (funds|lamports)|attempt to debit an account but found no record|0x1\b/.test(low))
    return { message: "Tu cuenta no tiene saldo de práctica suficiente. Espera un momento a que se cargue e inténtalo de nuevo. Si usas Phantom, revisa que esté en la red de prueba.", raw };
  if (/blockhash not found|block height exceeded|expired/.test(low)) return { message: "La firma tardó demasiado y venció. Inténtalo de nuevo.", raw };
  if (/failed to fetch|networkerror|fetch failed|econnrefused|timed? ?out/.test(low))
    return { message: "No pudimos conectar con la red. Revisa tu conexión e inténtalo de nuevo.", raw };
  if (/not connected|wallet not connected|walletnotconnected/.test(low)) return { message: "Todavía no hay una cuenta lista para firmar. Espera un momento e inténtalo de nuevo.", raw };
  if (/invalid public key|non-base58|invalid.*address/.test(low)) return { message: "La dirección no es válida. Cópiala de nuevo completa.", raw };
  return { message: "No se pudo completar la acción. Inténtalo de nuevo.", code, raw };
}
