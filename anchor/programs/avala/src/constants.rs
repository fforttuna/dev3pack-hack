// Semillas de las PDAs y límites de texto.

pub const NETWORK_SEED: &[u8] = b"network";
pub const OPERATOR_SEED: &[u8] = b"operator";
pub const RECORD_SEED: &[u8] = b"record";

// Límites en bytes. Deben coincidir con los #[max_len(..)] de state.rs.
pub const MAX_NETWORK_NAME_LEN: usize = 32;
pub const MAX_OPERATOR_NAME_LEN: usize = 48;

// Reservas con garantía (capa 2).
pub const BOOKING_SEED: &[u8] = b"booking";
/// Garantía mínima: 0,01 SOL. Evita pagos minúsculos a cuentas sin fondos (regla de
/// renta) y encarece inflar el contador de confirmaciones.
pub const MIN_BOOKING_LAMPORTS: u64 = 10_000_000;
/// Garantía máxima por reserva: 10 SOL (la demo usa montos mucho menores).
pub const MAX_BOOKING_LAMPORTS: u64 = 10_000_000_000;
/// Plazo máximo: un año. No hay mínimo, para poder mostrar un vencimiento en la demo.
pub const MAX_BOOKING_SECONDS: i64 = 365 * 24 * 60 * 60;
