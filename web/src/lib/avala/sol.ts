// Conversión SOL <-> lamports sin números decimales de coma flotante.
export const LAMPORTS_PER_SOL_BIG = 1_000_000_000n;

/** «0,25» o «0.25» -> lamports. Devuelve null si el texto no es un monto válido (máx. 9 decimales). */
export function solToLamports(input: string): bigint | null {
  const t = input.trim().replace(",", ".");
  if (!/^\d+(\.\d{1,9})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return BigInt(whole) * LAMPORTS_PER_SOL_BIG + BigInt(frac.padEnd(9, "0"));
}

/** lamports -> texto en SOL sin ceros de más, con coma decimal. 10_000_000n -> «0,01». */
export function lamportsToSol(lamports: bigint | number): string {
  const v = BigInt(lamports);
  const whole = v / LAMPORTS_PER_SOL_BIG;
  const frac = (v % LAMPORTS_PER_SOL_BIG).toString().padStart(9, "0").replace(/0+$/, "");
  return frac ? `${whole},${frac}` : `${whole}`;
}
