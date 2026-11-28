"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Transaction, type PublicKey, type TransactionInstruction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { SignCancelled, UserFacingError, sendTransaction, type SignIntent, type SignerWallet } from "@/lib/avala";
import { AccountContext, type AccountContextValue } from "@/lib/account/context";
import { ensureFunds } from "@/lib/account/funds";
import {
  createLocalAccount, loadAccounts, loadMode, saveAccounts, saveMode, type AccountsState, type LocalAccount, type SignMode,
} from "@/lib/account/store";
import { ConfirmDialog } from "@/components/ConfirmDialog";

const GAS_BUFFER = 6_000_000n; // costo mínimo de guardar los registros de una acción

function keypairWallet(account: LocalAccount): SignerWallet {
  const kp = account.keypair;
  return {
    publicKey: kp.publicKey,
    signTransaction: async (tx) => {
      if (tx instanceof Transaction) tx.partialSign(kp);
      else tx.sign([kp]);
      return tx;
    },
    signAllTransactions: async (txs) => {
      txs.forEach((tx) => (tx instanceof Transaction ? tx.partialSign(kp) : tx.sign([kp])));
      return txs;
    },
  };
}

interface Pending {
  intent: SignIntent;
  resolve: () => void;
  reject: (e: Error) => void;
}

/**
 * Dueño de «quién firma». Por omisión, una cuenta creada sola y guardada en este dispositivo (cuentas de
 * demostración incluidas); opcionalmente Phantom. Debe ir dentro de ConnectionProvider y WalletProvider.
 */
export function AccountProvider({ children }: { children: React.ReactNode }) {
  const { connection } = useConnection();
  const w = useWallet();
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<AccountsState>({ active: null, accounts: [] });
  const [mode, setMode] = useState<SignMode>("local");
  const [preparing, setPreparing] = useState(false);
  const [prepareMessage, setPrepareMessage] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [wantConnect, setWantConnect] = useState(false);
  const stateRef = useRef(state);
  const modeRef = useRef(mode);

  useEffect(() => {
    const s = loadAccounts();
    const m = loadMode();
    stateRef.current = s;
    modeRef.current = m;
    setState(s);
    setMode(m);
    setReady(true);
  }, []);

  const commit = useCallback((next: AccountsState) => {
    stateRef.current = next;
    setState(next);
    saveAccounts(next);
  }, []);
  const changeMode = useCallback((m: SignMode) => {
    modeRef.current = m;
    setMode(m);
    saveMode(m);
  }, []);

  const active = state.accounts.find((a) => a.id === state.active) ?? null;
  const localKey = active?.keypair.publicKey ?? null;
  const localAddress = localKey?.toBase58() ?? null;

  const ensureAccount = useCallback(() => {
    const s = stateRef.current;
    if (s.accounts.length > 0 || modeRef.current === "phantom") return;
    const a = createLocalAccount("Mi cuenta");
    commit({ active: a.id, accounts: [a] });
  }, [commit]);
  const addAccount = useCallback((name: string) => {
    const a = createLocalAccount(name);
    commit({ active: a.id, accounts: [...stateRef.current.accounts, a] });
    changeMode("local");
  }, [commit, changeMode]);
  const switchAccount = useCallback((id: string) => {
    if (stateRef.current.accounts.some((a) => a.id === id)) commit({ ...stateRef.current, active: id });
    changeMode("local");
  }, [commit, changeMode]);

  // Cuenta nueva o cambiada: se le carga SOL de práctica si le falta.
  useEffect(() => {
    if (!ready || mode !== "local" || !localAddress || !localKey) return;
    let alive = true;
    setPreparing(true);
    setPrepareMessage(null);
    ensureFunds(connection, localKey)
      .then((msg) => alive && setPrepareMessage(msg))
      .catch(() => alive && setPrepareMessage(null))
      .finally(() => alive && setPreparing(false));
    return () => {
      alive = false;
    };
    // localKey cambia solo cuando cambia la dirección
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, mode, localAddress, connection]);

  // ---- Phantom (opción secundaria) ----
  const installed = w.wallets.filter((x) => x.readyState === "Installed");
  const { wallet: selected, connected: wConnected, connecting: wConnecting, connect: adapterConnect, select, disconnect: adapterDisconnect } = w;
  useEffect(() => {
    if (!wantConnect || !selected || wConnected || wConnecting) return;
    setWantConnect(false);
    adapterConnect().catch(() => undefined);
  }, [wantConnect, selected, wConnected, wConnecting, adapterConnect]);
  const choosePhantom = useCallback(() => {
    const target = installed.find((x) => x.adapter.name === "Phantom") ?? installed[0];
    if (!target) return;
    changeMode("phantom");
    if (selected?.adapter.name !== target.adapter.name) select(target.adapter.name);
    setWantConnect(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installed.length, selected, select, changeMode]);
  const chooseLocal = useCallback(() => {
    changeMode("local");
    adapterDisconnect().catch(() => undefined);
  }, [changeMode, adapterDisconnect]);

  const phantomWallet = useMemo<SignerWallet | null>(() => {
    if (!w.publicKey || !w.signTransaction || !w.signAllTransactions) return null;
    return { publicKey: w.publicKey, signTransaction: w.signTransaction, signAllTransactions: w.signAllTransactions };
  }, [w.publicKey, w.signTransaction, w.signAllTransactions]);

  // ---- Firmar ----
  const confirm = useCallback(
    (intent: SignIntent) => new Promise<void>((resolve, reject) => setPending({ intent, resolve, reject })),
    [],
  );
  const signAndSend = useCallback(
    async (tx: Transaction | TransactionInstruction[], intent?: SignIntent): Promise<string> => {
      const built = Array.isArray(tx) ? new Transaction().add(...tx) : tx;
      if (modeRef.current === "phantom") {
        if (!phantomWallet) throw new UserFacingError("Primero conecta Phantom, o vuelve a usar la cuenta de este dispositivo.");
        return sendTransaction(connection, phantomWallet, built);
      }
      const account = stateRef.current.accounts.find((a) => a.id === stateRef.current.active);
      if (!account) throw new UserFacingError("Todavía no hay una cuenta lista para firmar. Espera un momento e inténtalo de nuevo.");
      const needed = Number((intent?.lamports ?? 0n) + (intent?.lamports ? GAS_BUFFER : 0n));
      const problem = await ensureFunds(connection, account.keypair.publicKey, needed);
      if (problem) throw new UserFacingError(problem);
      await confirm(intent ?? { title: "Vas a firmar esta acción con tu cuenta." });
      return sendTransaction(connection, keypairWallet(account), built);
    },
    [connection, phantomWallet, confirm],
  );

  const publicKey: PublicKey | null = mode === "phantom" ? w.publicKey : localKey;
  const accounts = useMemo(
    () => state.accounts.map((a) => ({ id: a.id, name: a.name, address: a.keypair.publicKey.toBase58() })),
    [state.accounts],
  );
  const stableKey = useMemo(() => publicKey, [publicKey?.toBase58()]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<AccountContextValue>(
    () => ({
      ready, mode, accounts, activeId: state.active, publicKey: stableKey, preparing, prepareMessage,
      ensureAccount, addAccount, switchAccount, choosePhantom, chooseLocal,
      phantomInstalled: installed.length > 0, phantomConnecting: wConnecting, signAndSend,
    }),
    [ready, mode, accounts, state.active, stableKey, preparing, prepareMessage, ensureAccount, addAccount, switchAccount, choosePhantom, chooseLocal, installed.length, wConnecting, signAndSend],
  );

  return (
    <AccountContext.Provider value={value}>
      {children}
      {pending && (
        <ConfirmDialog
          intent={pending.intent}
          onConfirm={() => { pending.resolve(); setPending(null); }}
          onCancel={() => { pending.reject(new SignCancelled()); setPending(null); }}
        />
      )}
    </AccountContext.Provider>
  );
}
