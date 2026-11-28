"use client";

import { useState } from "react";
import { PRESET_NAMES } from "@/lib/account/store";
import { useRole, type Role } from "@/lib/role";
import { Button, short } from "@/components/ui";
import { useAccount } from "@/hooks/use-avala-signer";

const ROLE_OF_PRESET: Record<string, Role> = { Red: "red", Operadora: "operadora", Trabajadora: "constancia", Turista: "reserva" };

/** Pie de página: cuentas de demostración («Probar como otra persona») y la opción de usar Phantom. */
export function Footer() {
  const a = useAccount();
  const { setRole } = useRole();
  const [custom, setCustom] = useState("");
  const used = new Set(a.accounts.map((x) => x.name));
  const free = PRESET_NAMES.filter((n) => !used.has(n));

  function switchTo(id: string, name: string) {
    a.switchAccount(id);
    const r = ROLE_OF_PRESET[name];
    if (r) setRole(r);
  }
  function add(name: string) {
    a.addAccount(name);
    const r = ROLE_OF_PRESET[name];
    if (r) setRole(r);
    setCustom("");
  }

  return (
    <footer className="mt-8 border-t border-line bg-card">
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-4 text-sm">
        <details>
          <summary className="cursor-pointer font-medium">Probar como otra persona <span className="ml-1 rounded-full bg-warn/15 px-2 py-0.5 text-xs text-warn">función de demostración</span></summary>
          <div className="mt-3 space-y-3">
            <p className="text-muted">Crea varias cuentas con nombre en este mismo navegador y cambia entre ellas para recorrer todo el flujo (red, operadora, trabajadora, turista). Cada cuenta nueva recibe su saldo de práctica.</p>
            <ul className="divide-y divide-line rounded-xl border border-line">
              {a.accounts.length === 0 && <li className="p-3 text-muted">Todavía no hay cuentas en este dispositivo. Se crea una sola al entrar a una pantalla que firma.</li>}
              {a.accounts.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <span><strong>{x.name}</strong> <span className="text-muted" title={x.address}>{short(x.address)}</span></span>
                  {x.id === a.activeId && a.mode === "local" ? (
                    <span className="text-ok">En uso</span>
                  ) : (
                    <Button variant="ghost" onClick={() => switchTo(x.id, x.name)}>Cambiar a esta</Button>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              {free.map((n) => <Button key={n} variant="ghost" onClick={() => add(n)}>+ {n}</Button>)}
            </div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (custom.trim()) add(custom); }}>
              <input aria-label="Nombre de la cuenta nueva" value={custom} onChange={(e) => setCustom(e.target.value)} maxLength={24} placeholder="Otro nombre" className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-base" />
              <Button type="submit" variant="ghost" disabled={!custom.trim()}>Agregar</Button>
            </form>
            <p className="text-xs text-muted">Las cuentas se guardan solo en este navegador. Al cambiar a una cuenta con nombre de rol (Red, Operadora…), el menú se ajusta solo.</p>
          </div>
        </details>
        <p className="text-muted">
          {a.mode === "phantom" ? (
            <>Estás firmando con Phantom. <button className="underline" onClick={() => a.chooseLocal()}>Volver a la cuenta de este dispositivo</button></>
          ) : a.phantomInstalled ? (
            <button className="underline" onClick={() => a.choosePhantom()}>Usar mi propia billetera</button>
          ) : (
            <a className="underline" href="https://phantom.app/download" target="_blank" rel="noreferrer">Usar mi propia billetera (instalar Phantom)</a>
          )}
        </p>
      </div>
    </footer>
  );
}
