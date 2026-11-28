// Pruebas de la reserva con garantía (capa 2), con LiteSVM y saldos exactos.
// Las comisiones las paga siempre una billetera aparte (`relayer`) para que
// los saldos de guía y turista se puedan comparar al lamport.
use {
    anchor_lang::{
        prelude::{Clock, Pubkey},
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, Space, ToAccountMetas,
    },
    avala::state::{Booking, BookingStatus, Record, RecordStatus},
    litesvm::{types::TransactionResult, LiteSVM},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

// Errores propios nuevos (siguen a los 9 anteriores, que van de 6000 a 6008).
const ERR_NOT_OPEN: u32 = 6009;
const ERR_NOT_EXPIRED: u32 = 6010;
const ERR_DEADLINE_PAST: u32 = 6011;
const ERR_DEADLINE_FAR: u32 = 6012;
const ERR_AMOUNT: u32 = 6013;
const ERR_ONLY_TOURIST: u32 = 6014;
const ERR_ONLY_GUIDE: u32 = 6015;
const ERR_ONLY_PARTIES: u32 = 6016;
const ERR_RECORD_NOT_ACCEPTED: u32 = 6017;
const ERR_TOURIST_IS_GUIDE: u32 = 6018;
const ERR_WRONG_GUIDE: u32 = 6019;
const ERR_WRONG_TOURIST: u32 = 6020;
const ERR_BELOW_MIN: u32 = 6023;
const ERR_INVALID_NAME: u32 = 6006;
const ERR_CONSTRAINT_SEEDS: u32 = 2006; // error estándar de Anchor
const ERR_ACCOUNT_NOT_INITIALIZED: u32 = 3012;

const NOW: i64 = 1_800_000_000;
const HASH: [u8; 32] = [5u8; 32];

struct W {
    svm: LiteSVM,
    relayer: Keypair,
    admin: Keypair,
    net: Pubkey,
    op: Keypair,
    guide: Keypair,
    tourist: Keypair,
    record: Pubkey,
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair, extra: &[&Keypair]) -> TransactionResult {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let mut signers: Vec<&Keypair> = vec![payer];
    signers.extend_from_slice(extra);
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &signers).unwrap();
    svm.send_transaction(tx)
}

fn assert_custom_error(res: TransactionResult, code: u32) {
    let err = res.expect_err("la transacción debía fallar");
    let logs = err.meta.logs.join("\n");
    let needle = format!("custom program error: {:#x}", code);
    assert!(logs.contains(&needle), "esperaba el error {code}; logs:\n{logs}");
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let kp = Keypair::new();
    svm.airdrop(&kp.pubkey(), 20_000_000_000).unwrap();
    kp
}

fn set_time(svm: &mut LiteSVM, t: i64) {
    let mut clock: Clock = svm.get_sysvar();
    clock.unix_timestamp = t;
    svm.set_sysvar(&clock);
}

fn read<T: AccountDeserialize>(svm: &LiteSVM, key: &Pubkey) -> T {
    let acc = svm.get_account(key).expect("la cuenta debe existir");
    let mut data: &[u8] = &acc.data;
    T::try_deserialize(&mut data).unwrap()
}

fn pda_network(a: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[avala::NETWORK_SEED, a.as_ref()], &avala::id()).0
}
fn pda_operator(n: &Pubkey, w: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[avala::OPERATOR_SEED, n.as_ref(), w.as_ref()], &avala::id()).0
}
fn pda_record(op: &Pubkey, i: u64) -> Pubkey {
    Pubkey::find_program_address(&[avala::RECORD_SEED, op.as_ref(), &i.to_le_bytes()], &avala::id()).0
}
fn pda_booking(record: &Pubkey, tourist: &Pubkey, nonce: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[avala::BOOKING_SEED, record.as_ref(), tourist.as_ref(), &nonce.to_le_bytes()],
        &avala::id(),
    )
    .0
}

fn ix_open(tourist: &Pubkey, record: &Pubkey, nonce: u64, amount: u64, deadline: i64) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::OpenBooking { nonce, amount, deadline }.data(),
        avala::accounts::OpenBooking {
            tourist: *tourist,
            record: *record,
            booking: pda_booking(record, tourist, nonce),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn ix_confirm(signer: &Pubkey, record: &Pubkey, booking: &Pubkey, guide: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::ConfirmTour {}.data(),
        avala::accounts::ConfirmTour {
            tourist: *signer,
            record: *record,
            booking: *booking,
            guide: *guide,
        }
        .to_account_metas(None),
    )
}

fn ix_cancel(signer: &Pubkey, booking: &Pubkey, tourist: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::CancelBooking {}.data(),
        avala::accounts::CancelBooking { guide: *signer, booking: *booking, tourist: *tourist }
            .to_account_metas(None),
    )
}

fn ix_settle(caller: &Pubkey, booking: &Pubkey, guide: &Pubkey, tourist: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::SettleExpiredBooking {}.data(),
        avala::accounts::SettleExpiredBooking {
            caller: *caller,
            booking: *booking,
            guide: *guide,
            tourist: *tourist,
        }
        .to_account_metas(None),
    )
}

// Red + operadora + constancia emitida (Pending) para la guía.
fn world() -> W {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/avala.so"));
    svm.add_program(avala::id(), bytes).unwrap();
    set_time(&mut svm, NOW);
    let relayer = funded(&mut svm);
    let admin = funded(&mut svm);
    let op = funded(&mut svm);
    let guide = funded(&mut svm);
    let tourist = funded(&mut svm);

    let net = pda_network(&admin.pubkey());
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::CreateNetwork { name: "Red".into() }.data(),
        avala::accounts::CreateNetwork {
            authority: admin.pubkey(),
            network: net,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, ix, &relayer, &[&admin]).unwrap();
    let op_pda = pda_operator(&net, &op.pubkey());
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::AuthorizeOperator { name: "Op".into() }.data(),
        avala::accounts::AuthorizeOperator {
            authority: admin.pubkey(),
            network: net,
            wallet: op.pubkey(),
            operator: op_pda,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, ix, &relayer, &[&admin]).unwrap();
    let record = pda_record(&op_pda, 0);
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::IssueRecord { content_hash: HASH, worker: guide.pubkey() }.data(),
        avala::accounts::IssueRecord {
            operator_wallet: op.pubkey(),
            network: net,
            operator: op_pda,
            record,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut svm, ix, &relayer, &[&op]).unwrap();
    W { svm, relayer, admin, net, op, guide, tourist, record }
}

fn accept(w: &mut W) {
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::AcceptRecord {}.data(),
        avala::accounts::AcceptRecord { worker: w.guide.pubkey(), record: w.record }
            .to_account_metas(None),
    );
    send(&mut w.svm, ix, &w.relayer, &[&w.guide]).unwrap();
}

fn revoke(w: &mut W) {
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::RevokeRecord {}.data(),
        avala::accounts::RevokeRecord { operator_wallet: w.op.pubkey(), record: w.record }
            .to_account_metas(None),
    );
    send(&mut w.svm, ix, &w.relayer, &[&w.op]).unwrap();
}

// Constancia aceptada + reserva abierta con `amount` y plazo de 10 minutos.
fn open(w: &mut W, nonce: u64, amount: u64) -> Pubkey {
    let ix = ix_open(&w.tourist.pubkey(), &w.record, nonce, amount, NOW + 600);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    pda_booking(&w.record, &w.tourist.pubkey(), nonce)
}

fn bal(w: &W, k: &Pubkey) -> u64 {
    w.svm.get_balance(k).unwrap_or(0)
}

#[test]
fn feliz_abrir_y_confirmar() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let (g0, t0) = (bal(&w, &g), bal(&w, &t));
    let amount = 1_000_000_000;
    let b = open(&mut w, 1, amount);
    let rent = w.svm.minimum_balance_for_rent_exemption(8 + Booking::INIT_SPACE);
    assert_eq!(bal(&w, &b), rent + amount);
    assert_eq!(bal(&w, &t), t0 - amount - rent);
    let bk: Booking = read(&w.svm, &b);
    assert_eq!(bk.status, BookingStatus::Open);
    assert_eq!(bk.guide, g);

    let ix = ix_confirm(&t, &w.record, &b, &g);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    assert_eq!(bal(&w, &g), g0 + amount);
    assert_eq!(bal(&w, &b), rent); // la renta permanece: la cuenta no se cierra
    let bk: Booking = read(&w.svm, &b);
    assert_eq!(bk.status, BookingStatus::Completed);
    assert!(bk.closed_at.is_some());
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.tourist_confirmations, 1);

    // Confirmar dos veces, cancelar o cerrar después: rechazado, sin mover plata.
    let ix = ix_confirm(&t, &w.record, &b, &g);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_NOT_OPEN);
    let ix = ix_cancel(&g, &b, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_NOT_OPEN);
    set_time(&mut w.svm, NOW + 10_000);
    let ix = ix_settle(&g, &b, &g, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_NOT_OPEN);
    assert_eq!(bal(&w, &g), g0 + amount);
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.tourist_confirmations, 1);
}

#[test]
fn cancelar_devuelve_al_turista() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let amount = 777_777_777;
    let b = open(&mut w, 1, amount);
    let (g0, t0) = (bal(&w, &g), bal(&w, &t));
    let ix = ix_cancel(&g, &b, &t);
    send(&mut w.svm, ix, &w.relayer, &[&w.guide]).unwrap();
    assert_eq!(bal(&w, &t), t0 + amount);
    assert_eq!(bal(&w, &g), g0);
    let bk: Booking = read(&w.svm, &b);
    assert_eq!(bk.status, BookingStatus::Cancelled);
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.tourist_confirmations, 0);
}

#[test]
fn vencimiento_reparte_mitades_exactas() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b_even = open(&mut w, 1, 1_000_000_000); // par
    let b_odd = open(&mut w, 2, 1_000_000_001); // impar

    // Antes del plazo: falla, incluso para la guía y el turista.
    let ix = ix_settle(&g, &b_even, &g, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_NOT_EXPIRED);
    set_time(&mut w.svm, NOW + 599);
    let ix = ix_settle(&t, &b_even, &g, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_NOT_EXPIRED);

    // En el plazo exacto ya vale (>=). Lo llama la guía en la reserva par.
    set_time(&mut w.svm, NOW + 600);
    let (g0, t0) = (bal(&w, &g), bal(&w, &t));
    let ix = ix_settle(&g, &b_even, &g, &t);
    send(&mut w.svm, ix, &w.relayer, &[&w.guide]).unwrap();
    assert_eq!(bal(&w, &g), g0 + 500_000_000);
    assert_eq!(bal(&w, &t), t0 + 500_000_000);
    let bk: Booking = read(&w.svm, &b_even);
    assert_eq!(bk.status, BookingStatus::Split);

    // Lo llama el turista en la impar: el lamport sobrante es del turista.
    let (g1, t1) = (bal(&w, &g), bal(&w, &t));
    let ix = ix_settle(&t, &b_odd, &g, &t);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    assert_eq!(bal(&w, &g), g1 + 500_000_000);
    assert_eq!(bal(&w, &t), t1 + 500_000_001);

    // Cerrar de nuevo: rechazado. El contador no se movió.
    let ix = ix_settle(&g, &b_odd, &g, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_NOT_OPEN);
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.tourist_confirmations, 0);
}

#[test]
fn confirmar_despues_del_plazo_sigue_valiendo_si_esta_abierta() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b = open(&mut w, 1, 50_000_000);
    set_time(&mut w.svm, NOW + 100_000);
    let g0 = bal(&w, &g);
    let ix = ix_confirm(&t, &w.record, &b, &g);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    assert_eq!(bal(&w, &g), g0 + 50_000_000);
}

#[test]
fn terceros_y_roles_cruzados_rechazados() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let third = funded(&mut w.svm);
    let b = open(&mut w, 1, 20_000_000);
    let rent = w.svm.minimum_balance_for_rent_exemption(8 + Booking::INIT_SPACE);

    // Tercero: confirmar, cancelar, cerrar.
    let ix = ix_confirm(&third.pubkey(), &w.record, &b, &g);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&third]), ERR_ONLY_TOURIST);
    let ix = ix_cancel(&third.pubkey(), &b, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&third]), ERR_ONLY_GUIDE);
    set_time(&mut w.svm, NOW + 700);
    let ix = ix_settle(&third.pubkey(), &b, &g, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&third]), ERR_ONLY_PARTIES);
    // La guía no puede confirmar; el turista no puede cancelar.
    let ix = ix_confirm(&g, &w.record, &b, &g);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_ONLY_TOURIST);
    let ix = ix_cancel(&t, &b, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_ONLY_GUIDE);
    // Todo sigue retenido.
    assert_eq!(bal(&w, &b), rent + 20_000_000);
    let bk: Booking = read(&w.svm, &b);
    assert_eq!(bk.status, BookingStatus::Open);
}

#[test]
fn destinatario_falso_rechazado() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b = open(&mut w, 1, 20_000_000);
    let thief = Keypair::new().pubkey();
    // Pagar a otra billetera que no es la guía: rechazado (error de dirección propio).
    let ix = ix_confirm(&t, &w.record, &b, &thief);
    let err = send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).expect_err("debía fallar");
    assert!(err.meta.logs.join("\n").contains("custom program error: 0x1783"));
    let ix = ix_cancel(&g, &b, &thief);
    let err = send(&mut w.svm, ix, &w.relayer, &[&w.guide]).expect_err("debía fallar");
    assert!(err.meta.logs.join("\n").contains("custom program error: 0x1784"));
}

#[test]
fn abrir_exige_constancia_aceptada_y_datos_validos() {
    let mut w = world();
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    // Constancia Pending
    let ix = ix_open(&t, &w.record, 1, 10_000_000, NOW + 600);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_RECORD_NOT_ACCEPTED);

    accept(&mut w);
    // Plazo en el pasado y justo ahora (debe ser estrictamente futuro)
    let ix = ix_open(&t, &w.record, 1, 10_000_000, NOW - 1);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_DEADLINE_PAST);
    let ix = ix_open(&t, &w.record, 1, 10_000_000, NOW);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_DEADLINE_PAST);
    // Plazo demasiado lejano
    let ix = ix_open(&t, &w.record, 1, 10_000_000, NOW + 365 * 24 * 3600 + 1);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_DEADLINE_FAR);
    // Monto 0 y monto sobre el máximo
    let ix = ix_open(&t, &w.record, 1, 0, NOW + 600);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_AMOUNT);
    let ix = ix_open(&t, &w.record, 1, avala::MAX_BOOKING_LAMPORTS + 1, NOW + 600);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_AMOUNT);
    // Turista == guía
    let ix = ix_open(&g, &w.record, 1, 10_000_000, NOW + 600);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_TOURIST_IS_GUIDE);
    // Un plazo de dos minutos sí vale (sin mínimo largo)
    let ix = ix_open(&t, &w.record, 1, 10_000_000, NOW + 120);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();

    // Constancia Revocada: no se puede abrir una reserva nueva
    revoke(&mut w);
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.status, RecordStatus::Revoked);
    let ix = ix_open(&t, &w.record, 2, 10_000_000, NOW + 600);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_RECORD_NOT_ACCEPTED);
}

#[test]
fn constancia_revocada_despues_no_atrapa_la_plata() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b1 = open(&mut w, 1, 20_000_000);
    let b2 = open(&mut w, 2, 30_000_000);
    let b3 = open(&mut w, 3, 41_000_001);
    revoke(&mut w);

    // Confirmar sigue funcionando
    let g0 = bal(&w, &g);
    let ix = ix_confirm(&t, &w.record, &b1, &g);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    assert_eq!(bal(&w, &g), g0 + 20_000_000);
    // Cancelar sigue funcionando
    let t0 = bal(&w, &t);
    let ix = ix_cancel(&g, &b2, &t);
    send(&mut w.svm, ix, &w.relayer, &[&w.guide]).unwrap();
    assert_eq!(bal(&w, &t), t0 + 30_000_000);
    // Cerrar vencida sigue funcionando
    set_time(&mut w.svm, NOW + 601);
    let (g1, t1) = (bal(&w, &g), bal(&w, &t));
    let ix = ix_settle(&g, &b3, &g, &t);
    send(&mut w.svm, ix, &w.relayer, &[&w.guide]).unwrap();
    assert_eq!(bal(&w, &g), g1 + 20_500_000);
    assert_eq!(bal(&w, &t), t1 + 20_500_001);
}

// ---- Pruebas de la ronda de correcciones ----

fn ix_set_active(w: &W, active: bool) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::SetOperatorActive { active }.data(),
        avala::accounts::SetOperatorActive {
            authority: w.admin.pubkey(),
            network: w.net,
            operator: pda_operator(&w.net, &w.op.pubkey()),
        }
        .to_account_metas(None),
    )
}

// Segunda constancia (índice 1) de la misma operadora y la misma guía.
fn issue_second(w: &mut W) -> Pubkey {
    let op_pda = pda_operator(&w.net, &w.op.pubkey());
    let record = pda_record(&op_pda, 1);
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::IssueRecord { content_hash: [6u8; 32], worker: w.guide.pubkey() }.data(),
        avala::accounts::IssueRecord {
            operator_wallet: w.op.pubkey(),
            network: w.net,
            operator: op_pda,
            record,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut w.svm, ix, &w.relayer, &[&w.op]).unwrap();
    record
}

#[test]
fn booking_de_otra_constancia_rechazado_en_confirm() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b = open(&mut w, 1, 20_000_000);
    let other_record = issue_second(&mut w);
    // Se pasa la reserva de la constancia 0 junto con la constancia 1. Las semillas de la
    // reserva incluyen la constancia, así que Anchor lo corta antes del has_one.
    let ix = ix_confirm(&t, &other_record, &b, &g);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_CONSTRAINT_SEEDS);
    let bk: Booking = read(&w.svm, &b);
    assert_eq!(bk.status, BookingStatus::Open);
}

#[test]
fn settle_con_cuentas_falsas_rechazado() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b = open(&mut w, 1, 20_000_000);
    set_time(&mut w.svm, NOW + 601);
    let thief = Keypair::new().pubkey();
    let ix = ix_settle(&g, &b, &thief, &t);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.guide]), ERR_WRONG_GUIDE);
    let ix = ix_settle(&t, &b, &g, &thief);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_WRONG_TOURIST);
    let bk: Booking = read(&w.svm, &b);
    assert_eq!(bk.status, BookingStatus::Open);
}

#[test]
fn garantia_en_el_minimo_exacto_y_un_lamport_menos() {
    let mut w = world();
    accept(&mut w);
    let t = w.tourist.pubkey();
    let ix = ix_open(&t, &w.record, 1, avala::MIN_BOOKING_LAMPORTS - 1, NOW + 600);
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.tourist]), ERR_BELOW_MIN);
    let ix = ix_open(&t, &w.record, 1, avala::MIN_BOOKING_LAMPORTS, NOW + 600);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    let bk: Booking = read(&w.svm, &pda_booking(&w.record, &t, 1));
    assert_eq!(bk.amount, avala::MIN_BOOKING_LAMPORTS);
}

#[test]
fn minimo_se_reparte_en_mitades_a_una_guia_sin_fondos() {
    // La guía parte con 0 lamports: el pago mínimo debe alcanzar para crear su cuenta.
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b = open(&mut w, 1, avala::MIN_BOOKING_LAMPORTS);
    // Se vacía la guía (queda con 0) y se cierra tras el plazo, llamando el turista.
    let sink = Keypair::new().pubkey();
    let left = w.svm.get_balance(&g).unwrap();
    let fee_free = left; // transferencia directa vía instrucción de sistema, pagada por la guía
    let msg_ix = anchor_lang::solana_program::system_instruction::transfer(&g, &sink, fee_free - 5_000);
    send(&mut w.svm, msg_ix, &w.guide, &[]).unwrap();
    assert_eq!(bal(&w, &g), 0);
    set_time(&mut w.svm, NOW + 601);
    let ix = ix_settle(&t, &b, &g, &t);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    assert_eq!(bal(&w, &g), avala::MIN_BOOKING_LAMPORTS / 2);
}

#[test]
fn operadora_desactivada_aun_puede_revocar() {
    let mut w = world();
    accept(&mut w);
    let ix = ix_set_active(&w, false);
    send(&mut w.svm, ix, &w.relayer, &[&w.admin]).unwrap();
    revoke(&mut w);
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.status, RecordStatus::Revoked);
}

#[test]
fn emitir_con_operadora_de_otra_red_falla() {
    let mut w = world();
    let admin2 = funded(&mut w.svm);
    let net2 = pda_network(&admin2.pubkey());
    let ix = Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::CreateNetwork { name: "Otra".into() }.data(),
        avala::accounts::CreateNetwork {
            authority: admin2.pubkey(),
            network: net2,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    );
    send(&mut w.svm, ix, &w.relayer, &[&admin2]).unwrap();
    let op_pda = pda_operator(&w.net, &w.op.pubkey()); // operadora de la red 1
    let op_pda_2 = pda_operator(&net2, &w.op.pubkey()); // no existe en la red 2
    let issue = |network: Pubkey, operator: Pubkey, record: Pubkey| {
        Instruction::new_with_bytes(
            avala::id(),
            &avala::instruction::IssueRecord { content_hash: [8u8; 32], worker: Keypair::new().pubkey() }.data(),
            avala::accounts::IssueRecord {
                operator_wallet: w.op.pubkey(),
                network,
                operator,
                record,
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    };
    // Red 2 con la operadora de la red 1: las semillas no calzan.
    let ix = issue(net2, op_pda, pda_record(&op_pda, 1));
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.op]), ERR_CONSTRAINT_SEEDS);
    // Red 2 con la cuenta que correspondería en esa red: nunca fue autorizada.
    let ix = issue(net2, op_pda_2, pda_record(&op_pda_2, 0));
    assert_custom_error(send(&mut w.svm, ix, &w.relayer, &[&w.op]), ERR_ACCOUNT_NOT_INITIALIZED);
}

#[test]
fn nombres_con_tildes_en_el_limite_de_bytes() {
    let mut w = world();
    let mk = |authority: Pubkey, name: String| {
        Instruction::new_with_bytes(
            avala::id(),
            &avala::instruction::CreateNetwork { name }.data(),
            avala::accounts::CreateNetwork {
                authority,
                network: pda_network(&authority),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    };
    // Red: 16 «ñ» son 32 bytes (límite); una «ñ» más son 34 bytes; 16 «ñ» + «a» son 33.
    let a = funded(&mut w.svm);
    send(&mut w.svm, mk(a.pubkey(), "ñ".repeat(16)), &w.relayer, &[&a]).unwrap();
    let b = funded(&mut w.svm);
    assert_custom_error(send(&mut w.svm, mk(b.pubkey(), "ñ".repeat(17)), &w.relayer, &[&b]), ERR_INVALID_NAME);
    assert_custom_error(send(&mut w.svm, mk(b.pubkey(), format!("{}a", "ñ".repeat(16))), &w.relayer, &[&b]), ERR_INVALID_NAME);

    // Operadora: 24 «ñ» son 48 bytes (límite); 24 «ñ» + «a» son 49.
    let auth = |wallet: Pubkey, name: String| {
        Instruction::new_with_bytes(
            avala::id(),
            &avala::instruction::AuthorizeOperator { name }.data(),
            avala::accounts::AuthorizeOperator {
                authority: w.admin.pubkey(),
                network: w.net,
                wallet,
                operator: pda_operator(&w.net, &wallet),
                system_program: system_program::ID,
            }
            .to_account_metas(None),
        )
    };
    let w1 = Keypair::new().pubkey();
    let w2 = Keypair::new().pubkey();
    let ok = auth(w1, "ñ".repeat(24));
    let bad = auth(w2, format!("{}a", "ñ".repeat(24)));
    send(&mut w.svm, ok, &w.relayer, &[&w.admin]).unwrap();
    assert_custom_error(send(&mut w.svm, bad, &w.relayer, &[&w.admin]), ERR_INVALID_NAME);
}

#[test]
fn contador_suma_con_constancia_aceptada_y_no_con_revocada() {
    let mut w = world();
    accept(&mut w);
    let (g, t) = (w.guide.pubkey(), w.tourist.pubkey());
    let b1 = open(&mut w, 1, 20_000_000);
    let b2 = open(&mut w, 2, 30_000_000);
    // Aceptada: suma.
    let ix = ix_confirm(&t, &w.record, &b1, &g);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.tourist_confirmations, 1);
    // Revocada: se paga igual, pero el contador no se mueve.
    revoke(&mut w);
    let g0 = bal(&w, &g);
    let ix = ix_confirm(&t, &w.record, &b2, &g);
    send(&mut w.svm, ix, &w.relayer, &[&w.tourist]).unwrap();
    assert_eq!(bal(&w, &g), g0 + 30_000_000);
    let r: Record = read(&w.svm, &w.record);
    assert_eq!(r.tourist_confirmations, 1);
    let bk: Booking = read(&w.svm, &b2);
    assert_eq!(bk.status, BookingStatus::Completed);
}
