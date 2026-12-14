"use client";

import { useEffect } from "react";

/** Enregistre le service worker : l'application devient installable (écran d'accueil, bureau). */
export default function AppShell() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => { /* hors ligne ou refusé */ });
  }, []);
  return null;
}
