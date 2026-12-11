"use client";

import { useEffect, useMemo, useState } from "react";
import leagueJson from "@/data/league.json";
import fantraxJson from "@/data/fantrax.json";
import contractsJson from "@/data/contracts.json";
import { buildPlayers, ContractEntry, FantraxData } from "@/lib/data";
import {
  alerts, capHitFor, counts, fmtM, League, Player, Pos, projectedStatus, projection,
  rosterChecks, Status, STATUS_LABEL,
} from "@/lib/cap";

const league = leagueJson as unknown as League & { myTeamId: string; fantraxLeagueId: string };
const FX = fantraxJson as unknown as FantraxData;
const CONTRACTS = contractsJson.players as Record<string, ContractEntry>;
const TEAMS = [...FX.teams].sort((a, b) => (a.id === league.myTeamId ? -1 : b.id === league.myTeamId ? 1 : a.name.localeCompare(b.name)));
const PLAYERS_BY_TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, buildPlayers(t, CONTRACTS, league)]));
const syncedLabel = new Date(FX.syncedAt).toLocaleString("fr-CA", { dateStyle: "long", timeStyle: "short", timeZone: "America/Toronto" });
const STATUSES: Status[] = ["ACTIVE", "IR", "MINORS"];
const money = (n: number) => `${n < 0 ? "−" : ""}${Math.round(Math.abs(n)).toLocaleString("fr-CA")} $`;

interface Section { key: string; title: string; filter: (p: Player) => boolean; counted: boolean; note?: string; max?: (l: League) => number }
const inLineup = (p: Player) => p.status === "ACTIVE";
const SECTIONS: Section[] = [
  { key: "F", title: "Attaquants", filter: (p) => p.pos === "F" && inLineup(p), counted: true },
  { key: "D", title: "Défenseurs", filter: (p) => p.pos === "D" && inLineup(p), counted: true },
  { key: "G", title: "Gardiens", filter: (p) => p.pos === "G" && inLineup(p), counted: true },
  { key: "IR", title: "IR", filter: (p) => p.status === "IR", counted: false, note: "hors plafond tant qu'ils sont sur l'IR", max: (l) => l.rules.roster.maxIR },
  { key: "MIN", title: "Minor spot", filter: (p) => p.status === "MINORS", counted: false, note: "hors plafond · ≤ 165 PJ (≤ 125 gardiens)", max: (l) => l.rules.roster.maxMinors },
];
const short = (n: number) => (n / 1e6).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Scenario {
  id: string;
  teamId: string;
  name: string;
  statuses: Record<string, Status>;
  released: string[];
  signings: Player[];
}
interface PlannerState { mode: "real" | "planner"; teamId: string; scenarios: Scenario[]; activeId: string }
const STORAGE_KEY = "torpedo-planner-v4";
const newScenario = (teamId: string, n: number): Scenario =>
  ({ id: `s${Date.now()}`, teamId, name: `Scénario ${n}`, statuses: {}, released: [], signings: [] });
const INITIAL = (): PlannerState => {
  const s = newScenario(league.myTeamId, 1);
  return { mode: "real", teamId: league.myTeamId, scenarios: [s], activeId: s.id };
};

function loadState(): PlannerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL();
    const st = JSON.parse(raw) as PlannerState;
    if (!st.scenarios?.length || !PLAYERS_BY_TEAM[st.teamId]) return INITIAL();
    // on ouvre toujours sur le réel de Torpédo
    return { ...st, mode: "real", teamId: league.myTeamId, activeId: st.scenarios.find((x) => x.teamId === league.myTeamId)?.id ?? "" };
  } catch {
    return INITIAL();
  }
}

/** Applique un scénario par-dessus l'alignement réel (Fantrax). L'alignement réel n'est jamais modifié. */
function applyScenario(base: Player[], sc: Scenario): Player[] {
  const known = new Set(base.map((p) => p.id));
  const out = base.filter((p) => !sc.released.includes(p.id))
    .map((p) => (sc.statuses[p.id] ? { ...p, status: sc.statuses[p.id] } : p));
  return [...out, ...sc.signings.filter((p) => !known.has(p.id))
    .map((p) => (sc.statuses[p.id] ? { ...p, status: sc.statuses[p.id] } : p))];
}

export default function Dashboard() {
  const [state, setState] = useState<PlannerState>(INITIAL);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => { setState(loadState()); setLoaded(true); }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* stockage indisponible */ }
  }, [state, loaded]);

  const planner = state.mode === "planner";
  const teamId = state.teamId;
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

  const players = useMemo<Player[]>(() => (planner ? applyScenario(BASE, sc) : BASE), [planner, sc, BASE]);

  const proj = useMemo(() => projection(players, league), [players]);
  const baseProj = useMemo(() => projection(BASE, league), [BASE]);
  const checks = useMemo(() => rosterChecks(players, league), [players]);
  const alertList = useMemo(() => alerts(players, league), [players]);
  const cur = proj[0];
  const modified = Object.keys(sc.statuses).length + sc.released.length + sc.signings.length;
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
  const setTeam = (id: string) => setState((st) => ({ ...st, teamId: id, activeId: st.scenarios.find((x) => x.teamId === id)?.id ?? "" }));

  const setStatus = (id: string, st: Status) =>
    setSc((s) => {
      const orig = BASE.find((p) => p.id === id)?.status;
      const statuses = { ...s.statuses };
      if (orig === st) delete statuses[id]; else statuses[id] = st;
      return { ...s, statuses };
    });
  const release = (id: string) =>
    setSc((s) => s.signings.some((p) => p.id === id)
      ? { ...s, signings: s.signings.filter((p) => p.id !== id) }
      : { ...s, released: [...s.released, id] });

  return (
    <main className="wrap">
      <header className="top">
        <div>
          <div className="eyebrow">{league.name} · Fantrax</div>
          <h1>
            <select className="team-pick" value={teamId} onChange={(e) => setTeam(e.target.value)}>
              {TEAMS.map((t) => <option key={t.id} value={t.id}>{t.name}{t.id === league.myTeamId ? " ★" : ""}</option>)}
            </select>
            {planner && <span className="h1-tag">{sc.name}</span>}
          </h1>
          <div className="muted">
            Alignements : Fantrax, {syncedLabel} · Contrats : PuckPedia, {(contractsJson as { updatedAt?: string }).updatedAt} · saison {league.currentSeason}
            {team.capUsed != null && team.capUsed !== baseProj[0].total && (
              <span className="neg"> · écart avec Fantrax : {fmtM(team.capUsed - baseProj[0].total)}</span>
            )}
          </div>
        </div>
        <div className="modes" role="tablist">
          <button className={!planner ? "on" : ""} onClick={() => setMode("real")}>Réel · Fantrax</button>
          <button className={planner ? "on planner" : ""} onClick={() => setMode("planner")}>Planner</button>
        </div>
      </header>

      {planner && (
        <div className="planner-bar">
          <div>
            <strong>Mode Planner</strong>
            <span className="muted"> — les changements restent dans le scénario et ne touchent jamais l'alignement réel.</span>
          </div>
          <div className="planner-actions">
            <select value={sc.id} onChange={(e) => setState((st) => ({ ...st, activeId: e.target.value }))}>
              {(teamScenarios.length ? teamScenarios : [sc]).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <span className="muted small">{modified} changement{modified > 1 ? "s" : ""}</span>
            <button onClick={addScenario}>+ Nouveau</button>
            <button onClick={renameScenario}>Renommer</button>
            <button onClick={() => setSc((s) => ({ ...s, statuses: {}, released: [], signings: [] }))} disabled={!modified}>Vider</button>
            <button onClick={deleteScenario} className="danger">Supprimer</button>
          </div>
        </div>
      )}

      <section className="kpis">
        <Kpi label="Masse salariale" value={fmtM(cur.total)} sub={`plafond ${fmtM(cur.season.cap)}`}
          delta={planner ? cur.total - baseProj[0].total : undefined} />
        <Kpi label="Espace sous le plafond" value={fmtM(cur.space)} tone={cur.space < 0 ? "bad" : cur.space < 5e6 ? "warn" : "good"}
          delta={planner ? cur.space - baseProj[0].space : undefined} upIsGood />
        <Kpi label="Plancher" value={fmtM(cur.floor)} sub={cur.total >= cur.floor ? "respecté" : "NON respecté"}
          tone={cur.total >= cur.floor ? undefined : "bad"} />
        {(["F", "D", "G"] as Pos[]).map((pos) => (
          <Kpi key={pos} label={pos === "F" ? "Attaquants" : pos === "D" ? "Défenseurs" : "Gardiens"} small
            value={String(players.filter((p) => p.pos === pos && p.status === "ACTIVE").length)} />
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
          ? "Planner : le menu « ⋯ » d'un joueur permet de le libérer ou de le déplacer (IR, minor spot), et le formulaire du bas d'ajouter une acquisition. Les écarts avec le réel s'affichent en haut."
          : "Alignement réel, tel que dans Fantrax. Passe en mode Planner pour créer des scénarios."}</p>
        <div className="table-wrap">
          <table className="roster">
            <thead>
              <tr>
                <th>#</th><th className="left">Nom</th><th className="left">Prénom</th><th>Pos</th><th>LNH</th><th>Âge</th>
                {league.seasons.map((s) => <th key={s.id}>{s.id.slice(2)}</th>)}
                <th />
              </tr>
            </thead>
            {SECTIONS.map((sec) => {
              const rows = players.filter(sec.filter)
                .sort((a, b) => (b.contract.years[0]?.capHit ?? 0) - (a.contract.years[0]?.capHit ?? 0));
              const max = sec.max?.(league);
              return (
                <tbody key={sec.key} className={`sec sec-${sec.key}`}>
                  <tr className="group">
                    <td colSpan={7 + league.seasons.length}>
                      {sec.title} <span className="count">{rows.length}{max ? ` / ${max}` : ""}</span>
                      {sec.note && <span className="sec-note">{sec.note}</span>}
                    </td>
                  </tr>
                  {rows.length === 0 && <tr><td colSpan={7 + league.seasons.length} className="muted small">Aucun joueur</td></tr>}
                  {rows.map((p, i) => {
                    const changed = !!sc.statuses[p.id] || p.hypothetical;
                    const [first, ...rest] = p.name.split(" ");
                    return (
                      <tr key={p.id} className={changed ? "changed" : ""}>
                        <td className="idx">{i + 1}</td>
                        <td className="left name">
                          {rest.join(" ").toUpperCase() || first.toUpperCase()}
                          {p.minorsEligible && <span className="tag m" title="Admissible au minor spot">M</span>}
                          {p.hypothetical && <span className="tag h">simulé</span>}
                        </td>
                        <td className="left first">{rest.length ? first.toUpperCase() : ""}</td>
                        <td>{p.pos}</td>
                        <td>{p.nhlTeam}</td>
                        <td>{p.age || ""}</td>
                        {league.seasons.map((s, si) => {
                          const hit = capHitFor(p, s.id, league.seasons);
                          const st = projectedStatus(p, s.id, league.currentSeason);
                          const counted = counts(st, league);
                          const src = p.contract.years.find((y) => y.season === s.id)?.source;
                          const prev = league.seasons[si - 1]?.id;
                          if (hit === undefined) return <td key={s.id} className="num unknown" title="Contrat inconnu — à compléter avec PuckPedia">?</td>;
                          if (hit === 0) {
                            const expiresHere = prev && p.contract.endSeason === prev && p.contract.expiryStatus;
                            return expiresHere
                              ? <td key={s.id} className={`num exp ${p.contract.expiryStatus!.toLowerCase()}`}>{p.contract.expiryStatus}</td>
                              : <td key={s.id} className="num empty" />;
                          }
                          return (
                            <td key={s.id} className={`num ${counted ? "" : "not-counted"} ${src?.includes("montant Fantrax") ? "from-excel" : ""}`}
                              title={`${counted ? "Compte" : "Ne compte pas"} dans le plafond · source : ${src}`}>
                              {money(hit)}
                            </td>
                          );
                        })}
                        <td>
                          {planner && <select className="act" value="" title="Planifier un mouvement" onChange={(e) => {
                            const v = e.target.value;
                            if (v === "RELEASE") release(p.id); else if (v) setStatus(p.id, v as Status);
                          }}>
                            <option value="">⋯</option>
                            {p.status !== "ACTIVE" && <option value="ACTIVE">→ Effectif</option>}
                            {p.status !== "IR" && <option value="IR">→ IR</option>}
                            {p.status !== "MINORS" && p.minorsEligible && <option value="MINORS">→ Minor spot</option>}
                            <option value="RELEASE">Libérer</option>
                          </select>}
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length > 0 && (
                    <tr className="subtotal">
                      <td colSpan={6} className="left">{sec.counted ? `Sous-total ${sec.title.toLowerCase()}` : sec.key === "IR" ? "Hors plafond cette saison · recomptent à leur retour" : "Ne compte pas dans le plafond"}</td>
                      {league.seasons.map((s) => {
                        const sum = rows.reduce((acc, p) => {
                          const h = capHitFor(p, s.id, league.seasons);
                          return acc + (h ?? 0);
                        }, 0);
                        return <td key={s.id} className={`num ${sec.counted ? "" : "not-counted"}`}>{sum ? money(sum) : ""}</td>;
                      })}
                      <td />
                    </tr>
                  )}
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <td className="left" colSpan={6}>CAP</td>
                {proj.map((s) => <td key={s.season.id} className="num">{money(s.season.cap)}</td>)}
                <td />
              </tr>
              <tr>
                <td className="left" colSpan={6}>CAP HIT</td>
                {proj.map((s) => <td key={s.season.id} className="num">{money(s.total)}</td>)}
                <td />
              </tr>
              <tr>
                <td className="left" colSpan={6}>CAP SPACE</td>
                {proj.map((s) => <td key={s.season.id} className={`num ${s.space < 0 ? "neg" : "pos"}`}>{money(s.space)}</td>)}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="legend small muted">
          <span className="not-counted-demo">gris</span> = ne compte pas (IR / minor spot) ·
          années futures : PuckPedia (<span className="from-excel-demo">souligné</span> = durée PuckPedia, montant Fantrax) ·
          <span className="unknown"> ?</span> = inconnu
        </div>
        {planner && sc.released.length > 0 && (
          <div className="small muted released">
            Libérés dans ce scénario : {sc.released.map((id) => BASE.find((p) => p.id === id)?.name).join(", ")}{" "}
            <button className="link" onClick={() => setSc((s) => ({ ...s, released: [] }))}>annuler</button>
          </div>
        )}
        {planner && <SigningForm onAdd={(p) => setSc((s) => ({ ...s, signings: [...s.signings, p] }))} />}
      </section>

      <footer className="muted small">
        Règles : plafond {fmtM(league.seasons[0].cap)}, plancher {fmtM(league.seasons[0].floor ?? 0)} · comptent : effectif (IR et minor spot exclus) ·
        effectif {league.rules.roster.minTotal} à {league.rules.roster.maxTotal} joueurs, {league.rules.roster.maxIR} IR, {league.rules.roster.maxMinors} minor spot ·
        mineures : ≤ 165 PJ (patineurs), ≤ 125 PJ (gardiens) · date limite des échanges : {(leagueJson as { tradeDeadline: string }).tradeDeadline}
      </footer>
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

function SigningForm({ onAdd }: { onAdd: (p: Player) => void }) {
  const [name, setName] = useState("");
  const [pos, setPos] = useState<Pos>("F");
  const [salary, setSalary] = useState("");
  const [years, setYears] = useState("3");
  const [status, setStatus] = useState<Status>("ACTIVE");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const sal = Math.round(parseFloat(salary.replace(",", ".")) * 1e6);
    const n = Math.max(1, Math.min(8, parseInt(years) || 1));
    if (!name.trim() || !sal) return;
    const seasons = league.seasons.map((s) => s.id);
    onAdd({
      id: `sim-${Date.now()}`, name: name.trim(), nhlTeam: "—", pos, status, age: 0,
      minorsEligible: false, rookie: false, hypothetical: true,
      contract: {
        years: seasons.slice(0, n).map((season) => ({ season, capHit: sal, source: "simulation" })),
        endSeason: seasons[Math.min(n, seasons.length) - 1], expiryStatus: null, lengthKnown: true,
      },
    });
    setName(""); setSalary("");
  };

  return (
    <form className="signing" onSubmit={submit}>
      <strong>+ Simuler une acquisition / signature</strong>
      <input placeholder="Nom du joueur" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={pos} onChange={(e) => setPos(e.target.value as Pos)}>
        <option value="F">F</option><option value="D">D</option><option value="G">G</option>
      </select>
      <input placeholder="Salaire (M$)" inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} className="w-sm" />
      <input placeholder="Années" inputMode="numeric" value={years} onChange={(e) => setYears(e.target.value)} className="w-xs" />
      <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
        {(["ACTIVE", "IR"] as Status[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <button type="submit">Ajouter</button>
    </form>
  );
}
