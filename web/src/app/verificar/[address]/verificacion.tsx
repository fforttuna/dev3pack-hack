"use client";

import { useEffect, useState } from "react";
import { clusterLabel, getConnection, getProgram, verifyRecord, decodeTextFromLink, type Verification } from "@/lib/avala";
import { Notice } from "@/components/ui";
import { Seal } from "@/components/Seal";
import { parseFragment } from "@/lib/local-texts";

type Phase = { kind: "loading" } | { kind: "error" } | { kind: "done"; v: Verification; badLink: boolean };

/** Verificación pública, sin billetera. El texto viaja en el fragmento (#t=...), que no llega al servidor. */
export function Verificacion({ address }: { address: string }) {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    const { t } = parseFragment(window.location.hash);
    const text = t ? decodeTextFromLink(t) : null;
    verifyRecord(getProgram(getConnection()), address, text)
      .then((v) => alive && setPhase({ kind: "done", v, badLink: !!t && !text }))
      .catch(() => alive && setPhase({ kind: "error" }));
    return () => { alive = false; };
  }, [address]);

  if (phase.kind === "loading") return <p className="text-muted" role="status">Comprobando la constancia…</p>;
  if (phase.kind === "error") return <Notice kind="bad">No pudimos consultar la red en este momento. Revisa tu conexión e inténtalo de nuevo.</Notice>;
  const { v, badLink } = phase;
  if (v.state === "bad-address") return <Notice kind="bad">Este enlace no es válido: la dirección de la constancia está incompleta o mal copiada.</Notice>;
  if (v.state === "not-found" || !v.record) return <Notice kind="bad">No encontramos esta constancia en la {clusterLabel()}. Revisa que el enlace sea el correcto.</Notice>;

  return <Seal v={v} address={address} badLink={badLink} />;
}
