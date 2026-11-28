use anchor_lang::prelude::*;

use crate::{error::AvalaError, state::{Booking, BookingStatus}};

/// Exige que la reserva siga abierta.
pub fn require_open(booking: &Booking) -> Result<()> {
    require!(booking.status == BookingStatus::Open, AvalaError::BookingNotOpen);
    Ok(())
}

/// Mueve lamports desde la cuenta Booking (propiedad del programa) a `to`.
/// No se puede usar el System Program porque la cuenta lleva datos. Nunca deja
/// la cuenta por debajo de su mínimo exento de renta.
pub fn pay_out<'info>(
    booking: &Account<'info, Booking>,
    to: &AccountInfo<'info>,
    lamports: u64,
) -> Result<()> {
    if lamports == 0 {
        return Ok(());
    }
    let info = booking.to_account_info();
    let min_rent = Rent::get()?.minimum_balance(info.data_len());
    let remaining = info
        .lamports()
        .checked_sub(lamports)
        .ok_or(AvalaError::InsufficientEscrow)?;
    require!(remaining >= min_rent, AvalaError::InsufficientEscrow);
    info.sub_lamports(lamports)?;
    to.add_lamports(lamports)?;
    Ok(())
}
