"use client";

import { useCallback, useEffect, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import {
  authorizeOperatorIx, createNetworkIx, fetchNetworkByAuthority, fetchOperatorsOfNetwork,
  setOperatorActiveIx, type NetworkView, type OperatorView,
} from "@/lib/avala";
import { Advanced, Button, Card, Field, Notice, TxResult, Who, fmtDate, short } from "@/components/ui";
import { NeedAccount } from "@/components/NeedAccount";
import { useAvalaSigner, useRequireAccount } from "@/hooks/use-avala-signer";
import { parseInvite, useHash } from "@/lib/invites";
import { saveName } from "@/lib/account/store";
import { useAction } from "@/hooks/use-action";

export default function MiRed() {
  useRequireAccount();
  const { program, publicKey, signAndSend } = useAvalaSigner();
  const [network, setNetwork] = useState<NetworkView | null>(null);
  const [operators, setOperators] = useState<OperatorView[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [netName, setNetName] = useState("");
  const [opWallet, setOpWallet] = useState("");
  const [opName, setOpName] = useState("");
  const hash = useHash();
  const [invited, setInvited] = useState(false);
  const create = useAction();
  const authorize = useAction();
  const toggle = useAction();

  // Invitación: la operadora trae su dirección y su nombre en el enlace (fragmento #, nunca va a un servidor).
  useEffect(() => {
    const inv = parseInvite(hash);
    if (!inv.o) return;
    setOpWallet(inv.o);
    if (inv.n) setOpName(inv.n);
    setInvited(true);
  }, [hash]);

  const key = publicKey?.toBase58();

  // Al cambiar de cuenta se descartan los datos de la anterior: nunca se muestran mientras carga la nueva.
  useEffect(() => {
    setNetwork(null); setOperators([]); setLoaded(false); setLoadError(null); create.reset(); authorize.reset(); toggle.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const refresh = useCallback(async () => {
    if (!key) return;
    try {
      const net = await fetchNetworkByAuthority(program, new PublicKey(key));
      setNetwork(net);
      setOperators(net ? await fetchOperatorsOfNetwork(program, net.address) : []);
      setLoadError(null);
    } catch {
      setLoadError("No pudimos leer tu red. Revisa tu conexión e inténtalo de nuevo.");
    }
    setLoaded(true);
  }, [program, key]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!publicKey) return <><h1 className="text-2xl font-bold">Mi red</h1><NeedAccount /></>;

  return (
    <>
      <h1 className="text-2xl font-bold">Mi red</h1>
      {loadError && <Notice kind="bad">{loadError}</Notice>}
      {!loaded && <p className="text-muted">Buscando tu red…</p>}

      {loaded && !network && (
        <Card title="Crear tu red">
          <p className="mb-3 text-sm text-muted">Una red agrupa a las operadoras que autorizas a firmar. Cada cuenta puede administrar una red.</p>
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await create.run(async () => ({ signature: await signAndSend([await createNetworkIx(program, publicKey, netName)], { title: `Vas a crear la red «${netName.trim()}».`, detail: "Tú podrás autorizar a las operadoras que firman constancias." }) }))) await refresh();
            }}
          >
            <Field label="Nombre de la red" value={netName} onChange={(e) => setNetName(e.target.value)} maxLength={32} required placeholder="RedTur (demo)" />
            <Button type="submit" loading={create.loading}>Crear red</Button>
            <TxResult error={create.error} signature={create.signature} />
          </form>
        </Card>
      )}

      {network && (
        <>
          <Card title={network.name}>
            <p className="text-sm text-muted">Creada el {fmtDate(network.createdAt)} · {network.operatorCount} operadora(s) autorizada(s)</p>
          </Card>

          <Card title="Autorizar una operadora">
            {invited && opWallet && <div className="mb-3"><Notice kind="info">Abriste una invitación de <Who name={opName} address={opWallet} />. Revisa el nombre y confirma con un clic.</Notice></div>}
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                let w: PublicKey;
                try { w = new PublicKey(opWallet.trim()); } catch { authorize.run(async () => { throw new Error("invalid public key"); }); return; }
                const ok = await authorize.run(async () => {
                  const signature = await signAndSend([await authorizeOperatorIx(program, publicKey, w, opName)], { title: `Vas a autorizar a «${opName.trim()}» para firmar constancias en tu red.`, counterpart: w.toBase58(), detail: "Revisa el nombre y el código de la cuenta antes de confirmar." });
                  saveName(w.toBase58(), opName);
                  return { signature };
                });
                if (ok) { setOpWallet(""); setOpName(""); setInvited(false); window.history.replaceState(null, "", window.location.pathname); await refresh(); }
              }}
            >
              <Field label="Nombre de la operadora" value={opName} onChange={(e) => setOpName(e.target.value)} maxLength={48} required placeholder="Turismo Sur" />
              {!opWallet && <p className="text-sm text-muted">Pídele a la operadora que te envíe su enlace de invitación (lo crea en «Firmar») y ábrelo aquí: quedará todo lleno.</p>}
              <Advanced>
                <Field label="Dirección de la cuenta de la operadora" value={opWallet} onChange={(e) => setOpWallet(e.target.value)} required placeholder="Pega aquí la dirección" hint="Solo si no tienes su enlace de invitación." />
              </Advanced>
              <Button type="submit" loading={authorize.loading} disabled={!opWallet}>{opName.trim() ? `Autorizar a ${opName.trim()}` : "Autorizar"}</Button>
              <TxResult error={authorize.error} signature={authorize.signature} />
            </form>
          </Card>

          <Card title="Operadoras de tu red">
            {operators.length === 0 && <p className="text-sm text-muted">Todavía no autorizas a ninguna.</p>}
            <ul className="divide-y divide-line">
              {operators.map((o) => (
                <li key={o.address.toBase58()} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="font-medium">{o.name} <span className={o.active ? "text-ok" : "text-bad"}>· {o.active ? "activa" : "desactivada"}</span></p>
                    <p className="text-sm text-muted" title={o.wallet.toBase58()}>Cuenta {short(o.wallet.toBase58())} · {o.recordCount} constancia(s) firmada(s)</p>
                  </div>
                  <Button
                    variant={o.active ? "ghost" : "primary"}
                    loading={toggle.loading}
                    onClick={async () => {
                      if (await toggle.run(async () => ({ signature: await signAndSend([await setOperatorActiveIx(program, publicKey, o.wallet, !o.active)], { title: o.active ? `Vas a desactivar a «${o.name}».` : `Vas a activar de nuevo a «${o.name}».`, detail: o.active ? "Ya no podrá firmar constancias nuevas; lo que firmó sigue visible." : undefined }) }))) await refresh();
                    }}
                  >
                    {o.active ? "Desactivar" : "Activar"}
                  </Button>
                </li>
              ))}
            </ul>
            <div className="mt-3"><TxResult error={toggle.error} signature={toggle.signature} /></div>
            <p className="mt-3 text-sm text-muted">Desactivar quita el permiso de firmar nuevas constancias; lo que ya firmó sigue visible.</p>
          </Card>
        </>
      )}
    </>
  );
}
