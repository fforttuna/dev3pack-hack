use anchor_lang::prelude::*;

/// Red de operadoras. Una por administradora.
/// Seeds: ["network", authority]
#[account]
#[derive(InitSpace)]
pub struct Network {
    pub authority: Pubkey,
    #[max_len(32)]
    pub name: String,
    pub operator_count: u32,
    pub created_at: i64,
    pub bump: u8,
}

/// Permiso de una billetera para firmar constancias dentro de una red.
/// Seeds: ["operator", network, wallet]
#[account]
#[derive(InitSpace)]
pub struct Operator {
    pub network: Pubkey,
    pub wallet: Pubkey,
    #[max_len(48)]
    pub name: String,
    pub active: bool,
    pub record_count: u64,
    pub authorized_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum RecordStatus {
    Pending,
    Accepted,
    Revoked,
}

/// Constancia de experiencia laboral. Solo guarda wallets, la huella
/// SHA-256 del texto (calculada fuera de la cadena), estado y fechas.
/// Seeds: ["record", operator, index en little-endian]
#[account]
#[derive(InitSpace)]
pub struct Record {
    pub network: Pubkey,
    pub operator: Pubkey,
    pub operator_wallet: Pubkey,
    pub worker: Pubkey,
    pub content_hash: [u8; 32],
    pub status: RecordStatus,
    pub issued_at: i64,
    pub accepted_at: Option<i64>,
    pub revoked_at: Option<i64>,
    /// Tours confirmados por el turista con la garantía ya pagada a la guía.
    pub tourist_confirmations: u32,
    pub index: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum BookingStatus {
    Open,
    Completed,
    Cancelled,
    Split,
}

/// Reserva con garantía. Los lamports de la garantía quedan retenidos en esta
/// misma cuenta (propiedad del programa), además de su renta. La cuenta nunca
/// se cierra: queda como registro y su renta permanece.
/// Seeds: ["booking", record, tourist, nonce en little-endian]
#[account]
#[derive(InitSpace)]
pub struct Booking {
    pub record: Pubkey,
    pub tourist: Pubkey,
    /// Quien cobra: la trabajadora de la constancia (record.worker).
    pub guide: Pubkey,
    pub amount: u64,
    pub deadline: i64,
    pub status: BookingStatus,
    pub created_at: i64,
    pub closed_at: Option<i64>,
    pub nonce: u64,
    pub bump: u8,
}
