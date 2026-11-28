import { explorerUrl, type Verification } from "@/lib/avala";
import { isRecognizedNetwork } from "@/lib/avala/recognized";
import { Card, Notice, StatusBadge, fmtDate, fmtDay } from "@/components/ui";

/** Sello de una constancia verificada: huella, estado, quién firmó, red, y tours confirmados. */
export function Seal({ v, address, badLink = false, heading = true }: { v: Verification; address: string; badLink?: boolean; heading?: boolean }) {
  const r = v.record;
  if (!r) return null;
  const n = r.touristConfirmations;
  return (
    <>
      {heading && <h1 className="text-2xl font-bold">Verificación de constancia</h1>}

      {v.textCheck === "matches" && <Notice kind="ok"><strong>El texto coincide</strong> con lo que firmó la operadora. Nadie lo cambió.</Notice>}
      {v.textCheck === "tampered" && <Notice kind="bad"><strong>El texto fue alterado.</strong> No coincide con lo que la operadora firmó, así que no lo mostramos. No confíes en esta copia.</Notice>}
      {v.textCheck === "no-text" && <Notice kind="info">{badLink ? "El enlace trae el texto dañado, así que solo mostramos el sello. " : "Este enlace no trae el texto, así que mostramos solo el sello. "}Para comprobar el texto, usa el enlace completo que te dio la trabajadora.</Notice>}

      {r.status === "revoked" && <Notice kind="bad"><strong>Esta constancia fue revocada</strong> el {fmtDate(r.revokedAt)} por la operadora que la firmó.</Notice>}
      {v.operator && !v.operator.active && <Notice kind="warn">La operadora que firmó <strong>ya no está activa</strong> en la red. Lo que firmó antes sigue visible.</Notice>}

      {v.text && (
        <Card title={`${v.text.trabajadora} · ${v.text.rol}`}>
          <p className="text-sm text-muted">{fmtDay(v.text.desde)} a {fmtDay(v.text.hasta)}</p>
          <p className="mt-2">{v.text.descripcion}</p>
        </Card>
      )}

      <Card title="Sello">
        <dl className="grid gap-x-4 gap-y-2 text-sm [grid-template-columns:auto_1fr]">
          <dt className="text-muted">Estado</dt><dd><StatusBadge status={r.status} /></dd>
          <dt className="text-muted">Firmada por</dt><dd>{v.operator?.name ?? "Operadora desconocida"}</dd>
          <dt className="text-muted">Red que la respalda</dt><dd><NetworkMark network={v.network} /></dd>
          <dt className="text-muted">Operadora activa</dt><dd>{v.operator ? (v.operator.active ? "Sí" : "No") : "—"}</dd>
          <dt className="text-muted">Emitida</dt><dd>{fmtDate(r.issuedAt)}</dd>
          <dt className="text-muted">Aceptada</dt><dd>{r.acceptedAt ? fmtDate(r.acceptedAt) : "Todavía no"}</dd>
          <dt className="text-muted">Tours confirmados</dt>
          <dd>
            <strong>{n} {n === 1 ? "tour confirmado" : "tours confirmados"} con garantía pagada</strong>
            <span className="mt-1 block text-muted">Cada uno corresponde a una reserva en la que una persona dejó una garantía y confirmó el tour. No mide la calidad del servicio.</span>
          </dd>
        </dl>
        <a className="mt-3 inline-block text-sm underline" href={explorerUrl("address", address)} target="_blank" rel="noreferrer">Ver el registro en el explorador de Solana</a>
      </Card>
    </>
  );
}

/** Nombre de la red con su marca: el nombre es texto libre, así que solo la lista de Avala lo respalda. */
export function NetworkMark({ network }: { network?: Verification["network"] }) {
  if (!network) return <>Red desconocida</>;
  if (isRecognizedNetwork(network.address)) {
    return (
      <>
        {network.name} <span className="font-semibold text-green-700">✓ Red reconocida por Avala</span>
      </>
    );
  }
  return (
    <>
      «{network.name}» <span className="text-muted">Red no reconocida por Avala</span>
      <span className="mt-1 block text-muted">Cualquiera puede crear una red con este nombre. Confirma con la operadora.</span>
    </>
  );
}
