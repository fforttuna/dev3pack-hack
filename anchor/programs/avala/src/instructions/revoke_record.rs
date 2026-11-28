use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::AvalaError,
    events::RecordRevoked,
    state::{Record, RecordStatus},
};

#[derive(Accounts)]
pub struct RevokeRecord<'info> {
    /// Solo la operadora que emitió la constancia (aunque ya esté desactivada).
    pub operator_wallet: Signer<'info>,
    #[account(
        mut,
        seeds = [RECORD_SEED, record.operator.as_ref(), &record.index.to_le_bytes()],
        bump = record.bump,
        has_one = operator_wallet @ AvalaError::NotRecordIssuer
    )]
    pub record: Account<'info, Record>,
}

pub fn handle_revoke_record(ctx: Context<RevokeRecord>) -> Result<()> {
    let record = &mut ctx.accounts.record;
    require!(
        record.status != RecordStatus::Revoked,
        AvalaError::RecordRevoked
    );

    // No se cierra la cuenta: queda marcada como revocada.
    record.status = RecordStatus::Revoked;
    record.revoked_at = Some(Clock::get()?.unix_timestamp);

    emit!(RecordRevoked {
        record: record.key(),
        operator_wallet: ctx.accounts.operator_wallet.key(),
    });
    Ok(())
}
