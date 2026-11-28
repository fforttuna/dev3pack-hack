"use client";

import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import {
  acceptRecordIx, bytesEqual, decodeTextFromLink, fetchNetwork, fetchOperator, fetchRecord, fetchRecordsByWorker, hashRecordText,
  type RecordText, type RecordView,
} from "@/lib/avala";
import { Button, Card, CopyBox, Field, Notice, QrCode, ShareLink, StatusBadge, TxResult, fmtDay, short } from "@/components/ui";
import { ProposalForm } from "@/components/ProposalForm";
import { NeedAccount } from "@/components/NeedAccount";
import { useAvalaSigner, useRequireAccount } from "@/hooks/use-avala-signer";
import { workerRequestLink } from "@/lib/invites";
import { useAction } from "@/hooks/use-action";
import { loadText, parseFragment, saveText, verifyLink } from "@/lib/local-texts";

interface Row { record: RecordView; operatorName: string; networkName: string }

const OTHER_ACCOUNT_MSG = "Esta constancia pertenece a otra cuenta. Ábrela en el mismo teléfono y navegador donde la recibiste.";

export default function MisConstancias() {
  useRequireAccount();
  const { program, publicKey, signAndSend } = useAvalaSigner();
  const [myName, setMyName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [importMsg, setImportMsg] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [proposing, setProposing] = useState<string | null>(null);
  const accept = useAction();
  const key = publicKey?.toBase58();

  // Al cambiar de cuenta se descartan los datos de la anterior: nunca se muestran mientras carga la nueva.
  useEffect(() => {
    setRows([]); setLoaded(false); setLoadError(null); setImportMsg(null); setOpen(null); setProposing(null); accept.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const refresh = useCallback(async () => {
    if (!publicKey) return;
    try {
      const rs = await fetchRecordsByWorker(program, publicKey);
      const full = await Promise.all(rs.map(async (record) => {
        const [op, net] = await Promise.all([fetchOperator(program, record.operator), fetchNetwork(program, record.network)]);
        return { record, operatorName: op?.name ?? "Operadora", networkName: net?.name ?? "Red" };
      }));
      setRows(full.reverse());
      setLoadError(null);
    } catch {
      setLoadError("No pudimos leer tus constancias. Revisa tu conexión e inténtalo de nuevo.");
    }
    setLoaded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [program, key]);
  useEffect(() => { void refresh(); }, [refresh]);

  // Enlace de entrega: la operadora lo copia tras firmar. Se comprueba contra la huella de la cadena antes de guardarlo.
  useEffect(() => {
    const { r, t } = parseFragment(window.location.hash);
    if (!r || !t || !key) return; // sin cuenta activa todavía no se puede saber de quién es la constancia
    const text: RecordText | null = decodeTextFromLink(t);
    if (!text) { setImportMsg({ kind: "bad", text: "El enlace de entrega está incompleto o dañado." }); return; }
    (async () => {
      try {
        const rec = await fetchRecord(program, new PublicKey(r));
        if (!rec) return setImportMsg({ kind: "bad", text: "Esa constancia no existe en esta red. Revisa que el enlace sea para esta aplicación." });
        if (!rec.worker.equals(new PublicKey(key))) return setImportMsg({ kind: "bad", text: OTHER_ACCOUNT_MSG });
        if (!bytesEqual(await hashRecordText(text), rec.contentHash)) return setImportMsg({ kind: "bad", text: "El texto del enlace no coincide con lo que firmó la operadora. No lo guardamos." });
        saveText(r, text);
        setImportMsg({ kind: "ok", text: "Recibiste el texto de la constancia y coincide con lo que firmó la operadora." });
        window.history.replaceState(null, "", window.location.pathname);
        void refresh();
      } catch {
        setImportMsg({ kind: "bad", text: "No pudimos comprobar el enlace de entrega. Inténtalo de nuevo." });
      }
    })();
  }, [program, refresh, key]);

  if (!publicKey) return <><h1 className="text-2xl font-bold">Mis constancias</h1>{importMsg && <Notice kind={importMsg.kind}>{importMsg.text}</Notice>}<NeedAccount /></>;

  return (
    <>
      <h1 className="text-2xl font-bold">Mis constancias</h1>
      {importMsg && <Notice kind={importMsg.kind}>{importMsg.text}</Notice>}
      {loadError && <Notice kind="bad">{loadError}</Notice>}
      {!loaded && <p className="text-muted">Buscando tus constancias…</p>}
      {loaded && rows.length === 0 && <Notice kind="info">Todavía no tienes constancias. Cuando una operadora firme una a tu nombre, aparecerá aquí.</Notice>}

      <Card title="Pide tu constancia">
        <p className="mb-3 text-sm">Escribe tu nombre y envíale este enlace a la operadora con la que trabajaste: al abrirlo, ya estarás puesta como destinataria y solo completa el rol y las fechas.</p>
        <div className="space-y-3">
          <Field label="Tu nombre" value={myName} onChange={(e) => setMyName(e.target.value)} maxLength={80} placeholder="Ana Rojas" />
          {myName.trim() ? (
            <ShareLink label="Enlace para la operadora" value={workerRequestLink(key ?? "", myName)} shareText="Te pido que firmes mi constancia de experiencia en Avala" />
          ) : (
            <p className="text-sm text-muted">Escribe tu nombre para crear el enlace.</p>
          )}
        </div>
      </Card>

      <ul className="space-y-3">
        {rows.map(({ record, operatorName, networkName }) => {
          const addr = record.address.toBase58();
          const text = loadText(addr);
          return (
            <li key={addr}>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-lg font-semibold">{text ? text.rol : `Constancia ${short(addr)}`}</p>
                    <p className="text-sm text-muted">Firmada por {operatorName} · red {networkName}</p>
                    {text && <p className="text-sm text-muted">{fmtDay(text.desde)} a {fmtDay(text.hasta)}</p>}
                  </div>
                  <StatusBadge status={record.status} />
                </div>
                {text && <p className="mt-2 text-sm">{text.descripcion}</p>}
                {!text && <div className="mt-2"><Notice kind="warn">Falta el texto de esta constancia. Pídele a la operadora su enlace de entrega y ábrelo en este navegador.</Notice></div>}

                <div className="mt-3 flex flex-wrap gap-2">
                  {record.status === "pending" && (
                    <Button loading={accept.loading} disabled={!text} onClick={async () => { if (await accept.run(async () => ({ signature: await signAndSend([await acceptRecordIx(program, publicKey, record.address)], { title: "Vas a aceptar esta constancia.", counterpart: record.operatorWallet.toBase58(), detail: `Confirmas que la experiencia «${text?.rol ?? "de esta constancia"}» es tuya.` }) }))) await refresh(); }}>
                      Aceptar constancia
                    </Button>
                  )}
                  {record.status === "accepted" && <Button variant="ghost" onClick={() => setProposing(proposing === addr ? null : addr)}>{proposing === addr ? "Ocultar enlace de reserva" : "Crear enlace de reserva"}</Button>}
                  {record.status !== "revoked" && <Button variant="ghost" onClick={() => setOpen(open === addr ? null : addr)}>{open === addr ? "Ocultar enlace y QR" : "Compartir enlace y QR"}</Button>}
                </div>
                {record.status === "pending" && <p className="mt-2 text-sm text-muted">Al aceptar, confirmas que esta experiencia es tuya. Hasta entonces figura como pendiente.</p>}
                {proposing === addr && record.status === "accepted" && <ProposalForm record={addr} text={text} />}
                {open === addr && (
                  <div className="mt-3 space-y-3">
                    <CopyBox label="Enlace para verificar" value={verifyLink(addr, text)} />
                    {!text && <p className="text-sm text-muted">Sin el texto, el enlace muestra el sello pero no el detalle.</p>}
                    <QrCode value={verifyLink(addr, text)} label="Código QR para verificar la constancia" />
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      <TxResult error={accept.error} signature={accept.signature} />
    </>
  );
}
