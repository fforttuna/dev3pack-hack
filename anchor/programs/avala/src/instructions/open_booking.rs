use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

use crate::{
    constants::*,
    error::AvalaError,
    events::BookingOpened,
    state::{Booking, BookingStatus, Record, RecordStatus},
};

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct OpenBooking<'info> {
    /// El turista firma, deposita la garantía y paga la renta de la reserva.
    #[account(mut)]
    pub tourist: Signer<'info>,
    #[account(
        seeds = [RECORD_SEED, record.operator.as_ref(), &record.index.to_le_bytes()],
        bump = record.bump,
        constraint = record.status == RecordStatus::Accepted @ AvalaError::RecordNotAccepted,
        constraint = record.worker != tourist.key() @ AvalaError::TouristIsGuide
    )]
    pub record: Account<'info, Record>,
    #[account(
        init,
        payer = tourist,
        space = 8 + Booking::INIT_SPACE,
        seeds = [BOOKING_SEED, record.key().as_ref(), tourist.key().as_ref(), &nonce.to_le_bytes()],
        bump
    )]
    pub booking: Account<'info, Booking>,
    pub system_program: Program<'info, System>,
}

pub fn handle_open_booking(
    ctx: Context<OpenBooking>,
    nonce: u64,
    amount: u64,
    deadline: i64,
) -> Result<()> {
    require!(amount > 0 && amount <= MAX_BOOKING_LAMPORTS, AvalaError::InvalidAmount);
    require!(amount >= MIN_BOOKING_LAMPORTS, AvalaError::AmountBelowMinimum);
    let now = Clock::get()?.unix_timestamp;
    require!(deadline > now, AvalaError::DeadlineNotInFuture);
    let latest = now
        .checked_add(MAX_BOOKING_SECONDS)
        .ok_or(AvalaError::DeadlineTooFar)?;
    require!(deadline <= latest, AvalaError::DeadlineTooFar);

    let booking = &mut ctx.accounts.booking;
    booking.record = ctx.accounts.record.key();
    booking.tourist = ctx.accounts.tourist.key();
    booking.guide = ctx.accounts.record.worker;
    booking.amount = amount;
    booking.deadline = deadline;
    booking.status = BookingStatus::Open;
    booking.created_at = now;
    booking.closed_at = None;
    booking.nonce = nonce;
    booking.bump = ctx.bumps.booking;

    // La garantía queda retenida en la propia cuenta Booking.
    transfer(
        CpiContext::new(
            anchor_lang::system_program::ID,
            Transfer {
                from: ctx.accounts.tourist.to_account_info(),
                to: ctx.accounts.booking.to_account_info(),
            },
        ),
        amount,
    )?;

    emit!(BookingOpened {
        booking: ctx.accounts.booking.key(),
        record: ctx.accounts.record.key(),
        tourist: ctx.accounts.tourist.key(),
        guide: ctx.accounts.record.worker,
        amount,
        deadline,
    });
    Ok(())
}
