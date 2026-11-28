use anchor_lang::prelude::*;

use super::booking_common::{pay_out, require_open};
use crate::{
    constants::*,
    error::AvalaError,
    events::TourConfirmed,
    state::{Booking, BookingStatus, Record, RecordStatus},
};

#[derive(Accounts)]
pub struct ConfirmTour<'info> {
    pub tourist: Signer<'info>,
    // Diseño: una constancia revocada después de abrir la reserva NO bloquea
    // confirmar, cancelar ni cerrar (la plata nunca queda atrapada); solo
    // bloquea abrir reservas nuevas y sumar al contador (ver el handler).
    #[account(
        mut,
        seeds = [RECORD_SEED, record.operator.as_ref(), &record.index.to_le_bytes()],
        bump = record.bump
    )]
    pub record: Account<'info, Record>,
    #[account(
        mut,
        seeds = [BOOKING_SEED, record.key().as_ref(), booking.tourist.as_ref(), &booking.nonce.to_le_bytes()],
        bump = booking.bump,
        has_one = record @ AvalaError::BookingRecordMismatch,
        has_one = tourist @ AvalaError::OnlyBookingTourist
    )]
    pub booking: Account<'info, Booking>,
    /// CHECK: se valida contra booking.guide; solo recibe lamports.
    #[account(mut, address = booking.guide @ AvalaError::WrongGuideAccount)]
    pub guide: UncheckedAccount<'info>,
}

pub fn handle_confirm_tour(ctx: Context<ConfirmTour>) -> Result<()> {
    require_open(&ctx.accounts.booking)?;
    let amount = ctx.accounts.booking.amount;

    // Primero el estado y el contador; después se mueven los fondos (un solo pago).
    // Si la constancia fue revocada, se paga igual a la guía pero no se suma al
    // contador: la reputación no crece sobre una constancia revocada.
    let record = &mut ctx.accounts.record;
    let counted = record.status != RecordStatus::Revoked;
    if counted {
        record.tourist_confirmations = record
            .tourist_confirmations
            .checked_add(1)
            .ok_or(AvalaError::CounterOverflow)?;
    }
    let confirmations = record.tourist_confirmations;

    let booking = &mut ctx.accounts.booking;
    booking.status = BookingStatus::Completed;
    booking.closed_at = Some(Clock::get()?.unix_timestamp);

    pay_out(&ctx.accounts.booking, &ctx.accounts.guide.to_account_info(), amount)?;

    emit!(TourConfirmed {
        booking: ctx.accounts.booking.key(),
        paid_to_guide: amount,
        paid_to_tourist: 0,
        tourist_confirmations: confirmations,
        counted,
    });
    Ok(())
}
