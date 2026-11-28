use anchor_lang::prelude::*;

use super::booking_common::{pay_out, require_open};
use crate::{
    constants::*,
    error::AvalaError,
    events::BookingCancelled,
    state::{Booking, BookingStatus},
};

#[derive(Accounts)]
pub struct CancelBooking<'info> {
    pub guide: Signer<'info>,
    #[account(
        mut,
        seeds = [BOOKING_SEED, booking.record.as_ref(), booking.tourist.as_ref(), &booking.nonce.to_le_bytes()],
        bump = booking.bump,
        has_one = guide @ AvalaError::OnlyGuideCanCancel
    )]
    pub booking: Account<'info, Booking>,
    /// CHECK: se valida contra booking.tourist; solo recibe lamports.
    #[account(mut, address = booking.tourist @ AvalaError::WrongTouristAccount)]
    pub tourist: UncheckedAccount<'info>,
}

pub fn handle_cancel_booking(ctx: Context<CancelBooking>) -> Result<()> {
    require_open(&ctx.accounts.booking)?;
    let amount = ctx.accounts.booking.amount;

    let booking = &mut ctx.accounts.booking;
    booking.status = BookingStatus::Cancelled;
    booking.closed_at = Some(Clock::get()?.unix_timestamp);

    pay_out(&ctx.accounts.booking, &ctx.accounts.tourist.to_account_info(), amount)?;

    emit!(BookingCancelled {
        booking: ctx.accounts.booking.key(),
        paid_to_guide: 0,
        paid_to_tourist: amount,
    });
    Ok(())
}
