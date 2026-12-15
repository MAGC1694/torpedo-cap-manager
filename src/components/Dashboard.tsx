"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import changelogJson from "@/data/changelog.json";
import { freeAgents } from "@/lib/data";
import {
  CONTRACTS, CONTRACTS_DATE, FX, league, parseRoute, PLAYERS_BY_TEAM, Route, routeHash, syncedLabel, TEAMS,
} from "@/lib/store";
import Home from "./Home";
import FreeAgents from "./FreeAgents";
import TeamLogo from "./TeamLogo";
import InstallButton from "./InstallButton";
import {
  alerts, capHitFor, counts, fmtM, League, Player, Pos, projectedStatus, projection,
  presentIn, rosterChecks, Status, STATUS_LABEL,
} from "@/lib/cap";
import {
  applyScenario, changeCount, decodePlan, withMove, emptyScenario, encodePlan, migrateScenario, parseMoney, predictAllExpiring, Scenario,
} from "@/lib/scenario";

const STATUSES: Status[] = ["ACTIVE", "IR", "MINORS"];
const money = (n: number) => `${n < 0 ? "−" : ""}${Math.round(Math.abs(n)).toLocaleString("fr-CA")} $`;

interface Section {
  key: string; title: string; target: Status; filter: (p: Player, st: Status) => boolean;
  counted: boolean; note?: string; max?: (l: League) => number;
}
const SECTIONS: Section[] = [
  { key: "F", title: "Attaquants", target: "ACTIVE", filter: (p, st) => p.pos === "F" && st === "ACTIVE", counted: true },
  { key: "D", title: "Défenseurs", target: "ACTIVE", filter: (p, st) => p.pos === "D" && st === "ACTIVE", counted: true },
  { key: "G", title: "Gardiens", target: "ACTIVE", filter: (p, st) => p.pos === "G" && st === "ACTIVE", counted: true },
  { key: "IR", title: "IR", target: "IR", filter: (_p, st) => st === "IR", counted: false, note: "hors plafond tant qu'ils sont sur l'IR", max: (l) => l.rules.roster.maxIR },
  { key: "MIN", title: "Minor spot", target: "MINORS", filter: (_p, st) => st === "MINORS", counted: false, note: "hors plafond · ≤ 165 PJ (≤ 125 gardiens)", max: (l) => l.rules.roster.maxMinors },
];
const SEASONS = league.seasons.map((x) => x.id);
const ALL_LEAGUE = [
  ...TEAMS.flatMap((t) => PLAYERS_BY_TEAM[t.id].map((p) => ({ ...p, fromTeam: t.name, fromTeamId: t.id }))),
  ...freeAgents(FX, CONTRACTS, league).map((p) => ({ ...p, fromTeam: `Agent libre (${p.nhlTeam})`, fromTeamId: "FA" })),
];
/** Montant : complet sur ordinateur, en M$ sur téléphone. */
const Money = ({ v }: { v: number }) => <><span className="m-full">{money(v)}</span><span className="m-short">{short(v)}</span></>;
const short = (n: number) => (n / 1e6).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface PlannerState { mode: "real" | "planner"; teamId: string; scenarios: Scenario[]; activeId: string }
const STORAGE_KEY = "torpedo-planner-v5";
const OLD_KEYS = ["torpedo-planner-v4"];
const newScenario = (teamId: string, n: number) => emptyScenario(teamId, `Scénario ${n}`);
const INITIAL = (): PlannerState => ({ mode: "real", teamId: "", scenarios: [], activeId: "" });

function loadState(): PlannerState {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    for (const k of OLD_KEYS) if (!raw) raw = localStorage.getItem(k);
    if (!raw) return INITIAL();
    const st = JSON.parse(raw) as PlannerState;
    if (!st.scenarios?.length) return INITIAL();
    const scenarios = st.scenarios.map((x) => migrateScenario(x as unknown as Record<string, unknown>, league.currentSeason));
    return { mode: st.mode === "planner" ? "planner" : "real", teamId: "", scenarios, activeId: st.activeId ?? "" };
  } catch {
    return INITIAL();
  }
}

/** Application : page de choix d'équipe, puis l'équipe (onglets Effectif / Agents libres). L'adresse (#/…) suit la navigation. */
export default function App() {
  const [route, setRoute] = useState<Route>({ view: "home" });
  useEffect(() => {
    const sync = () => { setRoute(parseRoute(window.location.hash)); window.scrollTo(0, 0); };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const go = (r: Route) => { window.location.hash = routeHash(r); };
  if (route.view === "home") return <Home onPick={(id) => go({ view: "team", teamId: id, tab: "roster" })} />;
  return <TeamView teamId={route.teamId} tab={route.tab} go={go} />;
}

function TeamView({ teamId, tab, go }: { teamId: string; tab: "roster" | "fa"; go: (r: Route) => void }) {
  const [state, setState] = useState<PlannerState>(INITIAL);
  const [loaded, setLoaded] = useState(false);
  const [viewSeason, setViewSeason] = useState(league.currentSeason); // saison planifiée (Planner)
  const [dragId, setDragId] = useState<string | null>(null);         // joueur saisi (glisser ou toucher)
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [share, setShare] = useState<{ url: string; copied: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const st = loadState();
    // Scénario reçu par lien (#/equipe/<id>?plan=…) : on l'ajoute (ou le met à jour) puis on nettoie l'adresse
    const m = window.location.hash.match(/[?&]plan=([A-Za-z0-9_-]+)/);
    if (!m) { setState(st); setLoaded(true); return; }
    decodePlan(m[1], league.currentSeason).then((imp) => {
      history.replaceState(null, "", window.location.pathname + window.location.search + window.location.hash.replace(/\?.*$/, ""));
      if (!imp || imp.teamId !== teamId) { setState(st); setNotice("Ce lien de scénario est invalide."); setLoaded(true); return; }
      const exists = st.scenarios.some((x) => x.id === imp.id);
      setState({ ...st, mode: "planner", scenarios: exists ? st.scenarios.map((x) => (x.id === imp.id ? imp : x)) : [...st.scenarios, imp], activeId: imp.id });
      setNotice(`Scénario « ${imp.name} » ${exists ? "mis à jour" : "ajouté"} depuis le lien.`);
      setLoaded(true);
    });
  }, [teamId]);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* stockage indisponible */ }
  }, [state, loaded]);

  const planner = state.mode === "planner";
  const team = TEAMS.find((t) => t.id === teamId)!;
  const BASE = PLAYERS_BY_TEAM[teamId];
  const teamScenarios = state.scenarios.filter((x) => x.teamId === teamId);
  const sc = teamScenarios.find((x) => x.id === state.activeId) ?? teamScenarios[0] ?? newScenario(teamId, 1);
  const setSc = (fn: (s: Scenario) => Scenario) =>
    setState((st) => {
      const exists = st.scenarios.some((x) => x.id === sc.id);
      const list = exists ? st.scenarios.map((x) => (x.id === sc.id ? fn(x) : x)) : [...st.scenarios, fn(sc)];
      return { ...st, scenarios: list, activeId: sc.id };
    });

  const players = useMemo<Player[]>(() => (planner ? applyScenario(BASE, sc, league) : BASE), [planner, sc, BASE]);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);

  const proj = useMemo(() => projection(players, league), [players]);
  const baseProj = useMemo(() => projection(BASE, league), [BASE]);
  const checks = useMemo(() => rosterChecks(players, league), [players]);
  const alertList = useMemo(() => alerts(players, league), [players]);
  const cur = proj[0];
  const modified = changeCount(sc);
  const setMode = (mode: PlannerState["mode"]) => setState((st) => ({ ...st, mode }));
  const addScenario = () => setState((st) => {
    const n = newScenario(teamId, teamScenarios.length + 1);
    return { ...st, scenarios: [...st.scenarios, n], activeId: n.id };
  });
  const renameScenario = () => {
    const name = window.prompt("Nom du scénario", sc.name);
    if (name?.trim()) setSc((s) => ({ ...s, name: name.trim() }));
  };
  const deleteScenario = () => setState((st) => {
    const rest = st.scenarios.filter((x) => x.id !== sc.id);
    const mine = rest.filter((x) => x.teamId === teamId);
    return { ...st, scenarios: rest, activeId: mine[0]?.id ?? "" };
  });
  const setTeam = (id: string) => go({ view: "team", teamId: id, tab });

  const isSigning = (id: string) => sc.signings.some((p) => p.id === id);
  const setMove = (id: string, status: Status, from: string) =>
    setSc((s) => {
      const orig = BASE.find((p) => p.id === id) ?? s.signings.find((p) => p.id === id);
      return orig ? withMove(s, orig, status, from, league) : s;
    });
  const dropOn = (sec: Section) => {
    if (!dragId) return;
    const p = players.find((x) => x.id === dragId);
    if (p && projectedStatus(p, viewSeason, league.currentSeason) !== sec.target) setMove(dragId, sec.target, viewSeason);
    setDragId(null); setDropKey(null);
  };
  const [ghost, setGhost] = useState<{ x: number; y: number; name: string } | null>(null);
  const startDrag = (e: React.PointerEvent, p: Player) => {
    e.preventDefault();
    const x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    let lastY = y0;
    // Défilement automatique quand on approche du haut ou du bas de l'écran
    const timer = window.setInterval(() => {
      if (!moved) return;
      const edge = 70;
      if (lastY < edge) window.scrollBy(0, -18);
      else if (lastY > window.innerHeight - edge) window.scrollBy(0, 18);
    }, 16);
    const secAt = (x: number, y: number) =>
      (document.elementFromPoint(x, y)?.closest("tbody[data-sec]") as HTMLElement | null)?.dataset.sec ?? null;
    const onMove = (ev: PointerEvent) => {
      lastY = ev.clientY;
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      if (!moved) { moved = true; setDragId(p.id); }
      setGhost({ x: ev.clientX, y: ev.clientY, name: p.name });
      setDropKey(secAt(ev.clientX, ev.clientY));
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.clearInterval(timer);
      setGhost(null);
      if (!moved) { setDragId((d) => (d === p.id ? null : p.id)); return; } // simple toucher : mode « choisir la section »
      const key = secAt(ev.clientX, ev.clientY);
      const sec = SECTIONS.find((x) => x.key === key);
      if (sec && projectedStatus(players.find((x) => x.id === p.id) ?? p, viewSeason, league.currentSeason) !== sec.target) {
        setMove(p.id, sec.target, viewSeason);
      }
      setDragId(null); setDropKey(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const saveScenario = async () => {
    const code = await encodePlan(sc);
    setSc((x) => x); // s'assure que le scénario existe dans la liste
    const url = `${window.location.origin}${window.location.pathname}#/equipe/${teamId}?plan=${code}`;
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch { /* copie refusée : le lien reste affiché */ }
    setShare({ url, copied });
  };
  const clearMove = (id: string, from?: string) => setSc((s) => {
    const moves = { ...s.moves };
    const left = from ? (moves[id] ?? []).filter((m) => m.from !== from) : [];
    if (left.length) moves[id] = left; else delete moves[id];
    return { ...s, moves };
  });
  const setSalary = (id: string, season: string, v: number | null) =>
    setSc((s) => {
      const e = { ...(s.salaryEdits[id] ?? {}) };
      if (v === null) delete e[season]; else e[season] = v;
      const salaryEdits = { ...s.salaryEdits, [id]: e };
      if (!Object.keys(e).length) delete salaryEdits[id];
      return { ...s, salaryEdits };
    });
  const setExtension = (id: string, ext: { capHit: number; years: number } | null) =>
    setSc((s) => {
      const extensions = { ...s.extensions };
      if (ext) extensions[id] = ext; else delete extensions[id];
      return { ...s, extensions };
    });
  const resetPlayer = (id: string) =>
    setSc((s) => {
      const moves = { ...s.moves }; delete moves[id];
      const salaryEdits = { ...s.salaryEdits }; delete salaryEdits[id];
      const extensions = { ...s.extensions }; delete extensions[id];
      return { ...s, moves, salaryEdits, extensions };
    });
  const release = (id: string) => {
    setOpenRow(null);
    setSc((s) => isSigning(id)
      ? { ...s, signings: s.signings.filter((p) => p.id !== id) }
      : { ...s, released: [...s.released, id] });
  };
  const predictAll = () => setSc((s) => ({ ...s, extensions: predictAllExpiring(applyScenario(BASE, { ...s, extensions: {} }, league), s, league) }));
  const playerChanged = (id: string) => !!(sc.moves[id]?.length || sc.salaryEdits[id] || sc.extensions[id]) || isSigning(id);
  const cols = 7 + league.seasons.length;

  return (
    <main className="wrap">
      <div className="nav-row">
        <button className="back" onClick={() => go({ view: "home" })}>← Toutes les équipes</button>
        <InstallButton variant="compact" />
        <label className="switch">
          <span className="muted small">Changer d&apos;équipe</span>
          <select value={teamId} onChange={(e) => setTeam(e.target.value)}>
            {TEAMS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>
      <header className="top">
        <div className="th-main">
          <TeamLogo name={team.name} logo={team.logo} size={72} />
          <div>
            <div className="eyebrow">{league.name} · Fantrax</div>
            <h1>{team.name}{planner && <span className="h1-tag">{sc.name}</span>}</h1>
            <div className="muted small">
              Alignements : Fantrax, {syncedLabel} · Contrats : PuckPedia, {CONTRACTS_DATE} · saison {league.currentSeason}
              {team.capUsed != null && team.capUsed !== baseProj[0].total && (
                <span className="neg"> · écart avec Fantrax : {fmtM(team.capUsed - baseProj[0].total)}</span>
              )}
            </div>
          </div>
        </div>
        <div className="modes" role="tablist">
          <button className={!planner ? "on" : ""} onClick={() => setMode("real")}>Réel · Fantrax</button>
          <button className={planner ? "on planner" : ""} onClick={() => setMode("planner")}>Planner</button>
        </div>
      </header>
      <nav className="tabs">
        <button className={tab === "roster" ? "on" : ""} onClick={() => go({ view: "team", teamId, tab: "roster" })}>Effectif et contrats</button>
        <button className={tab === "fa" ? "on" : ""} onClick={() => go({ view: "team", teamId, tab: "fa" })}>Agents libres</button>
      </nav>

      {planner && (
        <div className="planner-bar">
          <div>
            <strong>Mode Planner</strong>
            <span className="muted hm-inline"> — les changements restent dans le scénario et ne touchent jamais l'alignement réel.</span>
            <span className="muted m-only"> — sans effet sur le réel</span>
          </div>
          <div className="planner-actions">
            <select value={sc.id} onChange={(e) => setState((st) => ({ ...st, activeId: e.target.value }))}>
              {(teamScenarios.length ? teamScenarios : [sc]).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <span className="muted small">{modified} changement{modified > 1 ? "s" : ""}</span>
            <button className="save-btn" onClick={saveScenario} title="Lien pour retrouver ce scénario sur un autre appareil ou le partager">💾 Enregistrer</button>
            <button onClick={addScenario}>+ Nouveau</button>
            <button onClick={renameScenario}>Renommer</button>
            <button onClick={predictAll} title="Renouvelle chaque contrat à échéance au même salaire, jusqu'en 2030-31">Prédire les échéances</button>
            <button onClick={() => setSc((s) => ({ ...emptyScenario(s.teamId, s.name), id: s.id }))} disabled={!modified}>Vider</button>
            <button onClick={deleteScenario} className="danger">Supprimer</button>
          </div>
        </div>
      )}

      {planner && tab === "roster" && (
        <div className="plan-season">
          <span>Saison planifiée</span>
          <div className="seg">
            {league.seasons.map((x) => (
              <button key={x.id} className={viewSeason === x.id ? "on" : ""} onClick={() => setViewSeason(x.id)}>{x.id.slice(2)}</button>
            ))}
          </div>
          <span className="muted small">
            {dragId
              ? <>Touche la section où placer <b>{players.find((p) => p.id === dragId)?.name}</b> · <button className="link" onClick={() => setDragId(null)}>annuler</button></>
              : <>Glisse un joueur (ou touche ⠿) vers Effectif, IR ou Minor spot : le mouvement s&apos;applique dès {viewSeason}.</>}
          </span>
        </div>
      )}
      {notice && <div className="notice" onClick={() => setNotice(null)}>{notice} <span className="muted">✕</span></div>}

      {tab === "fa" ? (
        <FreeAgents existing={players.map((p) => p.id)}
          onAdd={(p) => { setMode("planner"); setSc((x) => ({ ...x, signings: [...x.signings.filter((y) => y.id !== p.id), p] })); }} />
      ) : (
      <>
      <section className="kpis">
        <Kpi label="Masse salariale" value={fmtM(cur.total)} sub={`plafond ${fmtM(cur.season.cap)}`}
          delta={planner ? cur.total - baseProj[0].total : undefined} />
        <Kpi label="Espace sous le plafond" value={fmtM(cur.space)} tone={cur.space < 0 ? "bad" : cur.space < 5e6 ? "warn" : "good"}
          delta={planner ? cur.space - baseProj[0].space : undefined} upIsGood />
        <Kpi label="Plancher" value={fmtM(cur.floor)} sub={cur.total >= cur.floor ? "respecté" : "NON respecté"}
          tone={cur.total >= cur.floor ? undefined : "bad"} />
        {(["F", "D", "G"] as Pos[]).map((pos) => (
          <Kpi key={pos} label={pos === "F" ? "Attaquants" : pos === "D" ? "Défenseurs" : "Gardiens"} small
            value={String(players.filter((p) => p.pos === pos && p.status === "ACTIVE" && presentIn(p, league.currentSeason)).length)} />
        ))}
        {checks.map((c) => (
          <Kpi key={c.label} label={c.label} value={`${c.value}${c.max !== undefined ? ` / ${c.max}` : ""}`}
            tone={c.ok ? undefined : "bad"} small />
        ))}
      </section>

      {alertList.length > 0 && (
        <section className="card">
          <h2>Alertes</h2>
          <ul className="alerts">
            {alertList.map((a, i) => (
              <li key={i} className={`alert ${a.level}`}>
                <strong>{a.title}</strong>
                {a.detail && <span>{a.detail}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2>Projection sur 5 ans</h2>
        <p className="muted small">
          Hypothèses : les joueurs à l'IR reviennent dans l'effectif les saisons suivantes ; le minor spot ne compte pas.
          Les contrats de durée inconnue ne sont <em>pas</em> comptés au-delà de cette saison (signalés par « ? »).
        </p>
        <div className="proj">
          {proj.map((s) => {
            const pct = Math.min(100, (s.total / s.season.cap) * 100);
            return (
              <div key={s.season.id} className="proj-col">
                <div className="proj-season">{s.season.id}</div>
                <div className="bar"><div className={`fill ${s.space < 0 ? "over" : ""}`} style={{ height: `${pct}%` }} /></div>
                <div className={`proj-space ${s.space < 0 ? "neg" : ""}`}>{fmtM(s.space)}</div>
                <div className="muted small">{short(s.total)} / {short(s.season.cap)} M$</div>
                {planner && (() => {
                  const d = s.space - (baseProj.find((b) => b.season.id === s.season.id)?.space ?? s.space);
                  return d ? <div className={`small ${d > 0 ? "pos" : "neg"}`}>{d > 0 ? "+" : ""}{fmtM(d)} vs réel</div> : null;
                })()}
                {s.unknownCount > 0 && (
                  <div className="unknown small" title={s.unknownNames.join(", ")}>
                    + {s.unknownCount} contrat{s.unknownCount > 1 ? "s" : ""} ?<br />
                    <span className="muted">si reconduits : </span>
                    <span className={s.space - s.unknownAtCurrent < 0 ? "neg" : ""}>{fmtM(s.space - s.unknownAtCurrent)}</span>
                  </div>
                )}
                <div className="muted tiny">plafond : {s.season.capSource}</div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2>Effectif et contrats</h2>
        <p className="muted small">{planner
          ? "Planner : clique sur n'importe quel montant pour le modifier, sur une case RFA / UFA pour prédire le prochain contrat, ou sur « ⋯ » pour déplacer (effectif, IR, minor spot) ou libérer un joueur. Le formulaire du bas ajoute des joueurs."
          : "Alignement réel, tel que dans Fantrax. Passe en mode Planner pour créer des scénarios."}</p>
        <div className="table-wrap">
          <table className="roster">
            <thead>
              <tr>
                <th className="hm">#</th><th className="left sticky-col">Nom</th><th className="left hm">Prénom</th><th className="hm">Pos</th><th className="hm">LNH</th><th className="hm">Âge</th>
                {league.seasons.map((s) => <th key={s.id} className={planner && s.id === viewSeason ? "planned" : ""}>{s.id.slice(2)}</th>)}
                <th />
              </tr>
            </thead>
            {SECTIONS.map((sec) => {
              const stOf = (p: Player) => (planner ? projectedStatus(p, viewSeason, league.currentSeason) : p.status);
              const rows = players.filter((p) => sec.filter(p, stOf(p)))
                .sort((a, b) => (b.contract.years[0]?.capHit ?? 0) - (a.contract.years[0]?.capHit ?? 0));
              const max = sec.max?.(league);
              return (
                <tbody key={sec.key} data-sec={sec.key} className={`sec sec-${sec.key} ${dragId ? "dropzone" : ""} ${dropKey === sec.key ? "drop-over" : ""}`}>
                  <tr className="group">
                    <td colSpan={7 + league.seasons.length}>
                      {sec.title} <span className="count">{rows.length}{max ? ` / ${max}` : ""}</span>
                      {sec.note && <span className="sec-note">{sec.note}</span>}
                      {planner && dragId && (
                        <button className="drop-here" onClick={() => dropOn(sec)}>⤵ Placer ici{planner && viewSeason !== league.currentSeason ? ` dès ${viewSeason.slice(2)}` : ""}</button>
                      )}
                    </td>
                  </tr>
                  {rows.length === 0 && <tr><td colSpan={7 + league.seasons.length} className="muted small">Aucun joueur</td></tr>}
                  {rows.map((p, i) => {
                    const changed = planner && playerChanged(p.id);
                    const [first, ...rest] = p.name.split(" ");
                    const mvs = planner ? (sc.moves[p.id] ?? []) : [];
                    return (
                      <FragmentRow key={p.id}>
                        <tr className={`${changed ? "changed" : ""} ${openRow === p.id ? "open" : ""} ${dragId === p.id ? "picked" : ""}`}
                          >
                          <td className="idx hm">{i + 1}</td>
                          <td className="left name sticky-col">
                            {planner && (
                              <button className={`grip ${dragId === p.id ? "on" : ""}`} title="Déplacer (glisser, ou toucher puis choisir la section)"
                                onPointerDown={(e) => startDrag(e, p)}>⠿</button>
                            )}
                            {rest.join(" ").toUpperCase() || first.toUpperCase()}
                            {rest.length > 0 && <span className="m-only m-first"> {first[0]}.</span>}
                            {p.minorsEligible && <span className="tag m" title="Admissible au minor spot">M</span>}
                            {p.hypothetical && <span className="tag h">{p.joinsFrom ? `arrive en ${p.joinsFrom.slice(2)}` : "ajouté"}</span>}
                            {mvs.filter((m) => m.from !== viewSeason && m.from > league.currentSeason).map((m) => (
                              <span key={m.from} className="tag mv" title="Mouvement prévu">→ {STATUS_LABEL[m.status]} dès {m.from.slice(2)}</span>
                            ))}
                          </td>
                          <td className="left first hm">{rest.length ? first.toUpperCase() : ""}</td>
                          <td className="hm">{p.pos}</td>
                          <td className="hm">{p.nhlTeam}</td>
                          <td className="hm">{p.age || ""}</td>
                          {league.seasons.map((s, si) => {
                            const hit = capHitFor(p, s.id, league.seasons);
                            const st = projectedStatus(p, s.id, league.currentSeason);
                            const counted = counts(st, league);
                            const y = p.contract.years.find((x) => x.season === s.id);
                            const prev = league.seasons[si - 1]?.id;
                            const edit = (v: number | null) => setSalary(p.id, s.id, v);
                            if (hit === undefined)
                              return <MoneyCell key={s.id} planner={planner} value={undefined} cls="unknown" label="?" onSave={edit}
                                title="Contrat inconnu" />;
                            if (hit === 0) {
                              const expiresHere = prev && p.contract.endSeason === prev && p.contract.expiryStatus;
                              if (expiresHere) {
                                return (
                                  <td key={s.id} className={`num exp ${p.contract.expiryStatus!.toLowerCase()} ${planner ? "clickable" : ""}`}
                                    title={planner ? "Prédire le prochain contrat" : undefined}
                                    onClick={planner ? () => setOpenRow(p.id) : undefined}>
                                    {p.contract.expiryStatus}{planner && <span className="plus"> +</span>}
                                  </td>
                                );
                              }
                              return <MoneyCell key={s.id} planner={planner} value={undefined} cls="empty" label="" onSave={edit} />;
                            }
                            const cls = [
                              counted ? "" : "not-counted",
                              y?.source?.includes("montant Fantrax") ? "from-excel" : "",
                              y?.predicted ? `pred ${y.predicted.toLowerCase()}` : "",
                              y?.edited ? "edited" : "",
                            ].join(" ");
                            return <MoneyCell key={s.id} planner={planner} value={hit} cls={cls} label={<Money v={hit} />} onSave={edit}
                              title={`${counted ? "Compte" : "Ne compte pas"} dans le plafond · ${y?.source ?? ""}`} />;
                          })}
                          <td>
                            {planner && (
                              <button className={`act ${openRow === p.id ? "on" : ""}`} title="Modifier ce joueur"
                                onClick={() => setOpenRow(openRow === p.id ? null : p.id)}>⋯</button>
                            )}
                          </td>
                        </tr>
                        {planner && openRow === p.id && (
                          <tr className="editor-row">
                            <td colSpan={cols}>
                              <PlayerEditor
                                player={p}
                                base={BASE.find((b) => b.id === p.id) ?? p}
                                moves={sc.moves[p.id] ?? []}
                                defaultFrom={viewSeason}
                                extension={sc.extensions[p.id]}
                                hasEdits={!!sc.salaryEdits[p.id]}
                                isSigning={isSigning(p.id)}
                                onMove={(st, from) => setMove(p.id, st, from)}
                                onClearMove={(from) => clearMove(p.id, from)}
                                onExtension={(e) => setExtension(p.id, e)}
                                onClearEdits={() => setSc((s) => { const e = { ...s.salaryEdits }; delete e[p.id]; return { ...s, salaryEdits: e }; })}
                                onRelease={() => release(p.id)}
                                onReset={() => resetPlayer(p.id)}
                                onClose={() => setOpenRow(null)}
                              />
                            </td>
                          </tr>
                        )}
                      </FragmentRow>
                    );
                  })}
                  {rows.length > 0 && (
                    <tr className="subtotal">
                      <td colSpan={6} className="left sticky-col">{sec.counted ? `Sous-total ${sec.title.toLowerCase()}` : sec.key === "IR" ? "Hors plafond cette saison · recomptent à leur retour" : "Ne compte pas dans le plafond"}</td>
                      {league.seasons.map((s) => {
                        const sum = rows.reduce((acc, p) => {
                          const h = capHitFor(p, s.id, league.seasons);
                          return acc + (h ?? 0);
                        }, 0);
                        return <td key={s.id} className={`num ${sec.counted ? "" : "not-counted"}`}>{sum ? <Money v={sum} /> : ""}</td>;
                      })}
                      <td />
                    </tr>
                  )}
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <td className="left sticky-col" colSpan={6}>CAP</td>
                {proj.map((s) => <td key={s.season.id} className="num"><Money v={s.season.cap} /></td>)}
                <td />
              </tr>
              <tr>
                <td className="left sticky-col" colSpan={6}>CAP HIT</td>
                {proj.map((s) => <td key={s.season.id} className="num"><Money v={s.total} /></td>)}
                <td />
              </tr>
              <tr>
                <td className="left sticky-col" colSpan={6}>CAP SPACE</td>
                {proj.map((s) => <td key={s.season.id} className={`num ${s.space < 0 ? "neg" : "pos"}`}><Money v={s.space} /></td>)}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="legend small muted">
          <span className="not-counted-demo">gris</span> = ne compte pas (IR / minor spot) ·
          années futures : PuckPedia (<span className="from-excel-demo">souligné</span> = durée PuckPedia, montant Fantrax) ·
          <span className="unknown"> ?</span> = inconnu · <span className="exp-demo rfa">RFA</span> <span className="exp-demo ufa">UFA</span> = statut à l&apos;échéance
          {planner && <> · <span className="pred-demo rfa">prédiction RFA</span> <span className="pred-demo ufa">prédiction UFA</span> (plus vif, en italique) · <span className="edited-demo">modifié</span></>}
        </div>
        {planner && sc.released.length > 0 && (
          <div className="small muted released">
            Libérés dans ce scénario :{" "}
            {sc.released.map((id) => (
              <span key={id} className="chip">
                {BASE.find((p) => p.id === id)?.name}
                <button className="link" title="Annuler" onClick={() => setSc((s) => ({ ...s, released: s.released.filter((x) => x !== id) }))}>×</button>
              </span>
            ))}
          </div>
        )}
        {planner && <SigningForm teamId={teamId} existing={players.map((p) => p.id)}
          onAdd={(p) => setSc((s) => ({ ...s, signings: [...s.signings, p] }))} />}
      </section>

      </>
      )}

      <footer className="muted small">
        Règles : plafond {fmtM(league.seasons[0].cap)}, plancher {fmtM(league.seasons[0].floor ?? 0)} · comptent : effectif (IR et minor spot exclus) ·
        effectif {league.rules.roster.minTotal} à {league.rules.roster.maxTotal} joueurs, {league.rules.roster.maxIR} IR, {league.rules.roster.maxMinors} minor spot ·
        mineures : ≤ 165 PJ (patineurs), ≤ 125 PJ (gardiens) · date limite des échanges : {league.tradeDeadline}
              <div className="version-line">
          <button className="version" onClick={() => setShowLog(true)} title="Voir les nouveautés">v{changelogJson[0].version}</button>
        </div>
      </footer>
      {ghost && <div className="drag-ghost" style={{ left: ghost.x + 12, top: ghost.y + 12 }}>⠿ {ghost.name}</div>}
      {share && (
        <div className="modal-bg" onClick={() => setShare(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Scénario « {sc.name} » enregistré</h2>
              <button className="x" onClick={() => setShare(null)} title="Fermer">×</button>
            </div>
            <p className="small">
              {share.copied ? "Le lien est copié. " : ""}Ouvre ce lien sur ton téléphone ou ton ordinateur pour y retrouver le scénario,
              ou envoie-le à un autre DG. Il contient le scénario tel qu&apos;il est maintenant : après d&apos;autres changements, enregistre de nouveau.
            </p>
            <input className="share-url" readOnly value={share.url} onFocus={(e) => e.target.select()} />
            <div className="share-actions">
              <button onClick={async () => { try { await navigator.clipboard.writeText(share.url); setShare({ ...share, copied: true }); } catch { /* refusé */ } }}>
                {share.copied ? "Copié ✓" : "Copier le lien"}
              </button>
              {typeof navigator !== "undefined" && "share" in navigator && (
                <button onClick={() => navigator.share({ title: `Scénario ${sc.name}`, url: share.url }).catch(() => {})}>Partager…</button>
              )}
            </div>
          </div>
        </div>
      )}
      {showLog && (
        <div className="modal-bg" onClick={() => setShowLog(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Nouveautés</h2>
              <button className="x" onClick={() => setShowLog(false)} title="Fermer">×</button>
            </div>
            {changelogJson.map((v) => (
              <div key={v.version} className="log-entry">
                <div className="log-v"><strong>v{v.version}</strong> <span className="muted small">{v.date}</span></div>
                <ul>{v.nouveautes.map((n, i) => <li key={i}>{n}</li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}

function Kpi({ label, value, sub, tone, delta, small, upIsGood }: {
  label: string; value: string; sub?: string; tone?: "good" | "warn" | "bad"; delta?: number; small?: boolean; upIsGood?: boolean;
}) {
  return (
    <div className={`kpi ${tone ?? ""} ${small ? "small-kpi" : ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {delta !== undefined && Math.abs(delta) > 0 && (
        <div className={`kpi-delta ${(delta > 0) !== !!upIsGood ? "up" : "down"}`}>{delta > 0 ? "+" : ""}{fmtM(delta)} vs réel</div>
      )}
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

/** Cellule de salaire : en mode Planner, un clic permet de la modifier. */
function MoneyCell({ planner, value, cls, label, title, onSave }: {
  planner: boolean; value: number | undefined; cls: string; label: React.ReactNode; title?: string; onSave: (v: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (editing) ref.current?.select(); }, [editing]);
  if (!planner) return <td className={`num ${cls}`} title={title}>{label}</td>;
  if (editing) {
    const commit = () => {
      setEditing(false);
      if (text.trim() === "") { onSave(null); return; }
      const v = parseMoney(text);
      if (v !== null) onSave(v);
    };
    return (
      <td className="num editing">
        <input ref={ref} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} autoFocus
          onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setEditing(false); }}
          placeholder="M$" />
      </td>
    );
  }
  return (
    <td className={`num ${cls} clickable`} title={`${title ? title + " · " : ""}Cliquer pour modifier (vide = rétablir)`}
      onClick={() => { setText(value !== undefined ? String(value / 1e6).replace(".", ",") : ""); setEditing(true); }}>
      {label}
    </td>
  );
}

function PlayerEditor({ player, base, moves, defaultFrom, extension, hasEdits, isSigning, onMove, onClearMove, onExtension, onClearEdits, onRelease, onReset, onClose }: {
  player: Player; base: Player; moves: { status: Status; from: string }[]; defaultFrom: string; extension?: { capHit: number; years: number };
  hasEdits: boolean; isSigning: boolean;
  onMove: (s: Status, from: string) => void; onClearMove: (from: string) => void;
  onExtension: (e: { capHit: number; years: number } | null) => void; onClearEdits: () => void;
  onRelease: () => void; onReset: () => void; onClose: () => void;
}) {
  const [st, setSt] = useState<Status>(player.status === "ACTIVE" ? "MINORS" : "ACTIVE");
  const [from, setFrom] = useState(defaultFrom);
  const lastHit = base.contract.years.find((y) => y.season === base.contract.endSeason)?.capHit ?? base.contract.years[0]?.capHit ?? 0;
  const [extSal, setExtSal] = useState(extension ? String(extension.capHit / 1e6).replace(".", ",") : lastHit ? String(lastHit / 1e6).replace(".", ",") : "");
  const [extYears, setExtYears] = useState(String(extension?.years ?? 3));
  const kind = base.contract.expiryStatus;
  const endsInWindow = !base.contract.lengthKnown || (base.contract.endSeason && base.contract.endSeason < SEASONS[SEASONS.length - 1]);

  return (
    <div className="editor">
      <div className="ed-block">
        <div className="ed-title">Statut</div>
        <div className="ed-row">
          <select value={st} onChange={(e) => setSt(e.target.value as Status)}>
            {(["ACTIVE", "IR", "MINORS"] as Status[]).map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}{s === "MINORS" && !player.minorsEligible ? " (non admissible)" : ""}</option>
            ))}
          </select>
          <span className="muted">à partir de</span>
          <select value={from} onChange={(e) => setFrom(e.target.value)}>
            {SEASONS.map((s) => <option key={s} value={s}>{s === league.currentSeason ? `${s} (maintenant)` : s}</option>)}
          </select>
          <button onClick={() => onMove(st, from)}>Appliquer</button>
        </div>
        {moves.map((m) => (
          <div key={m.from} className="ed-note">
            Prévu : {STATUS_LABEL[m.status]} dès {m.from} <button className="link" onClick={() => onClearMove(m.from)}>retirer</button>
          </div>
        ))}
      </div>

      {endsInWindow && (
        <div className="ed-block">
          <div className={`ed-title ${kind === "RFA" ? "t-rfa" : kind === "UFA" ? "t-ufa" : ""}`}>
            Prédiction {kind ?? "de contrat"} {base.contract.endSeason ? `après ${base.contract.endSeason}` : ""}
          </div>
          <div className="ed-row">
            <input className="w-sm" inputMode="decimal" placeholder="Salaire (M$)" value={extSal} onChange={(e) => setExtSal(e.target.value)} />
            <span className="muted">×</span>
            <input className="w-xs" inputMode="numeric" value={extYears} onChange={(e) => setExtYears(e.target.value)} />
            <span className="muted">ans</span>
            <button onClick={() => {
              const v = parseMoney(extSal); const n = Math.max(1, Math.min(8, parseInt(extYears) || 1));
              if (v !== null) onExtension({ capHit: v, years: n });
            }}>{extension ? "Mettre à jour" : "Prédire"}</button>
            {extension && <button className="link" onClick={() => onExtension(null)}>retirer</button>}
          </div>
        </div>
      )}

      <div className="ed-block">
        <div className="ed-title">Salaires</div>
        <div className="ed-note">Clique sur un montant du tableau pour le modifier.
          {hasEdits && <> <button className="link" onClick={onClearEdits}>Rétablir les salaires d&apos;origine</button></>}</div>
      </div>

      <div className="ed-actions">
        <button className="danger" onClick={onRelease}>{isSigning ? "Retirer ce joueur ajouté" : "Libérer"}</button>
        <button onClick={onReset}>Annuler ses changements</button>
        <button onClick={onClose}>Fermer</button>
      </div>
    </div>
  );
}

function SigningForm({ teamId, existing, onAdd }: { teamId: string; existing: string[]; onAdd: (p: Player) => void }) {
  const [name, setName] = useState("");
  const [pos, setPos] = useState<Pos>("F");
  const [salary, setSalary] = useState("");
  const [years, setYears] = useState("3");
  const [start, setStart] = useState(league.currentSeason);
  const [expiry, setExpiry] = useState<"UFA" | "RFA">("UFA");
  const [status, setStatus] = useState<Status>("ACTIVE");

  const others = useMemo(() => ALL_LEAGUE.filter((p) => p.fromTeamId !== teamId && !existing.includes(p.id)), [teamId, existing]);
  const match = others.find((p) => p.name.toLowerCase() === name.trim().toLowerCase());

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (match) {
      const { fromTeam, fromTeamId, ...pl } = match;
      void fromTeamId;
      onAdd({ ...pl, status, hypothetical: true, nhlTeam: `${pl.nhlTeam}`, name: pl.name, rookie: pl.rookie,
        contract: { ...pl.contract, years: pl.contract.years.map((y) => ({ ...y, source: `${y.source} · via ${fromTeam}` })) } });
    } else {
      const sal = parseMoney(salary);
      const n = Math.max(1, Math.min(8, parseInt(years) || 1));
      if (!name.trim() || sal === null) return;
      const startIdx = SEASONS.indexOf(start);
      const first = parseInt(start.slice(0, 4), 10);
      const seasons = Array.from({ length: n }, (_, i) => `${first + i}-${String(first + i + 1).slice(2)}`);
      onAdd({
        id: `sim-${Date.now()}`, name: name.trim(), nhlTeam: "—", pos, status, age: 0,
        minorsEligible: status === "MINORS", rookie: false, hypothetical: true,
        joinsFrom: startIdx > 0 ? start : undefined,
        contract: {
          years: seasons.map((season) => ({ season, capHit: sal, source: "ajouté (Planner)" })),
          endSeason: seasons[seasons.length - 1], expiryStatus: expiry, lengthKnown: true,
        },
      });
    }
    setName(""); setSalary("");
  };

  return (
    <form className="signing" onSubmit={submit}>
      <strong>+ Ajouter un joueur</strong>
      <input list="league-players" placeholder="Nom (joueur de la ligue, agent libre ou nouveau)" value={name} onChange={(e) => setName(e.target.value)} className="w-name" />
      <datalist id="league-players">
        {others.map((p) => <option key={p.id} value={p.name}>{p.fromTeam}</option>)}
      </datalist>
      {match ? (
        <span className="small muted">
          {match.fromTeamId === "FA" ? <>Signature d&apos;un <b>{match.fromTeam.toLowerCase()}</b></> : <>Acquisition de <b>{match.fromTeam}</b></>} — contrat repris : {fmtM(match.contract.years[0]?.capHit ?? 0)}
          {match.contract.endSeason ? ` jusqu'en ${match.contract.endSeason}` : ""}{match.contract.expiryStatus ? ` (${match.contract.expiryStatus})` : ""}
        </span>
      ) : (
        <>
          <select value={pos} onChange={(e) => setPos(e.target.value as Pos)}>
            <option value="F">F</option><option value="D">D</option><option value="G">G</option>
          </select>
          <input placeholder="Salaire (M$)" inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} className="w-sm" />
          <input placeholder="Ans" inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value)} className="w-xs" />
          <span className="muted small">dès</span>
          <select value={start} onChange={(e) => setStart(e.target.value)}>
            {SEASONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={expiry} onChange={(e) => setExpiry(e.target.value as "UFA" | "RFA")} title="Statut à l'échéance">
            <option value="UFA">puis UFA</option><option value="RFA">puis RFA</option>
          </select>
        </>
      )}
      <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
        {(["ACTIVE", "IR", "MINORS"] as Status[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <button type="submit">Ajouter</button>
    </form>
  );
}
