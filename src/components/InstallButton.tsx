"use client";

import { useEffect, useState } from "react";

interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Bouton « Installer l'app » : invite du navigateur (Android, Chrome, Edge) ou marche à suivre sur iPhone. */
export default function InstallButton() {
  const [evt, setEvt] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallPrompt); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (installed || (!evt && !ios)) return null;
  return (
    <span className="install">
      <button className="install-btn" onClick={async () => {
        if (evt) { await evt.prompt(); await evt.userChoice; setEvt(null); } else setHelp((h) => !h);
      }}>⬇ Installer l&apos;app</button>
      {help && (
        <span className="install-help">
          Dans Safari : touche <b>Partager</b> (le carré avec la flèche), puis <b>Sur l&apos;écran d&apos;accueil</b>.
        </span>
      )}
    </span>
  );
}
