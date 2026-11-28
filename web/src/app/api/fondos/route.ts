import { NextResponse } from "next/server";
import { Connection } from "@solana/web3.js";
import { FundError, assertTestNetwork, fundAddress, loadFunder, parseAddress } from "@/lib/server/funder";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, error: string, code?: string) => NextResponse.json({ ok: false, error, ...(code ? { code } : {}) }, { status });

/** Carga SOL de práctica a una cuenta nueva (solo red de prueba). Ver topes y límites en lib/server/funder.ts. */
export async function POST(request: Request): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail(400, "La solicitud no es válida.");
  }
  const target = parseAddress((body as { address?: unknown } | null)?.address);
  if (!target) return fail(400, "La dirección de la cuenta no es válida.");

  const funder = loadFunder();
  if (!funder) return fail(503, "La carga de saldo de práctica no está configurada en este servidor.");

  const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
  const cluster = process.env.NEXT_PUBLIC_CLUSTER || "devnet";
  const connection = new Connection(rpcUrl, "confirmed");
  try {
    await assertTestNetwork(connection, rpcUrl, cluster);
    const out = await fundAddress(connection, funder, target);
    return NextResponse.json({ ok: true, funded: out.funded, balance: out.balance, signature: out.signature });
  } catch (e) {
    if (e instanceof FundError) return fail(e.status, e.message, e.code);
    return fail(502, "No pudimos preparar tu cuenta ahora. Inténtalo de nuevo en un momento.");
  }
}
