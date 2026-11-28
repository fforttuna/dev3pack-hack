"use client";

import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import {
  fetchNetwork, fetchOperatorsByWallet, fetchRecordsByOperatorWallet, hashRecordText, issueRecordIx,
  revokeRecordIx, validateText, type NetworkView, type OperatorView, type RecordText, type RecordView,
} from "@/lib/avala";
import { Advanced, Button, Card, CopyBox, Field, Notice, ShareLink, StatusBadge, TxResult, Who, fmtDay, short } from "@/components/ui";
import { NeedAccount } from "@/components/NeedAccount";
import { useAvalaSigner, useRequireAccount } from "@/hooks/use-avala-signer";
import { operatorInviteLink, parseInvite, useHash } from "@/lib/invites";
import { saveName } from "@/lib/account/store";
import { useAction } from "@/hooks/use-action";
import { deliveryLink, loadText, saveText } from "@/lib/local-texts";

interface Membership { operator: OperatorView; network: NetworkView | null }
const EMPTY = { trabajadora: "", wallet: "", rol: "", desde: "", hasta: "", descripcion: "" };

export default function Firmar() {
  useRequireAccount();
  const { program, publicKey, signAndSend } = useAvalaSigner();
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [sel, setSel] = useState(0);
  const [records, setRecords] = useState<RecordView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [delivery, setDelivery] = useState<string | null>(null);
  const [myName, setMyName] = useState("");
  const [requested, setRequested] = useState(false);
  const hash = useHash();
  const issue = useAction();
  const revoke = useAction();

  // Solicitud de una trabajadora: trae su dirección y su nombre en el enlace (fragmento #, nunca va a un servidor).
  useEffect(() => {
    const inv = parseInvite(hash);
    if (!inv.w) return;
    setForm((f) => ({ ...f, wallet: inv.w ?? f.wallet, trabajadora: inv.n ?? f.trabajadora }));
    setRequested(true);
  }, [hash]);

  const key = publicKey?.toBase58();

  // Al cambiar de cuenta se descartan los datos de la anterior: nunca se muestran mientras carga la nueva.
  useEffect(() => {
    setMemberships([]); setSel(0); setRecords([]); setLoaded(false); setLoadError(null); setDelivery(null); setFormError(null); issue.reset(); revoke.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const refresh = useCallback(async () => {
    if (!publicKey) return;
    try {
      const ops = await fetchOperatorsByWallet(program, publicKey);
      const ms = await Promise.all(ops.map(async (operator) => ({ operator, network: await fetchNetwork(program, operator.network) })));
      setMemberships(ms);
      setRecords(await fetchRecordsByOperatorWallet(program, publicKey));
      setLoadError(null);
    } catch {
      setLoadError("No pudimos leer tus datos. Revisa tu conexión e inténtalo de nuevo.");
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program, key]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!publicKey) return <><h1 className="text-2xl font-bold">Firmar</h1><NeedAccount /></>;
  const current = memberships[sel];
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!publicKey || !current) return;
    setFormError(null);
    setDelivery(null);
    const text: RecordText = {
      trabajadora: form.trabajadora, rol: form.rol, desde: form.desde, hasta: form.hasta, descripcion: form.descripcion,
      operadora: current.operator.name, red: current.network?.name ?? "",
    };
    const bad = validateText(text);
    if (bad) return setFormError(bad);
    let worker: PublicKey;
    try { worker = new PublicKey(form.wallet.trim()); } catch { return setFormError("La dirección de la trabajadora no es válida. Pídele que te envíe su enlace de solicitud."); }
    const ok = await issue.run(async () => {
      // El contador se lee justo antes de firmar para calcular la dirección de la nueva constancia.
      const fresh = (await fetchOperatorsByWallet(program, publicKey)).find((o) => o.address.equals(current.operator.address));
      if (!fresh) throw new Error("No eres operadora de esta red");
      const hash = await hashRecordText(text);
      const { ix, record } = await issueRecordIx(program, publicKey, current.operator.network, fresh.recordCount, hash, worker);
      const signature = await signAndSend([ix], {
        title: `Vas a firmar la constancia de ${text.trabajadora}.`,
        counterpart: worker.toBase58(),
        detail: `Rol: ${text.rol}. Firmas como ${current.operator.name}. Ella deberá aceptarla después.`,
      });
      saveText(record.toBase58(), text);
      saveName(worker.toBase58(), text.trabajadora);
      setDelivery(deliveryLink(record.toBase58(), text));
      return { signature, note: "Copia el enlace de entrega de abajo y envíaselo a la trabajadora." };
    });
    if (ok) { setForm(EMPTY); setRequested(false); if (window.location.hash) window.history.replaceState(null, "", window.location.pathname); await refresh(); }
  }

  return (
    <>
      <h1 className="text-2xl font-bold">Firmar</h1>
      {loadError && <Notice kind="bad">{loadError}</Notice>}
      {!loaded && <p className="text-muted">Buscando tus redes…</p>}
      {loaded && memberships.length === 0 && (
        <Card title="Pídele a tu red que te autorice">
          <p className="mb-3 text-sm">Todavía no estás autorizada para firmar en ninguna red. Escribe tu nombre y envíale este enlace a quien administra tu red: al abrirlo, solo tiene que confirmar.</p>
          <div className="space-y-3">
            <Field label="Tu nombre o el de tu operadora" value={myName} onChange={(e) => setMyName(e.target.value)} maxLength={48} placeholder="Turismo Sur" />
            {myName.trim() ? (
              <ShareLink label="Enlace para tu red" value={operatorInviteLink(key ?? "", myName)} shareText="Autorízame como operadora en Avala" />
            ) : (
              <p className="text-sm text-muted">Escribe tu nombre para crear el enlace.</p>
            )}
          </div>
        </Card>
      )}

      {current && (
        <>
          <Card title="Nueva constancia">
            {memberships.length > 1 && (
              <label className="mb-3 block">
                <span className="mb-1 block text-sm font-medium">Red</span>
                <select className="min-h-11 w-full rounded-xl border border-line bg-white px-3" value={sel} onChange={(e) => setSel(Number(e.target.value))}>
                  {memberships.map((m, i) => <option key={i} value={i}>{m.network?.name ?? "Red"} · {m.operator.name}</option>)}
                </select>
              </label>
            )}
            <p className="mb-3 text-sm text-muted">Firmas como <strong>{current.operator.name}</strong>, de la red <strong>{current.network?.name}</strong>.</p>
            {!current.operator.active && <div className="mb-3"><Notice kind="warn">Tu operadora está desactivada: no puedes firmar nuevas constancias, pero sí revocar las que ya firmaste.</Notice></div>}
            <form className="space-y-3" onSubmit={submit}>
              {requested && form.wallet && <Notice kind="info">Abriste la solicitud de <Who name={form.trabajadora} address={form.wallet} />. Completa el rol y las fechas.</Notice>}
              <Field label="Nombre de la trabajadora" value={form.trabajadora} onChange={set("trabajadora")} required maxLength={80} placeholder="Ana Rojas" />
              {!form.wallet && <p className="text-sm text-muted">Pídele que te envíe su enlace de solicitud (lo crea en «Mis constancias») y ábrelo aquí: quedará lista.</p>}
              <Advanced>
                <Field label="Dirección de la cuenta de la trabajadora" value={form.wallet} onChange={set("wallet")} required placeholder="Pega aquí la dirección" hint="Solo si no tienes su enlace. Solo esa cuenta podrá aceptar la constancia." />
              </Advanced>
              <Field label="Rol" value={form.rol} onChange={set("rol")} required maxLength={80} placeholder="Guía de trekking" />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Desde" type="date" value={form.desde} onChange={set("desde")} required />
                <Field label="Hasta" type="date" value={form.hasta} onChange={set("hasta")} required />
              </div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Descripción corta</span>
                <textarea value={form.descripcion} onChange={set("descripcion")} required maxLength={400} rows={4} className="w-full rounded-xl border border-line bg-white px-3 py-2 text-base" placeholder="Qué hizo y cómo trabajó contigo." />
                <span className="mt-1 block text-sm text-muted">El texto no queda público en la red: viaja en el enlace que entregas. En la red solo queda su huella.</span>
              </label>
              {formError && <Notice kind="bad">{formError}</Notice>}
              <Button type="submit" loading={issue.loading} disabled={!current.operator.active || !form.wallet}>Firmar constancia</Button>
              <TxResult error={issue.error} signature={issue.signature} note={issue.note} />
            </form>
            {delivery && (
              <div className="mt-4 space-y-2">
                <CopyBox label="Enlace de entrega para la trabajadora" value={delivery} />
                <p className="text-sm text-muted">El texto no se guarda en ningún servidor: este navegador lo recuerda y este enlace lo lleva a la trabajadora. Si lo pierdes, tendrás que firmar de nuevo.</p>
              </div>
            )}
          </Card>

          <Card title="Constancias que firmaste">
            {records.length === 0 && <p className="text-sm text-muted">Todavía no has firmado ninguna.</p>}
            <ul className="divide-y divide-line">
              {records.map((r) => {
                const text = loadText(r.address.toBase58());
                return (
                  <li key={r.address.toBase58()} className="space-y-2 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{text ? `${text.trabajadora} · ${text.rol}` : `Constancia ${short(r.address.toBase58())}`}</p>
                        {text && <p className="text-sm text-muted">{fmtDay(text.desde)} a {fmtDay(text.hasta)}</p>}
                      </div>
                      <StatusBadge status={r.status} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {text && <Button variant="ghost" onClick={() => setDelivery(deliveryLink(r.address.toBase58(), text))}>Ver enlace de entrega</Button>}
                      {r.status !== "revoked" && (
                        <Button variant="danger" loading={revoke.loading} onClick={async () => {
                          if (await revoke.run(async () => ({ signature: await signAndSend([await revokeRecordIx(program, publicKey, r.address)], { title: "¿Revocar esta constancia?", detail: "Quedará marcada como revocada y no se puede deshacer." }) }))) await refresh();
                        }}>Revocar</Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3"><TxResult error={revoke.error} signature={revoke.signature} /></div>
          </Card>
        </>
      )}
    </>
  );
}
