use anchor_lang::prelude::*;

#[event]
pub struct NetworkCreated {
    pub network: Pubkey,
    pub authority: Pubkey,
}

#[event]
pub struct OperatorAuthorized {
    pub network: Pubkey,
    pub operator: Pubkey,
    pub wallet: Pubkey,
}

#[event]
pub struct OperatorActiveChanged {
    pub network: Pubkey,
    pub operator: Pubkey,
    pub active: bool,
}

#[event]
pub struct RecordIssued {
    pub record: Pubkey,
    pub operator: Pubkey,
    pub worker: Pubkey,
    pub content_hash: [u8; 32],
    pub index: u64,
}

#[event]
pub struct RecordAccepted {
    pub record: Pubkey,
    pub worker: Pubkey,
}

#[event]
pub struct RecordRevoked {
    pub record: Pubkey,
    pub operator_wallet: Pubkey,
}

#[event]
pub struct BookingOpened {
    pub booking: Pubkey,
    pub record: Pubkey,
    pub tourist: Pubkey,
    pub guide: Pubkey,
    pub amount: u64,
    pub deadline: i64,
}

#[event]
pub struct TourConfirmed {
    pub booking: Pubkey,
    pub paid_to_guide: u64,
    pub paid_to_tourist: u64,
    pub tourist_confirmations: u32,
    /// false si la constancia estaba revocada: se pagó, pero no se sumó.
    pub counted: bool,
}

#[event]
pub struct BookingCancelled {
    pub booking: Pubkey,
    pub paid_to_guide: u64,
    pub paid_to_tourist: u64,
}

#[event]
pub struct BookingSettled {
    pub booking: Pubkey,
    pub paid_to_guide: u64,
    pub paid_to_tourist: u64,
}
