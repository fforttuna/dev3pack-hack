"use client";

import { useCallback, useState } from "react";
import { SignCancelled, translateError } from "@/lib/avala";

export interface ActionState {
  loading: boolean;
  error: string | null;
  signature: string | null;
  note: string | null;
}

/** Envuelve una acción que firma: estado de carga, éxito (con firma) y error ya traducido. */
export function useAction() {
  const [state, setState] = useState<ActionState>({ loading: false, error: null, signature: null, note: null });
  const run = useCallback(async (fn: () => Promise<{ signature: string; note?: string } | string>) => {
    setState({ loading: true, error: null, signature: null, note: null });
    try {
      const r = await fn();
      const signature = typeof r === "string" ? r : r.signature;
      const note = typeof r === "string" ? null : (r.note ?? null);
      setState({ loading: false, error: null, signature, note });
      return true;
    } catch (e) {
      if (e instanceof SignCancelled) {
        setState({ loading: false, error: null, signature: null, note: null });
        return false;
      }
      setState({ loading: false, error: translateError(e).message, signature: null, note: null });
      return false;
    }
  }, []);
  const reset = useCallback(() => setState({ loading: false, error: null, signature: null, note: null }), []);
  return { ...state, run, reset };
}
