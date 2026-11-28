"use client";
import "@/lib/polyfills";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { RPC_URL } from "@/lib/avala";
import { AccountProvider } from "@/components/AccountProvider";

// Phantom y otras billeteras compatibles se detectan solas (Wallet Standard): no hace falta listarlas.
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ConnectionProvider endpoint={RPC_URL} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={[]} autoConnect>
        <AccountProvider>{children}</AccountProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
