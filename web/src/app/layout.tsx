import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { APP_NAME, APP_TAGLINE } from "@/lib/avala";

export const metadata: Metadata = { title: `${APP_NAME} · constancias de experiencia en turismo`, description: APP_TAGLINE };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded focus:bg-white focus:p-2">
          Saltar al contenido
        </a>
        <Providers>
          <Header />
          <main id="contenido" className="mx-auto max-w-3xl space-y-4 px-4 py-6">
            {children}
          </main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
