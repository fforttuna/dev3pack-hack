use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::AvalaError,
    events::RecordAccepted,
    state::{Record, RecordStatus},
};

#[derive(Accounts)]
pub struct AcceptRecord<'info> {
    /// Solo la trabajadora nombrada en la constancia.
    pub worker: Signer<'info>,
    #[account(
        mut,
        seeds = [RECORD_SEED, record.operator.as_ref(), &record.index.to_le_bytes()],
        bump = record.bump,
        has_one = worker @ AvalaError::NotRecordWorker
    )]
    pub record: Account<'info, Record>,
}

pub fn handle_accept_record(ctx: Context<AcceptRecord>) -> Result<()> {
    let record = &mut ctx.accounts.record;
    match record.status {
        RecordStatus::Pending => {}
        RecordStatus::Accepted => return err!(AvalaError::RecordAlreadyAccepted),
        RecordStatus::Revoked => return err!(AvalaError::RecordRevoked),
    }

    record.status = RecordStatus::Accepted;
    record.accepted_at = Some(Clock::get()?.unix_timestamp);

    emit!(RecordAccepted {
        record: record.key(),
        worker: ctx.accounts.worker.key(),
    });
    Ok(())
}
