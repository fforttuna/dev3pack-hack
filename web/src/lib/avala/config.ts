// Configuración pública (variables NEXT_PUBLIC_*). Next las reemplaza al compilar,
// por eso se leen con el nombre completo y no con process.env[nombre].
export const RPC_URL = process.env.NEXT_PUBLIC_RPC_URL || "https://api.devnet.solana.com";
export const PROGRAM_ID_STRING =
  process.env.NEXT_PUBLIC_PROGRAM_ID || "GRsULcg9bmZWcTiubKwP8GxdQFm1J2Ny7TXrpGratwd8";
export const CLUSTER = process.env.NEXT_PUBLIC_CLUSTER || "devnet";

export function clusterLabel(cluster: string = CLUSTER): string {
  if (cluster === "mainnet-beta") return "red principal";
  if (cluster === "devnet") return "red de prueba";
  return "red local de pruebas";
}

/** Enlace al explorador de Solana para una transacción o una cuenta. */
export function explorerUrl(kind: "tx" | "address", id: string, cluster: string = CLUSTER, rpcUrl: string = RPC_URL): string {
  const base = `https://explorer.solana.com/${kind}/${id}`;
  if (cluster === "mainnet-beta") return base;
  if (cluster === "devnet") return `${base}?cluster=devnet`;
  return `${base}?cluster=custom&customUrl=${encodeURIComponent(rpcUrl)}`;
}
