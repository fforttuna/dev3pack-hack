use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::AvalaError,
    events::OperatorAuthorized,
    state::{Network, Operator},
};

#[derive(Accounts)]
pub struct AuthorizeOperator<'info> {
    /// Solo la administradora de la red puede autorizar.
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [NETWORK_SEED, network.authority.as_ref()],
        bump = network.bump,
        has_one = authority @ AvalaError::NotNetworkAuthority
    )]
    pub network: Account<'info, Network>,
    /// Billetera que recibe el permiso de firmar. No necesita firmar aquí.
    /// CHECK: solo se usa su dirección como semilla y se guarda como dato.
    pub wallet: UncheckedAccount<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Operator::INIT_SPACE,
        seeds = [OPERATOR_SEED, network.key().as_ref(), wallet.key().as_ref()],
        bump
    )]
    pub operator: Account<'info, Operator>,
    pub system_program: Program<'info, System>,
}

pub fn handle_authorize_operator(ctx: Context<AuthorizeOperator>, name: String) -> Result<()> {
    require!(
        !name.is_empty() && name.len() <= MAX_OPERATOR_NAME_LEN,
        AvalaError::InvalidName
    );

    let network = &mut ctx.accounts.network;
    network.operator_count = network
        .operator_count
        .checked_add(1)
        .ok_or(AvalaError::CounterOverflow)?;

    let operator = &mut ctx.accounts.operator;
    operator.network = network.key();
    operator.wallet = ctx.accounts.wallet.key();
    operator.name = name;
    operator.active = true;
    operator.record_count = 0;
    operator.authorized_at = Clock::get()?.unix_timestamp;
    operator.bump = ctx.bumps.operator;

    emit!(OperatorAuthorized {
        network: network.key(),
        operator: operator.key(),
        wallet: operator.wallet,
    });
    Ok(())
}
