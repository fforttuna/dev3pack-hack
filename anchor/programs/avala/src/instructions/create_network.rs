use anchor_lang::prelude::*;

use crate::{
    constants::*, error::AvalaError, events::NetworkCreated, state::Network,
};

#[derive(Accounts)]
pub struct CreateNetwork<'info> {
    /// Quien crea la red pasa a ser su administradora y paga la cuenta.
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + Network::INIT_SPACE,
        seeds = [NETWORK_SEED, authority.key().as_ref()],
        bump
    )]
    pub network: Account<'info, Network>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_network(ctx: Context<CreateNetwork>, name: String) -> Result<()> {
    require!(
        !name.is_empty() && name.len() <= MAX_NETWORK_NAME_LEN,
        AvalaError::InvalidName
    );

    let network = &mut ctx.accounts.network;
    network.authority = ctx.accounts.authority.key();
    network.name = name;
    network.operator_count = 0;
    network.created_at = Clock::get()?.unix_timestamp;
    network.bump = ctx.bumps.network;

    emit!(NetworkCreated {
        network: network.key(),
        authority: network.authority,
    });
    Ok(())
}
