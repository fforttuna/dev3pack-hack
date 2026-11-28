use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::AvalaError,
    events::RecordIssued,
    state::{Network, Operator, Record, RecordStatus},
};

#[derive(Accounts)]
pub struct IssueRecord<'info> {
    /// Billetera de la operadora: firma y paga la cuenta de la constancia.
    #[account(mut)]
    pub operator_wallet: Signer<'info>,
    pub network: Account<'info, Network>,
    /// Si la billetera nunca fue autorizada, esta cuenta no existe y la
    /// transacción falla. Si fue desactivada, falla con OperatorNotActive.
    #[account(
        mut,
        seeds = [OPERATOR_SEED, network.key().as_ref(), operator_wallet.key().as_ref()],
        bump = operator.bump,
        constraint = operator.active @ AvalaError::OperatorNotActive
    )]
    pub operator: Account<'info, Operator>,
    #[account(
        init,
        payer = operator_wallet,
        space = 8 + Record::INIT_SPACE,
        seeds = [RECORD_SEED, operator.key().as_ref(), &operator.record_count.to_le_bytes()],
        bump
    )]
    pub record: Account<'info, Record>,
    pub system_program: Program<'info, System>,
}

pub fn handle_issue_record(
    ctx: Context<IssueRecord>,
    content_hash: [u8; 32],
    worker: Pubkey,
) -> Result<()> {
    require!(content_hash != [0u8; 32], AvalaError::InvalidContentHash);

    let operator = &mut ctx.accounts.operator;
    let index = operator.record_count;
    operator.record_count = index
        .checked_add(1)
        .ok_or(AvalaError::CounterOverflow)?;

    let record = &mut ctx.accounts.record;
    record.network = ctx.accounts.network.key();
    record.operator = operator.key();
    record.operator_wallet = ctx.accounts.operator_wallet.key();
    record.worker = worker;
    record.content_hash = content_hash;
    record.status = RecordStatus::Pending;
    record.issued_at = Clock::get()?.unix_timestamp;
    record.accepted_at = None;
    record.revoked_at = None;
    record.tourist_confirmations = 0;
    record.index = index;
    record.bump = ctx.bumps.record;

    emit!(RecordIssued {
        record: record.key(),
        operator: operator.key(),
        worker,
        content_hash,
        index,
    });
    Ok(())
}
