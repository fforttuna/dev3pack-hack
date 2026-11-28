"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { APP_NAME, CLUSTER, clusterLabel } from "@/lib/avala";
import { ROLES, useRole } from "@/lib/role";
import { short } from "@/components/ui";
import { useAccount, useAvalaSigner } from "@/hooks/use-avala-signer";

function ClusterBanner() {
  const { connection, publicKey } = useAvalaSigner();
  const { preparing, prepareMessage } = useAccount();
  const [lowFunds, setLowFunds] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!publicKey) return;
    connection
      .getBalance(publicKey)
      .then((b) => alive && setLowFunds(b === 0))
      .catch(() => undefined);
    return () => {
      alive = false;
      setLowFunds(false);
    };
  }, [connection, publicKey, preparing]);
  return (
    <div className="bg-sea/10 text-sm">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
        <strong>Estás en la {clusterLabel()}</strong>
        <span className="text-muted">
          {CLUSTER === "mainnet-beta" ? "Aquí se usa dinero real." : "Nada de lo que hagas aquí usa dinero real."}
        </span>
        {preparing && <span role="status" className="font-medium">Preparando tu cuenta…</span>}
        {!preparing && prepareMessage && <span role="alert" className="font-medium text-warn">{prepareMessage}</span>}
        {!preparing && !prepareMessage && publicKey && lowFunds && (
          <span role="alert" className="font-medium text-warn">Tu cuenta no tiene saldo de práctica todavía. Se carga sola en unos segundos.</span>
        )}
      </div>
    </div>
  );
}

export function Header() {
  const { role } = useRole();
  const { ready, accounts, activeId, publicKey, mode } = useAccount();
  const info = ROLES.find((r) => r.id === role);
  const current = accounts.find((a) => a.id === activeId);
  const who = mode === "phantom" ? "Phantom" : (current?.name ?? "Mi cuenta");
  return (
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="text-xl font-bold tracking-tight text-brand">
          {APP_NAME}
        </Link>
        <nav aria-label="Principal" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {info?.menu.map((m) => (
            <Link key={m.href} className="font-medium underline-offset-4 hover:underline" href={m.href}>{m.label}</Link>
          ))}
          <Link className="text-muted underline underline-offset-4" href="/">{info ? "Cambiar de opción" : "Inicio"}</Link>
        </nav>
        {ready && publicKey && (
          <span className="text-xs text-muted" title={publicKey.toBase58()}>
            Tu cuenta: {who} · {short(publicKey.toBase58())}
          </span>
        )}
      </div>
      <ClusterBanner />
    </header>
  );
}
