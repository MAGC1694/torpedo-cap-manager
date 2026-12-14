import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cap Manager — Anti-Byfield 2.0",
  description: "Plafond salarial, projections, Planner et agents libres — ligue Anti-Byfield 2.0",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
