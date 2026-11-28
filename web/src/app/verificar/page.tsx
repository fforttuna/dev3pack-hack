"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, Field } from "@/components/ui";

/** Acepta una dirección de constancia o un enlace de verificación completo. */
export default function VerificarEntrada() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <h1 className="text-2xl font-bold">Verificar una constancia</h1>
      <Card>
        <p className="mb-3 text-sm text-muted">No necesitas cuenta. Pega el enlace que te compartieron, o escanea su código QR con la cámara.</p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const v = value.trim();
            const m = v.match(/\/verificar\/([1-9A-HJ-NP-Za-km-z]{32,44})(#.*)?$/);
            if (m) return router.push(`/verificar/${m[1]}${m[2] ?? ""}`);
            if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return router.push(`/verificar/${v}`);
            setError("No reconocemos ese enlace. Pégalo completo.");
          }}
        >
          <Field label="Enlace o dirección de la constancia" value={value} onChange={(e) => setValue(e.target.value)} required />
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <Button type="submit">Verificar</Button>
        </form>
      </Card>
    </>
  );
}
