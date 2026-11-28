use anchor_lang::prelude::*;

// Único bloque de errores del programa.
#[error_code]
pub enum AvalaError {
    #[msg("No eres la administradora de esta red")]
    NotNetworkAuthority,
    #[msg("La operadora no está autorizada en esta red o está desactivada")]
    OperatorNotActive,
    #[msg("Solo la operadora que emitió la constancia puede revocarla")]
    NotRecordIssuer,
    #[msg("Solo la trabajadora nombrada puede aceptar esta constancia")]
    NotRecordWorker,
    #[msg("La constancia ya fue aceptada")]
    RecordAlreadyAccepted,
    #[msg("La constancia está revocada")]
    RecordRevoked,
    #[msg("El nombre es demasiado largo o está vacío")]
    InvalidName,
    #[msg("La huella del texto no puede estar vacía")]
    InvalidContentHash,
    #[msg("Un contador llegó a su máximo")]
    CounterOverflow,

    // Reservas con garantía (capa 2). Van al final para no mover los códigos anteriores.
    #[msg("La reserva no está abierta")]
    BookingNotOpen,
    #[msg("Aún no vence el plazo de la reserva")]
    BookingNotExpired,
    #[msg("El plazo debe estar en el futuro")]
    DeadlineNotInFuture,
    #[msg("El plazo está demasiado lejos (máximo un año)")]
    DeadlineTooFar,
    #[msg("El monto de la garantía no es válido")]
    InvalidAmount,
    #[msg("Solo el turista de esta reserva puede confirmar el tour")]
    OnlyBookingTourist,
    #[msg("Solo la guía puede cancelar la reserva")]
    OnlyGuideCanCancel,
    #[msg("Solo la guía o el turista pueden cerrar la reserva vencida")]
    OnlyPartiesCanSettle,
    #[msg("La constancia debe estar aceptada para reservar")]
    RecordNotAccepted,
    #[msg("El turista no puede ser la misma persona que la guía")]
    TouristIsGuide,
    #[msg("La cuenta de la guía no coincide con la de la reserva")]
    WrongGuideAccount,
    #[msg("La cuenta del turista no coincide con la de la reserva")]
    WrongTouristAccount,
    #[msg("La reserva no corresponde a esta constancia")]
    BookingRecordMismatch,
    #[msg("La garantía no alcanza para este movimiento")]
    InsufficientEscrow,
    #[msg("La garantía es menor al mínimo permitido")]
    AmountBelowMinimum,
}
