"use client";

import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@/lib/avala";
import { ROLES, useRole } from "@/lib/role";

export default function Inicio() {
  const { role, setRole } = useRole();
  return (
    <>
      <section className="py-4">
        <h1 className="text-3xl font-bold tracking-tight">{APP_NAME}</h1>
        <p className="mt-2 text-lg">{APP_TAGLINE}</p>
        <p className="mt-2 text-muted">
          Quien trabajó contigo firma tu experiencia; tú la aceptas y cualquiera puede comprobar que es auténtica y que nadie cambió el texto.
        </p>
      </section>
      <h2 className="text-xl font-semibold">¿Qué quieres hacer?</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {ROLES.map((r) => (
          <li key={r.id}>
            <Link
              href={r.href}
              onClick={() => setRole(r.id)}
              aria-current={role === r.id ? "true" : undefined}
              className={`block h-full rounded-2xl border bg-card p-4 shadow-sm transition hover:border-brand ${role === r.id ? "border-brand" : "border-line"}`}
            >
              <span className="text-lg font-semibold text-brand">{r.titulo}</span>
              <span className="mt-1 block text-sm text-muted">{r.texto}</span>
              {role === r.id && <span className="mt-2 block text-sm font-medium text-ok">Tu elección actual</span>}
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">No necesitas registrarte ni instalar nada: tu cuenta se crea sola en este dispositivo.</p>
    </>
  );
}
