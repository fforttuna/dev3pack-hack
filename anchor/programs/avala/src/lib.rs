// Avala: constancias de experiencia laboral en turismo, firmadas por quien
// trabajó con la persona y verificables por cualquiera. Sin datos personales
// en la cadena: solo wallets, la huella del texto, estados y fechas.
pub mod constants;
pub mod error;
pub mod events;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("GRsULcg9bmZWcTiubKwP8GxdQFm1J2Ny7TXrpGratwd8");

#[program]
pub mod avala {
    use super::*;

    /// Inscribe una red a nombre de quien firma.
    pub fn create_network(ctx: Context<CreateNetwork>, name: String) -> Result<()> {
        instructions::create_network::handle_create_network(ctx, name)
    }

    /// La administradora da permiso de firmar a una billetera.
    pub fn authorize_operator(ctx: Context<AuthorizeOperator>, name: String) -> Result<()> {
        instructions::authorize_operator::handle_authorize_operator(ctx, name)
    }

    /// La administradora activa o desactiva a una operadora.
    pub fn set_operator_active(ctx: Context<SetOperatorActive>, active: bool) -> Result<()> {
        instructions::set_operator_active::handle_set_operator_active(ctx, active)
    }

    /// Una operadora activa emite una constancia en estado Pendiente.
    pub fn issue_record(
        ctx: Context<IssueRecord>,
        content_hash: [u8; 32],
        worker: Pubkey,
    ) -> Result<()> {
        instructions::issue_record::handle_issue_record(ctx, content_hash, worker)
    }

    /// La trabajadora nombrada acepta la constancia.
    pub fn accept_record(ctx: Context<AcceptRecord>) -> Result<()> {
        instructions::accept_record::handle_accept_record(ctx)
    }

    /// La operadora emisora revoca la constancia (queda marcada, no se borra).
    pub fn revoke_record(ctx: Context<RevokeRecord>) -> Result<()> {
        instructions::revoke_record::handle_revoke_record(ctx)
    }

    /// El turista deposita una garantía sobre una constancia aceptada.
    pub fn open_booking(
        ctx: Context<OpenBooking>,
        nonce: u64,
        amount: u64,
        deadline: i64,
    ) -> Result<()> {
        instructions::open_booking::handle_open_booking(ctx, nonce, amount, deadline)
    }

    /// El turista confirma el tour: la garantía pasa a la guía y suma al contador.
    pub fn confirm_tour(ctx: Context<ConfirmTour>) -> Result<()> {
        instructions::confirm_tour::handle_confirm_tour(ctx)
    }

    /// La guía cancela: la garantía vuelve al turista.
    pub fn cancel_booking(ctx: Context<CancelBooking>) -> Result<()> {
        instructions::cancel_booking::handle_cancel_booking(ctx)
    }

    /// Pasado el plazo, la guía o el turista reparten la garantía por mitades.
    pub fn settle_expired_booking(ctx: Context<SettleExpiredBooking>) -> Result<()> {
        instructions::settle_expired_booking::handle_settle_expired_booking(ctx)
    }
}
