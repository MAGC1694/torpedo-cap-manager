"use client";

import { useEffect, useState } from "react";

interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
const LATER_KEY = "cap-install-later";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Invitation à installer l'app : grande bannière (accueil) ou bouton compact (page d'équipe).
 *  Invite du navigateur sur Android / Chrome / Edge ; marche à suivre dans Safari sur iPhone. */
export default function InstallButton({ variant = "banner" }: { variant?: "banner" | "compact" }) {
  const [evt, setEvt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);
  const [later, setLater] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    try { setLater(Number(localStorage.getItem(LATER_KEY) ?? 0) > Date.now()); } catch { /* stockage indisponible */ }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallPrompt); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (installed || (!evt && !ios)) return null;
  const install = async () => {
    if (evt) { await evt.prompt(); await evt.userChoice; setEvt(null); } else setHelp((h) => !h);
  };
  const iosHelp = help && (
    <div className="install-help">
      Dans <b>Safari</b> : touche <b>Partager</b> (le carré avec la flèche ↑), puis <b>Sur l&apos;écran d&apos;accueil</b>.
    </div>
  );

  if (variant === "compact") {
    return (
      <span className="install-compact">
        <button className="install-btn" onClick={install}>⬇ Installer l&apos;app</button>
        {iosHelp}
      </span>
    );
  }
  if (later) return null;
  return (
    <section className="install-banner">
      <img src={`${BASE}/app/icone-192.png`} alt="" width={52} height={52} />
      <div className="ib-text">
        <strong>Installe Cap Manager sur ton {ios ? "iPhone" : "appareil"}</strong>
        <span>Une icône sur l&apos;écran d&apos;accueil, l&apos;app en plein écran, toujours à jour.</span>
        {iosHelp}
      </div>
      <div className="ib-actions">
        <button className="install-cta" onClick={install}>⬇ Installer l&apos;app</button>
        <button className="install-later" onClick={() => {
          setLater(true);
          try { localStorage.setItem(LATER_KEY, String(Date.now() + 14 * 864e5)); } catch { /* stockage indisponible */ }
        }}>Plus tard</button>
      </div>
    </section>
  );
}
