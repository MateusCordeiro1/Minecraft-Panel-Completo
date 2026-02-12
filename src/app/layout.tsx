import type { Metadata } from "next";
import { Inter, Oxanium } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const oxanium = Oxanium({ subsets: ["latin"], weight: ["400", "600", "700"], variable: "--font-oxanium" });

export const metadata: Metadata = {
  title: "Painel Gamer — Minecraft Host (Preto & Vermelho)",
  description: "Painel moderno estilo gamer (preto e vermelho) para gerenciamento de servidor Minecraft: console com chat de comandos e gerenciador de arquivos (mock frontend).",
  viewport: "width=device-width, initial-scale=1.0",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.variable} ${oxanium.variable}`}>
        {children}
      </body>
    </html>
  );
}
