import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Torpedo — Gestion du plafond",
  description: "Plafond salarial, projections et simulateur — ligue Anti-Byfield 2.0",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
