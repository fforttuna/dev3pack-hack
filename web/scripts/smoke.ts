/* Prueba de humo REAL contra un validador LOCAL (nunca devnet).
   Usa la capa de cliente de src/lib/avala con llaves generadas en memoria. */
import { Keypair, LAMPORTS_PER_SOL, PublicKey, type Transaction, type VersionedTransaction } from "@solana/web3.js";
import {
  acceptRecordIx, authorizeOperatorIx, cancelBookingIx, confirmTourIx, decodeProposal, encodeProposal, fetchBookingsByGuide,
  fetchBookingsByRecord, fetchBookingsByTourist, fetchBookingsByTouristAndRecord, fetchRecord, listNetworkGuides, lamportsToSol, openBookingIx,
  randomNonce, settleExpiredBookingIx, solToLamports, splitAmounts, validateProposalForm, BOOKING_STATUS_LABEL, createNetworkIx, decodeTextFromLink, encodeTextForLink,
  fetchNetworkByAuthority, fetchOperatorOf, fetchOperatorsOfNetwork, fetchRecordsByWorker, fetchRecordsByOperator,
  getConnection, getProgram, hashRecordText, issueRecordIx, networkPda, revokeRecordIx, sendInstructions,
  setOperatorActiveIx, translateError, verifyRecord, type RecordText, type SignerWallet,
} from "../src/lib/avala";
import { FUND_AMOUNT, fundAddress, loadFunder, parseAddress } from "../src/lib/server/funder";

const RPC = process.env.SMOKE_RPC_URL || "http://127.0.0.1:8899";
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(RPC)) {
  console.error("Por seguridad, esta prueba solo corre contra un validador local. RPC:", RPC);
  process.exit(2);
}

function walletOf(kp: Keypair): SignerWallet {
  return {
    publicKey: kp.publicKey,
    signTransaction: async <T extends Transaction | VersionedTransaction>(tx: T) => { (tx as Transaction).partialSign(kp); return tx; },
    signAllTransactions: async <T extends Transaction | VersionedTransaction>(txs: T[]) => { txs.forEach((t) => (t as Transaction).partialSign(kp)); return txs; },
  };
}

const results: { name: string; ok: boolean; detail?: string }[] = [];
async function step(name: string, fn: () => Promise<string | void>) {
  try {
    const d = await fn();
    results.push({ name, ok: true, detail: d || undefined });
    console.log(`  OK  ${name}${d ? " -> " + d : ""}`);
  } catch (e) {
    const d = e instanceof Error ? e.message : String(e);
    results.push({ name, ok: false, detail: d });
    console.log(`  FALLA ${name} -> ${d}`);
  }
}
function assert(c: boolean, msg: string) { if (!c) throw new Error(msg); }

/** Espera que la acción falle con el mensaje traducido esperado. */
async function expectReject(fn: () => Promise<unknown>, code: number, fragment: string): Promise<string> {
  try { await fn(); } catch (e) {
    const t = translateError(e);
    assert(t.code === code, `se esperaba el código ${code} y llegó ${t.code} (${t.message})`);
    assert(t.message.includes(fragment), `mensaje inesperado: ${t.message}`);
    return `código ${code}: «${t.message}»`;
  }
  throw new Error("la acción debía ser rechazada y no lo fue");
}

async function main() {
  const connection = getConnection(RPC);
  const program = getProgram(connection);
  const admin = Keypair.generate(), operador = Keypair.generate(), ana = Keypair.generate(), intrusa = Keypair.generate(), turista = Keypair.generate();
  const [wAdmin, wOp, wAna, wIntrusa, wTur] = [admin, operador, ana, intrusa, turista].map(walletOf);
  const sendAs = (w: SignerWallet, ixs: Parameters<typeof sendInstructions>[2]) => sendInstructions(connection, w, ixs);
  const prog = (w: SignerWallet) => getProgram(connection, w);

  console.log(`Validador local: ${RPC}\nPrograma: ${program.programId.toBase58()}\n`);
  await step("Financiar llaves temporales (airdrop del validador LOCAL)", async () => {
    for (const k of [admin, operador, ana, intrusa, turista]) {
      const sig = await connection.requestAirdrop(k.publicKey, 5 * LAMPORTS_PER_SOL);
      const bh = await connection.getLatestBlockhash();
      await connection.confirmTransaction({ signature: sig, ...bh }, "confirmed");
    }
  });

  const texto: RecordText = {
    trabajadora: "Ana Rojas", rol: "Guía de trekking", desde: "2024-01-15", hasta: "2025-03-31",
    descripcion: "Guió grupos de trekking de 2 a 5 días con seguridad y buen trato. Ñandú café.", operadora: "Turismo Sur", red: "RedTur (demo)",
  };
  let recordAddr = "";

  console.log("Camino principal");
  await step("Crear red «RedTur (demo)»", async () => {
    const sig = await sendAs(wAdmin, [await createNetworkIx(prog(wAdmin), admin.publicKey, "RedTur (demo)")]);
    const net = await fetchNetworkByAuthority(program, admin.publicKey);
    assert(net?.name === "RedTur (demo)" && net.operatorCount === 0, "la red no quedó como se esperaba");
    return sig.slice(0, 12) + "…";
  });
  const network = networkPda(program.programId, admin.publicKey);
  await step("Autorizar a la operadora «Turismo Sur»", async () => {
    await sendAs(wAdmin, [await authorizeOperatorIx(prog(wAdmin), admin.publicKey, operador.publicKey, "Turismo Sur")]);
    const list = await fetchOperatorsOfNetwork(program, network);
    assert(list.length === 1 && list[0].name === "Turismo Sur" && list[0].active, "la lista de operadoras no coincide");
    const net = await fetchNetworkByAuthority(program, admin.publicKey);
    assert(net?.operatorCount === 1, "el contador de operadoras no subió");
  });
  await step("Emitir constancia (con la huella del texto)", async () => {
    const op = await fetchOperatorOf(program, network, operador.publicKey);
    assert(!!op, "no existe la operadora");
    const hash = await hashRecordText(texto);
    const { ix, record } = await issueRecordIx(prog(wOp), operador.publicKey, network, op!.recordCount, hash, ana.publicKey);
    await sendAs(wOp, [ix]);
    recordAddr = record.toBase58();
    const mine = await fetchRecordsByOperator(program, op!.address);
    assert(mine.length === 1 && mine[0].status === "pending", "la constancia no quedó pendiente");
    return recordAddr.slice(0, 8) + "…";
  });
  await step("La trabajadora ve su constancia pendiente", async () => {
    const rs = await fetchRecordsByWorker(program, ana.publicKey);
    assert(rs.length === 1 && rs[0].status === "pending" && rs[0].address.toBase58() === recordAddr, "no aparece");
  });
  await step("Aceptar la constancia", async () => {
    await sendAs(wAna, [await acceptRecordIx(prog(wAna), ana.publicKey, (await fetchRecordsByWorker(program, ana.publicKey))[0].address)]);
    const r = (await fetchRecordsByWorker(program, ana.publicKey))[0];
    assert(r.status === "accepted" && r.acceptedAt !== null, "no quedó aceptada");
  });
  await step("Verificar (sin billetera) con el texto correcto: coincide", async () => {
    const link = encodeTextForLink(texto);
    const decoded = decodeTextFromLink(link);
    assert(decoded !== null, "el texto del enlace no se pudo leer");
    const v = await verifyRecord(program, recordAddr, decoded);
    assert(v.state === "found" && v.textCheck === "matches", `resultado: ${v.textCheck}`);
    assert(v.record?.status === "accepted" && v.operator?.name === "Turismo Sur" && v.network?.name === "RedTur (demo)" && v.operator.active, "datos de respaldo incorrectos");
  });
  await step("Verificar con un texto alterado: NO coincide", async () => {
    const v = await verifyRecord(program, recordAddr, { ...texto, hasta: "2026-03-31" });
    assert(v.textCheck === "tampered", `resultado: ${v.textCheck}`);
    const v2 = await verifyRecord(program, recordAddr, { ...texto, descripcion: texto.descripcion + " " });
    assert(v2.textCheck === "matches", "un espacio sobrante debería normalizarse"); // normalización documentada
  });
  await step("Verificar sin texto: muestra el sello igual", async () => {
    const v = await verifyRecord(program, recordAddr, null);
    assert(v.state === "found" && v.textCheck === "no-text", "debía mostrar el sello sin detalle");
    const bad = await verifyRecord(program, "no-es-una-direccion", null);
    assert(bad.state === "bad-address", "dirección inválida no detectada");
  });
  await step("Desactivar a la operadora: el sello dice que ya no está activa", async () => {
    await sendAs(wAdmin, [await setOperatorActiveIx(prog(wAdmin), admin.publicKey, operador.publicKey, false)]);
    const v = await verifyRecord(program, recordAddr, null);
    assert(v.operator?.active === false && v.record?.status === "accepted", "estado incorrecto");
  });
  await step("Una operadora desactivada no puede emitir (traducido)", async () => {
    const op = await fetchOperatorOf(program, network, operador.publicKey);
    const { ix } = await issueRecordIx(prog(wOp), operador.publicKey, network, op!.recordCount, await hashRecordText({ ...texto, rol: "Otro" }), ana.publicKey);
    return expectReject(() => sendAs(wOp, [ix]), 6001, "desactivada");
  });
  await step("Revocar la constancia", async () => {
    await sendAs(wOp, [await revokeRecordIx(prog(wOp), operador.publicKey, (await fetchRecordsByWorker(program, ana.publicKey))[0].address)]);
    const v = await verifyRecord(program, recordAddr, texto);
    assert(v.record?.status === "revoked" && v.record.revokedAt !== null && v.textCheck === "matches", "no quedó revocada");
  });

  console.log("\nRechazos esperados");
  await step("Alguien que no administra la red intenta autorizar", async () => {
    // La intrusa arma la instrucción apuntando a la red de otra: el programa la rechaza.
    const ix = await prog(wIntrusa).methods.authorizeOperator("Falsa").accountsPartial({
      authority: intrusa.publicKey, network, wallet: intrusa.publicKey,
    }).instruction();
    return expectReject(() => sendAs(wIntrusa, [ix]), 6000, "no administra la red");
  });
  await step("Otra persona intenta aceptar una constancia ajena", async () => {
    // Se emite una nueva (reactivando antes a la operadora) para tener una pendiente.
    await sendAs(wAdmin, [await setOperatorActiveIx(prog(wAdmin), admin.publicKey, operador.publicKey, true)]);
    const op = await fetchOperatorOf(program, network, operador.publicKey);
    const { ix, record } = await issueRecordIx(prog(wOp), operador.publicKey, network, op!.recordCount, await hashRecordText({ ...texto, rol: "Cocinera" }), ana.publicKey);
    await sendAs(wOp, [ix]);
    const ixBad = await acceptRecordIx(prog(wIntrusa), intrusa.publicKey, record);
    return expectReject(() => sendAs(wIntrusa, [ixBad]), 6003, "otra persona");
  });
  await step("Aceptar una constancia revocada o ya aceptada", async () => {
    const first = (await fetchRecordsByWorker(program, ana.publicKey))[0]; // la revocada
    const ix = await acceptRecordIx(prog(wAna), ana.publicKey, first.address);
    return expectReject(() => sendAs(wAna, [ix]), 6005, "revocada");
  });
  await step("Huella de solo ceros rechazada por el cliente", async () => {
    try { await issueRecordIx(program, operador.publicKey, network, 0, new Uint8Array(32), ana.publicKey); }
    catch (e) { return (e as Error).message; }
    throw new Error("debía rechazarla");
  });

  // ---------------- Reserva con garantía ----------------
  console.log("\nReserva con garantía");
  const bal = (k: PublicKey) => connection.getBalance(k, "confirmed");
  const feeOf = async (sig: string) => {
    const t = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    return BigInt(t?.meta?.fee ?? 0);
  };
  const chainNow = async (): Promise<number> => {
    for (let back = 0; back < 20; back++) {
      const t = await connection.getBlockTime((await connection.getSlot("confirmed")) - back);
      if (t) return t;
    }
    throw new Error("no se pudo leer el reloj de la cadena");
  };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const bookingRent = BigInt(await connection.getMinimumBalanceForRentExemption(147));
  let acceptedRecord!: PublicKey;
  const GARANTIA = 20_000_000n; // 0,02 SOL

  await step("Utilidades: SOL <-> lamports, propuesta y validaciones", async () => {
    assert(solToLamports("0,01") === 10_000_000n && solToLamports("0.123456789") === 123_456_789n && solToLamports("1") === 1_000_000_000n, "conversión SOL->lamports");
    assert(solToLamports("0,0000000001") === null && solToLamports("abc") === null && solToLamports("-1") === null && solToLamports("") === null, "entradas inválidas");
    assert(lamportsToSol(10_000_000n) === "0,01" && lamportsToSol(1_500_000_000n) === "1,5" && lamportsToSol(5n) === "0,000000005" && lamportsToSol(2_000_000_000n) === "2", "conversión lamports->SOL");
    const p = { record: "R".repeat(44), tour: "Trekking al mirador", deadline: 1_900_000_000, amount: 20_000_000n };
    const d = decodeProposal(encodeProposal(p));
    assert(!!d && d.tour === p.tour && d.deadline === p.deadline && d.amount === p.amount && d.record === p.record, "propuesta ida y vuelta");
    assert(decodeProposal("%%%") === null, "propuesta dañada");
    const now = Date.now();
    assert(validateProposalForm("T", now + 60_000, "0,04", now) === null, "propuesta válida");
    assert(validateProposalForm("T", now - 1, "0,05", now) !== null, "fecha pasada");
    assert(validateProposalForm("T", now + 60_000, "0,001", now) !== null, "bajo el mínimo");
    assert(validateProposalForm("T", now + 60_000, "11", now) !== null, "sobre el máximo");
    assert(validateProposalForm("T", now + 60_000, "0,05", now) !== null, "sobre el tope del formulario (0,04)");
    assert(validateProposalForm("T", now + 400 * 86400_000, "0,04", now) !== null, "más de un año");
  });

  await step("Preparar: constancia aceptada para reservar y una pendiente", async () => {
    const op = await fetchOperatorOf(program, network, operador.publicKey);
    const { ix, record } = await issueRecordIx(prog(wOp), operador.publicKey, network, op!.recordCount, await hashRecordText({ ...texto, rol: "Guía de kayak" }), ana.publicKey);
    await sendAs(wOp, [ix]);
    await sendAs(wAna, [await acceptRecordIx(prog(wAna), ana.publicKey, record)]);
    acceptedRecord = record;
    const r = await fetchRecord(program, record);
    assert(r?.status === "accepted" && r.touristConfirmations === 0, "estado inicial");
  });

  let b1!: PublicKey;
  await step("Reserva 1: la cuenta retiene exactamente la garantía (más su renta)", async () => {
    const { ix, booking } = await openBookingIx(prog(wTur), turista.publicKey, acceptedRecord, randomNonce(), GARANTIA, (await chainNow()) + 600);
    await sendAs(wTur, [ix]);
    b1 = booking;
    const held = BigInt(await bal(booking));
    assert(held === GARANTIA + bookingRent, `retiene ${held}, se esperaba ${GARANTIA + bookingRent}`);
    const bk = (await fetchBookingsByTouristAndRecord(program, turista.publicKey, acceptedRecord))[0];
    assert(bk.status === "open" && bk.amount === GARANTIA && bk.guide.equals(ana.publicKey) && BOOKING_STATUS_LABEL[bk.status] === "Garantía retenida", "datos de la reserva");
  });
  await step("Confirmar: la guía recibe exactamente la garantía y el contador pasa a 1", async () => {
    const bk = (await fetchBookingsByTourist(program, turista.publicKey)).find((b) => b.address.equals(b1))!;
    const before = BigInt(await bal(ana.publicKey));
    await sendAs(wTur, [await confirmTourIx(prog(wTur), turista.publicKey, bk)]);
    const after = BigInt(await bal(ana.publicKey));
    assert(after - before === GARANTIA, `la guía recibió ${after - before}`);
    assert(BigInt(await bal(b1)) === bookingRent, "la reserva debe quedar solo con su renta");
    const r = await fetchRecord(program, acceptedRecord);
    assert(r?.touristConfirmations === 1, `contador ${r?.touristConfirmations}`);
    const v = await verifyRecord(program, acceptedRecord.toBase58(), null);
    assert(v.record?.touristConfirmations === 1, "la verificación pública debe mostrar 1");
    const done = (await fetchBookingsByRecord(program, acceptedRecord))[0];
    assert(done.status === "completed" && BOOKING_STATUS_LABEL[done.status] === "Tour confirmado", "estado completado");
  });

  await step("Reserva 2: la guía cancela y el turista recupera exactamente la garantía", async () => {
    const { ix, booking } = await openBookingIx(prog(wTur), turista.publicKey, acceptedRecord, randomNonce(), GARANTIA, (await chainNow()) + 600);
    await sendAs(wTur, [ix]);
    const bk = (await fetchBookingsByGuide(program, ana.publicKey)).find((b) => b.address.equals(booking))!;
    assert(!!bk && bk.status === "open", "la guía debe ver la reserva");
    const before = BigInt(await bal(turista.publicKey));
    await sendAs(wAna, [await cancelBookingIx(prog(wAna), ana.publicKey, bk)]);
    const after = BigInt(await bal(turista.publicKey));
    assert(after - before === GARANTIA, `el turista recuperó ${after - before}`);
    const r = await fetchRecord(program, acceptedRecord);
    assert(r?.touristConfirmations === 1, "cancelar no suma al contador");
  });

  await step("Reserva 3: cerrar antes del plazo falla («aún no vence»); al vencer, mitades exactas", async () => {
    const IMPAR = 10_000_001n;
    const deadline = (await chainNow()) + 12;
    const { ix, booking } = await openBookingIx(prog(wTur), turista.publicKey, acceptedRecord, randomNonce(), IMPAR, deadline);
    await sendAs(wTur, [ix]);
    const bk = (await fetchBookingsByTouristAndRecord(program, turista.publicKey, acceptedRecord)).find((b) => b.address.equals(booking))!;
    const early = await expectReject(async () => sendAs(wTur, [await settleExpiredBookingIx(prog(wTur), turista.publicKey, bk)]), 6010, "Todavía no llega la fecha límite");
    // Se espera con el reloj de la cadena, no con el del computador.
    let waited = 0;
    while ((await chainNow()) < deadline + 1) { await sleep(1000); if (++waited > 90) throw new Error("la cadena no avanzó el reloj a tiempo"); }
    const gBefore = BigInt(await bal(ana.publicKey)), tBefore = BigInt(await bal(turista.publicKey));
    let sig = "";
    for (let i = 0; i < 10; i++) {
      try { sig = await sendAs(wAna, [await settleExpiredBookingIx(prog(wAna), ana.publicKey, bk)]); break; }
      catch (e) { if (translateError(e).code !== 6010 || i === 9) throw e; await sleep(1000); }
    }
    const fee = await feeOf(sig);
    const gAfter = BigInt(await bal(ana.publicKey)), tAfter = BigInt(await bal(turista.publicKey));
    const { guide, tourist } = splitAmounts(IMPAR);
    assert(guide === 5_000_000n && tourist === 5_000_001n, "reparto esperado");
    assert(gAfter - gBefore + fee === guide, `guía +${gAfter - gBefore} (comisión ${fee})`);
    assert(tAfter - tBefore === tourist, `turista +${tAfter - tBefore}`);
    assert(BigInt(await bal(booking)) === bookingRent, "la reserva debe quedar solo con su renta");
    const done = (await fetchBookingsByRecord(program, acceptedRecord)).find((b) => b.address.equals(booking))!;
    assert(done.status === "split" && BOOKING_STATUS_LABEL[done.status] === "Vencida: repartida por mitades", "estado repartida");
    assert((await fetchRecord(program, acceptedRecord))?.touristConfirmations === 1, "cerrar por vencimiento no suma al contador");
    return `antes del plazo -> ${early}`;
  });

  console.log("\nRechazos de reserva");
  await step("Garantía bajo el mínimo", async () => {
    const { ix } = await openBookingIx(prog(wTur), turista.publicKey, acceptedRecord, randomNonce(), 9_999_999n, (await chainNow()) + 600);
    return expectReject(() => sendAs(wTur, [ix]), 6023, "mínimo");
  });
  await step("Plazo en el pasado", async () => {
    const { ix } = await openBookingIx(prog(wTur), turista.publicKey, acceptedRecord, randomNonce(), GARANTIA, (await chainNow()) - 30);
    return expectReject(() => sendAs(wTur, [ix]), 6011, "fecha límite ya pasó");
  });
  await step("Un tercero intenta confirmar la reserva de otro", async () => {
    const { ix, booking } = await openBookingIx(prog(wTur), turista.publicKey, acceptedRecord, randomNonce(), GARANTIA, (await chainNow()) + 600);
    await sendAs(wTur, [ix]);
    const bk = (await fetchBookingsByTouristAndRecord(program, turista.publicKey, acceptedRecord)).find((b) => b.address.equals(booking))!;
    const bad = await confirmTourIx(prog(wIntrusa), intrusa.publicKey, bk);
    const msg = await expectReject(() => sendAs(wIntrusa, [bad]), 6014, "quien dejó la garantía");
    // Se deja la reserva abierta limpia: la guía la cancela.
    await sendAs(wAna, [await cancelBookingIx(prog(wAna), ana.publicKey, bk)]);
    return msg;
  });
  await step("La guía intenta reservarse a sí misma", async () => {
    const { ix } = await openBookingIx(prog(wAna), ana.publicKey, acceptedRecord, randomNonce(), GARANTIA, (await chainNow()) + 600);
    return expectReject(() => sendAs(wAna, [ix]), 6018, "tu propio tour");
  });
  await step("Reservar sobre una constancia pendiente", async () => {
    const pend = (await fetchRecordsByWorker(program, ana.publicKey)).find((r) => r.status === "pending");
    assert(!!pend, "no hay constancia pendiente de prueba");
    const { ix } = await openBookingIx(prog(wTur), turista.publicKey, pend!.address, randomNonce(), GARANTIA, (await chainNow()) + 600);
    return expectReject(() => sendAs(wTur, [ix]), 6017, "todavía no fue aceptada");
  });

  console.log("\nLectura para un asistente de recomendaciones");
  await step("listNetworkGuides: la guía aparece con su contador correcto", async () => {
    const gs = await listNetworkGuides(program, network);
    assert(gs.length === 1 && gs[0].operator.active && gs[0].operator.name === "Turismo Sur", "operadoras activas");
    const accepted = gs[0].records;
    assert(accepted.length === 1 && accepted[0].address.equals(acceptedRecord) && accepted[0].worker.equals(ana.publicKey), "constancias aceptadas");
    assert(accepted[0].touristConfirmations === 1, `contador ${accepted[0].touristConfirmations}`);
    // Una operadora desactivada deja de aparecer
    await sendAs(wAdmin, [await setOperatorActiveIx(prog(wAdmin), admin.publicKey, operador.publicKey, false)]);
    assert((await listNetworkGuides(program, network)).length === 0, "desactivada no debe aparecer");
    await sendAs(wAdmin, [await setOperatorActiveIx(prog(wAdmin), admin.publicKey, operador.publicKey, true)]);
    return `${accepted[0].touristConfirmations} tour(s) confirmado(s)`;
  });

  console.log("\nCarga de SOL de práctica (lógica del servidor de /api/fondos)");
  await step("parseAddress rechaza texto que no es una dirección y acepta una válida", async () => {
    assert(parseAddress("hola") === null && parseAddress(42) === null && parseAddress(undefined) === null, "debía rechazar");
    assert(parseAddress(ana.publicKey.toBase58())?.equals(ana.publicKey) === true, "debía aceptar");
  });
  await step("loadFunder sin variables devuelve null (sin llave no se carga nada)", async () => {
    assert(loadFunder({} as NodeJS.ProcessEnv) === null, "debía ser null");
    assert(loadFunder({ FUNDER_SECRET_KEY: "no-es-json" } as unknown as NodeJS.ProcessEnv) === null, "llave dañada debía ser null");
  });
  await step("fundAddress: cuenta vacía recibe 0,05 SOL y una con saldo no recibe más", async () => {
    const cargadora = Keypair.generate(), nueva = Keypair.generate();
    const sig = await connection.requestAirdrop(cargadora.publicKey, 1 * LAMPORTS_PER_SOL);
    await connection.confirmTransaction(sig, "confirmed");
    const a = await fundAddress(connection, cargadora, nueva.publicKey);
    assert(a.funded && (await connection.getBalance(nueva.publicKey)) === FUND_AMOUNT, "debía recibir 0,05 SOL");
    const b = await fundAddress(connection, cargadora, nueva.publicKey);
    assert(!b.funded && (await connection.getBalance(nueva.publicKey)) === FUND_AMOUNT, "no debía cargar de nuevo");
    return "0,05 SOL y luego sin cambios";
  });

  const failed = results.filter((r) => !r.ok);
  console.log(`\nResumen: ${results.length - failed.length} OK, ${failed.length} con falla (de ${results.length}).`);
  console.log(`Constancia de prueba (si quieres abrirla en la web local): ${recordAddr}`);
  console.log(`LINK: /verificar/${recordAddr}#t=${encodeTextForLink(texto)}`);
  process.exit(failed.length ? 1 : 0);
}
main().catch((e) => { console.error("Error fatal:", e); process.exit(1); });
