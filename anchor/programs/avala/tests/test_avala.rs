// Pruebas del programa Avala con LiteSVM (todo en memoria, sin red).
use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    avala::state::{Network, Operator, Record, RecordStatus},
    litesvm::{types::TransactionResult, LiteSVM},
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

// Códigos de error de Anchor: los propios arrancan en 6000, en el orden del enum.
const ERR_NOT_AUTHORITY: u32 = 6000;
const ERR_OPERATOR_NOT_ACTIVE: u32 = 6001;
const ERR_NOT_ISSUER: u32 = 6002;
const ERR_NOT_WORKER: u32 = 6003;
const ERR_ALREADY_ACCEPTED: u32 = 6004;
const ERR_REVOKED: u32 = 6005;
const ERR_INVALID_NAME: u32 = 6006;
const ERR_ACCOUNT_NOT_INITIALIZED: u32 = 3012; // error estándar de Anchor

struct Ctx {
    svm: LiteSVM,
    admin: Keypair,
    network: Pubkey,
}

fn new_svm() -> LiteSVM {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(
        env!("CARGO_TARGET_TMPDIR"),
        "/../deploy/avala.so"
    ));
    svm.add_program(avala::id(), bytes).unwrap();
    svm
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let kp = Keypair::new();
    svm.airdrop(&kp.pubkey(), 10_000_000_000).unwrap();
    kp
}

fn send(svm: &mut LiteSVM, ix: Instruction, payer: &Keypair) -> TransactionResult {
    svm.expire_blockhash(); // evita rechazar dos transacciones idénticas seguidas
    let msg = Message::new_with_blockhash(&[ix], Some(&payer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[payer]).unwrap();
    svm.send_transaction(tx)
}

fn assert_custom_error(res: TransactionResult, code: u32) {
    let err = res.expect_err("la transacción debía fallar");
    let logs = err.meta.logs.join("\n");
    let needle = format!("custom program error: {:#x}", code);
    assert!(logs.contains(&needle), "esperaba el error {code}; logs:\n{logs}");
}

fn network_pda(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[avala::NETWORK_SEED, authority.as_ref()], &avala::id()).0
}
fn operator_pda(network: &Pubkey, wallet: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(
        &[avala::OPERATOR_SEED, network.as_ref(), wallet.as_ref()],
        &avala::id(),
    )
    .0
}
fn record_pda(operator: &Pubkey, index: u64) -> Pubkey {
    Pubkey::find_program_address(
        &[avala::RECORD_SEED, operator.as_ref(), &index.to_le_bytes()],
        &avala::id(),
    )
    .0
}

fn ix_create_network(authority: &Pubkey, name: &str) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::CreateNetwork { name: name.to_string() }.data(),
        avala::accounts::CreateNetwork {
            authority: *authority,
            network: network_pda(authority),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

// `signer` firma como administradora; `network` es la red sobre la que se actúa.
fn ix_authorize(signer: &Pubkey, network: &Pubkey, wallet: &Pubkey, name: &str) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::AuthorizeOperator { name: name.to_string() }.data(),
        avala::accounts::AuthorizeOperator {
            authority: *signer,
            network: *network,
            wallet: *wallet,
            operator: operator_pda(network, wallet),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn ix_set_active(signer: &Pubkey, network: &Pubkey, wallet: &Pubkey, active: bool) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::SetOperatorActive { active }.data(),
        avala::accounts::SetOperatorActive {
            authority: *signer,
            network: *network,
            operator: operator_pda(network, wallet),
        }
        .to_account_metas(None),
    )
}

// `index` debe ser el record_count actual de la operadora.
fn ix_issue(wallet: &Pubkey, network: &Pubkey, index: u64, hash: [u8; 32], worker: &Pubkey) -> Instruction {
    let operator = operator_pda(network, wallet);
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::IssueRecord { content_hash: hash, worker: *worker }.data(),
        avala::accounts::IssueRecord {
            operator_wallet: *wallet,
            network: *network,
            operator,
            record: record_pda(&operator, index),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

fn ix_accept(worker: &Pubkey, record: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::AcceptRecord {}.data(),
        avala::accounts::AcceptRecord { worker: *worker, record: *record }.to_account_metas(None),
    )
}

fn ix_revoke(wallet: &Pubkey, record: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        avala::id(),
        &avala::instruction::RevokeRecord {}.data(),
        avala::accounts::RevokeRecord { operator_wallet: *wallet, record: *record }
            .to_account_metas(None),
    )
}

fn read<T: AccountDeserialize>(svm: &LiteSVM, key: &Pubkey) -> T {
    let acc = svm.get_account(key).expect("la cuenta debe existir");
    let mut data: &[u8] = &acc.data;
    T::try_deserialize(&mut data).unwrap()
}

// Red creada por `admin`, lista para usar.
fn setup() -> Ctx {
    let mut svm = new_svm();
    let admin = funded(&mut svm);
    send(&mut svm, ix_create_network(&admin.pubkey(), "RedTur Demo"), &admin).unwrap();
    let network = network_pda(&admin.pubkey());
    Ctx { svm, admin, network }
}

// Red con una operadora autorizada.
fn setup_with_operator() -> (Ctx, Keypair) {
    let mut c = setup();
    let op = funded(&mut c.svm);
    let ix = ix_authorize(&c.admin.pubkey(), &c.network, &op.pubkey(), "Turismo Sur");
    send(&mut c.svm, ix, &c.admin).unwrap();
    (c, op)
}

const HASH: [u8; 32] = [7u8; 32];

#[test]
fn camino_completo() {
    let mut c = setup();
    let net: Network = read(&c.svm, &c.network);
    assert_eq!(net.authority, c.admin.pubkey());
    assert_eq!(net.name, "RedTur Demo");
    assert_eq!(net.operator_count, 0);

    let op = funded(&mut c.svm);
    let worker = funded(&mut c.svm);
    let ix = ix_authorize(&c.admin.pubkey(), &c.network, &op.pubkey(), "Turismo Sur");
    send(&mut c.svm, ix, &c.admin).unwrap();
    let net: Network = read(&c.svm, &c.network);
    assert_eq!(net.operator_count, 1);
    let op_pda = operator_pda(&c.network, &op.pubkey());
    let operator: Operator = read(&c.svm, &op_pda);
    assert!(operator.active);
    assert_eq!(operator.record_count, 0);
    assert_eq!(operator.wallet, op.pubkey());

    // Emitir
    let ix = ix_issue(&op.pubkey(), &c.network, 0, HASH, &worker.pubkey());
    send(&mut c.svm, ix, &op).unwrap();
    let rec_pda = record_pda(&op_pda, 0);
    let rec: Record = read(&c.svm, &rec_pda);
    assert_eq!(rec.status, RecordStatus::Pending);
    assert_eq!(rec.worker, worker.pubkey());
    assert_eq!(rec.operator_wallet, op.pubkey());
    assert_eq!(rec.content_hash, HASH);
    assert_eq!(rec.index, 0);
    assert_eq!(rec.tourist_confirmations, 0);
    assert_eq!(rec.accepted_at, None);
    let operator: Operator = read(&c.svm, &op_pda);
    assert_eq!(operator.record_count, 1);

    // Una segunda constancia usa el índice siguiente
    let ix = ix_issue(&op.pubkey(), &c.network, 1, [9u8; 32], &worker.pubkey());
    send(&mut c.svm, ix, &op).unwrap();
    let rec2: Record = read(&c.svm, &record_pda(&op_pda, 1));
    assert_eq!(rec2.index, 1);

    // Aceptar
    send(&mut c.svm, ix_accept(&worker.pubkey(), &rec_pda), &worker).unwrap();
    let rec: Record = read(&c.svm, &rec_pda);
    assert_eq!(rec.status, RecordStatus::Accepted);
    assert!(rec.accepted_at.is_some());

    // Revocar desde Aceptada: la cuenta sigue existiendo, marcada
    send(&mut c.svm, ix_revoke(&op.pubkey(), &rec_pda), &op).unwrap();
    let rec: Record = read(&c.svm, &rec_pda);
    assert_eq!(rec.status, RecordStatus::Revoked);
    assert!(rec.revoked_at.is_some());
    // Y no se puede revocar dos veces
    assert_custom_error(send(&mut c.svm, ix_revoke(&op.pubkey(), &rec_pda), &op), ERR_REVOKED);
}

#[test]
fn rechaza_autorizar_a_quien_no_administra() {
    let mut c = setup();
    let intruder = funded(&mut c.svm);
    let wallet = Keypair::new();
    // La intrusa firma como si fuera la administradora de la red ajena.
    let ix = ix_authorize(&intruder.pubkey(), &c.network, &wallet.pubkey(), "Falsa");
    assert_custom_error(send(&mut c.svm, ix, &intruder), ERR_NOT_AUTHORITY);
    // Tampoco puede desactivar a una operadora ajena.
    let (mut c2, op) = setup_with_operator();
    let intruder2 = funded(&mut c2.svm);
    let ix = ix_set_active(&intruder2.pubkey(), &c2.network, &op.pubkey(), false);
    assert_custom_error(send(&mut c2.svm, ix, &intruder2), ERR_NOT_AUTHORITY);
}

#[test]
fn rechaza_emitir_a_wallet_no_autorizada() {
    let mut c = setup();
    let stranger = funded(&mut c.svm);
    let worker = Keypair::new();
    let ix = ix_issue(&stranger.pubkey(), &c.network, 0, HASH, &worker.pubkey());
    // No existe la cuenta Operator de esa billetera.
    assert_custom_error(send(&mut c.svm, ix, &stranger), ERR_ACCOUNT_NOT_INITIALIZED);
}

#[test]
fn rechaza_emitir_a_operadora_desactivada_y_permite_reactivar() {
    let (mut c, op) = setup_with_operator();
    let worker = Keypair::new();
    let ix = ix_set_active(&c.admin.pubkey(), &c.network, &op.pubkey(), false);
    send(&mut c.svm, ix, &c.admin).unwrap();
    let ix = ix_issue(&op.pubkey(), &c.network, 0, HASH, &worker.pubkey());
    assert_custom_error(send(&mut c.svm, ix, &op), ERR_OPERATOR_NOT_ACTIVE);

    // Reactivada, vuelve a poder firmar
    let ix = ix_set_active(&c.admin.pubkey(), &c.network, &op.pubkey(), true);
    send(&mut c.svm, ix, &c.admin).unwrap();
    let ix = ix_issue(&op.pubkey(), &c.network, 0, HASH, &worker.pubkey());
    send(&mut c.svm, ix, &op).unwrap();
}

#[test]
fn rechaza_aceptar_constancia_ajena() {
    let (mut c, op) = setup_with_operator();
    let worker = funded(&mut c.svm);
    let other = funded(&mut c.svm);
    let ix = ix_issue(&op.pubkey(), &c.network, 0, HASH, &worker.pubkey());
    send(&mut c.svm, ix, &op).unwrap();
    let rec = record_pda(&operator_pda(&c.network, &op.pubkey()), 0);
    assert_custom_error(send(&mut c.svm, ix_accept(&other.pubkey(), &rec), &other), ERR_NOT_WORKER);
    let r: Record = read(&c.svm, &rec);
    assert_eq!(r.status, RecordStatus::Pending);
}

#[test]
fn rechaza_aceptar_dos_veces_o_una_revocada() {
    let (mut c, op) = setup_with_operator();
    let worker = funded(&mut c.svm);
    let op_pda = operator_pda(&c.network, &op.pubkey());
    for i in 0..2u64 {
        let ix = ix_issue(&op.pubkey(), &c.network, i, [i as u8 + 1; 32], &worker.pubkey());
        send(&mut c.svm, ix, &op).unwrap();
    }
    // Dos veces
    let rec0 = record_pda(&op_pda, 0);
    send(&mut c.svm, ix_accept(&worker.pubkey(), &rec0), &worker).unwrap();
    assert_custom_error(
        send(&mut c.svm, ix_accept(&worker.pubkey(), &rec0), &worker),
        ERR_ALREADY_ACCEPTED,
    );
    // Revocada desde Pendiente
    let rec1 = record_pda(&op_pda, 1);
    send(&mut c.svm, ix_revoke(&op.pubkey(), &rec1), &op).unwrap();
    assert_custom_error(send(&mut c.svm, ix_accept(&worker.pubkey(), &rec1), &worker), ERR_REVOKED);
}

#[test]
fn rechaza_revocar_a_quien_no_emitio() {
    let (mut c, op) = setup_with_operator();
    let worker = funded(&mut c.svm);
    let other = funded(&mut c.svm);
    let ix = ix_issue(&op.pubkey(), &c.network, 0, HASH, &worker.pubkey());
    send(&mut c.svm, ix, &op).unwrap();
    let rec = record_pda(&operator_pda(&c.network, &op.pubkey()), 0);
    assert_custom_error(send(&mut c.svm, ix_revoke(&other.pubkey(), &rec), &other), ERR_NOT_ISSUER);
}

#[test]
fn rechaza_nombres_invalidos() {
    let mut svm = new_svm();
    let admin = funded(&mut svm);
    let long = "x".repeat(33);
    assert_custom_error(send(&mut svm, ix_create_network(&admin.pubkey(), ""), &admin), ERR_INVALID_NAME);
    assert_custom_error(send(&mut svm, ix_create_network(&admin.pubkey(), &long), &admin), ERR_INVALID_NAME);
}
