"use client";

import { Button, Notice } from "@/components/ui";
import { useAccount } from "@/hooks/use-avala-signer";

/** Se muestra mientras no hay quién firme: normalmente un instante («Preparando tu cuenta…»). */
export function NeedAccount() {
  const a = useAccount();
  if (a.mode === "phantom")
    return (
      <Notice kind="info">
        <p>Estás usando Phantom y todavía no está conectado.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button loading={a.phantomConnecting} onClick={() => a.choosePhantom()}>Conectar Phantom</Button>
          <Button variant="ghost" onClick={() => a.chooseLocal()}>Usar la cuenta de este dispositivo</Button>
        </div>
      </Notice>
    );
  return <p className="text-muted" role="status">Preparando tu cuenta…</p>;
}
