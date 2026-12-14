import "./globals.css";
import type { Metadata, Viewport } from "next";
import AppShell from "@/components/AppShell";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const metadata: Metadata = {
  title: "Cap Manager — Anti-Byfield 2.0",
  description: "Plafond salarial, projections, Planner et agents libres — ligue Anti-Byfield 2.0",
  manifest: `${BASE}/manifest.webmanifest`,
  icons: {
    icon: [{ url: `${BASE}/app/favicon-64.png`, sizes: "64x64", type: "image/png" }],
    apple: [{ url: `${BASE}/app/apple-touch-icon.png`, sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: "Cap Manager", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0e1116",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body>
        <AppShell />
        {children}
      </body>
    </html>
  );
}
