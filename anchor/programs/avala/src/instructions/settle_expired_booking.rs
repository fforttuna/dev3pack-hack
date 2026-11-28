use anchor_lang::prelude::*;

use super::booking_common::{pay_out, require_open};
use crate::{
    constants::*,
    error::AvalaError,
    events::BookingSettled,
    state::{Booking, BookingStatus},
};

#[derive(Accounts)]
pub struct SettleExpiredBooking<'info> {
    /// La guía o el turista de esta reserva; nadie más.
    #[account(
        constraint = caller.key() == booking.guide || caller.key() == booking.tourist
            @ AvalaError::OnlyPartiesCanSettle
    )]
    pub caller: Signer<'info>,
    #[account(
        mut,
        seeds = [BOOKING_SEED, booking.record.as_ref(), booking.tourist.as_ref(), &booking.nonce.to_le_bytes()],
        bump = booking.bump
    )]
    pub booking: Account<'info, Booking>,
    /// CHECK: se valida contra booking.guide; solo recibe lamports.
    #[account(mut, address = booking.guide @ AvalaError::WrongGuideAccount)]
    pub guide: UncheckedAccount<'info>,
    /// CHECK: se valida contra booking.tourist; solo recibe lamports.
    #[account(mut, address = booking.tourist @ AvalaError::WrongTouristAccount)]
    pub tourist: UncheckedAccount<'info>,
}

pub fn handle_settle_expired_booking(ctx: Context<SettleExpiredBooking>) -> Result<()> {
    require_open(&ctx.accounts.booking)?;
    let now = Clock::get()?.unix_timestamp;
    require!(now >= ctx.accounts.booking.deadline, AvalaError::BookingNotExpired);

    // Mitad a la guía; si el monto es impar, el lamport sobrante va al turista.
    let amount = ctx.accounts.booking.amount;
    let to_guide = amount / 2;
    // to_guide = amount / 2 <= amount, así que esta resta no puede desbordar.
    let to_tourist = amount - to_guide;

    let booking = &mut ctx.accounts.booking;
    booking.status = BookingStatus::Split;
    booking.closed_at = Some(now);

    pay_out(&ctx.accounts.booking, &ctx.accounts.guide.to_account_info(), to_guide)?;
    pay_out(&ctx.accounts.booking, &ctx.accounts.tourist.to_account_info(), to_tourist)?;

    emit!(BookingSettled {
        booking: ctx.accounts.booking.key(),
        paid_to_guide: to_guide,
        paid_to_tourist: to_tourist,
    });
    Ok(())
}
