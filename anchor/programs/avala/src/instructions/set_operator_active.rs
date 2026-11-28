use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::AvalaError,
    events::OperatorActiveChanged,
    state::{Network, Operator},
};

#[derive(Accounts)]
pub struct SetOperatorActive<'info> {
    pub authority: Signer<'info>,
    #[account(
        seeds = [NETWORK_SEED, network.authority.as_ref()],
        bump = network.bump,
        has_one = authority @ AvalaError::NotNetworkAuthority
    )]
    pub network: Account<'info, Network>,
    /// Las semillas atan la operadora a esta red.
    #[account(
        mut,
        seeds = [OPERATOR_SEED, network.key().as_ref(), operator.wallet.as_ref()],
        bump = operator.bump
    )]
    pub operator: Account<'info, Operator>,
}

pub fn handle_set_operator_active(ctx: Context<SetOperatorActive>, active: bool) -> Result<()> {
    let operator = &mut ctx.accounts.operator;
    operator.active = active;

    emit!(OperatorActiveChanged {
        network: ctx.accounts.network.key(),
        operator: operator.key(),
        active,
    });
    Ok(())
}
