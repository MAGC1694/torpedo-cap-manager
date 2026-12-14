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
  const [android, setAndroid] = useState(false);
  const [inApp, setInApp] = useState(false);
  const [installed, setInstalled] = useState(true);
  const [help, setHelp] = useState(false);
  const [later, setLater] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches
      || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const ua = navigator.userAgent;
    setIos(/iphone|ipad|ipod/i.test(ua));
    setAndroid(/android/i.test(ua));
    // Navigateurs intégrés (Messenger, Facebook, Instagram…) : impossible d'installer sans passer par le vrai navigateur
    setInApp(/FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\/|wv\)/i.test(ua));
    try { setLater(Number(localStorage.getItem(LATER_KEY) ?? 0) > Date.now()); } catch { /* stockage indisponible */ }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as InstallPrompt); };
    const onInstalled = () => { setInstalled(true); setEvt(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  if (installed) return null;
  const install = async () => {
    if (evt) { await evt.prompt(); await evt.userChoice; setEvt(null); } else setHelp((h) => !h);
  };
  // Marche à suivre quand le navigateur n'offre pas d'invite d'installation
  const steps = inApp
    ? (ios
      ? <>Tu es dans le navigateur de Messenger. Touche <b>⋯</b> en haut à droite, puis <b>Ouvrir dans Safari</b>. Dans Safari : <b>Partager ↑</b>, puis <b>Sur l&apos;écran d&apos;accueil</b>.</>
      : <>Tu es dans le navigateur de Messenger. Touche <b>⋯</b> en haut à droite, puis <b>Ouvrir dans Chrome</b> (ou « Ouvrir dans le navigateur »). Dans Chrome, touche <b>Installer l&apos;app</b>.</>)
    : ios
      ? <>Dans <b>Safari</b> : touche <b>Partager</b> (le carré avec la flèche ↑), puis <b>Sur l&apos;écran d&apos;accueil</b>.</>
      : android
        ? <>Dans <b>Chrome</b> : touche le menu <b>⋮</b> en haut à droite, puis <b>Installer l&apos;application</b> (ou « Ajouter à l&apos;écran d&apos;accueil »).</>
        : <>Dans <b>Chrome</b> ou <b>Edge</b> : clique l&apos;icône d&apos;installation à droite de la barre d&apos;adresse, ou le menu <b>⋮</b> → <b>Installer Cap Manager</b>.</>;
  const iosHelp = (help || (inApp && variant === "banner")) && <div className="install-help">{steps}</div>;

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
        <strong>Installe Cap Manager sur ton {ios ? "iPhone" : android ? "téléphone" : "ordinateur"}</strong>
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
