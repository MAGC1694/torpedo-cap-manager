"use client";

import { useEffect, useMemo, useState } from "react";
import leagueJson from "@/data/league.json";
import teamJson from "@/data/torpedo.json";
import {
  alerts, capHitFor, counts, fmtM, League, Player, Pos, projectedStatus, projection,
  rosterChecks, Status, STATUS_LABEL,
} from "@/lib/cap";

const league = leagueJson as League;
const BASE = teamJson.players as Player[];
const STORAGE_KEY = "torpedo-scenario-v1";
const STATUSES: Status[] = ["ACTIVE", "RESERVE", "IR", "MINORS"];
const POS_LABEL: Record<Pos, string> = { F: "Attaquants", D: "Défenseurs", G: "Gardiens" };
const short = (n: number) => (n / 1e6).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Scenario {
  statuses: Record<string, Status>;
  released: string[];
  signings: Player[];
}
const EMPTY: Scenario = { statuses: {}, released: [], signings: [] };

function loadScenario(): Scenario {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

export default function Dashboard() {
  const [sc, setSc] = useState<Scenario>(EMPTY);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => { setSc(loadScenario()); setLoaded(true); }, []);
  useEffect(() => {
    if (!loaded) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(sc)); } catch { /* stockage indisponible */ }
  }, [sc, loaded]);

  const players = useMemo<Player[]>(() => {
    const base = BASE.filter((p) => !sc.released.includes(p.id))
      .map((p) => (sc.statuses[p.id] ? { ...p, status: sc.statuses[p.id] } : p));
    return [...base, ...sc.signings.map((p) => (sc.statuses[p.id] ? { ...p, status: sc.statuses[p.id] } : p))];
  }, [sc]);

  const proj = useMemo(() => projection(players, league), [players]);
  const baseProj = useMemo(() => projection(BASE, league), []);
  const checks = useMemo(() => rosterChecks(players, league), [players]);
  const alertList = useMemo(() => alerts(players, league), [players]);
  const cur = proj[0];
  const modified = Object.keys(sc.statuses).length + sc.released.length + sc.signings.length;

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
          <h1>{teamJson.name}</h1>
          <div className="muted">Données Fantrax au {leagueJson.dataAsOf} · saison {league.currentSeason}</div>
        </div>
        {modified > 0 && (
          <div className="scenario-badge">
            <span>Scénario : {modified} changement{modified > 1 ? "s" : ""}</span>
            <button onClick={() => setSc(EMPTY)}>Réinitialiser</button>
          </div>
        )}
      </header>

      <section className="kpis">
        <Kpi label="Masse salariale" value={fmtM(cur.total)} sub={`plafond ${fmtM(cur.season.cap)}`}
          delta={cur.total - baseProj[0].total} />
        <Kpi label="Espace sous le plafond" value={fmtM(cur.space)} tone={cur.space < 0 ? "bad" : cur.space < 5e6 ? "warn" : "good"}
          delta={cur.space - baseProj[0].space} />
        <Kpi label="Plancher" value={fmtM(cur.floor)} sub={cur.total >= cur.floor ? "respecté" : "NON respecté"}
          tone={cur.total >= cur.floor ? undefined : "bad"} />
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
          Hypothèses : les joueurs à l'IR reviennent dans l'alignement les saisons suivantes ; les mineures ne comptent pas.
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
        <h2>Alignement et simulateur</h2>
        <p className="muted small">Change le statut d'un joueur, libère-le ou ajoute une signature : tout se recalcule en direct. Le scénario est gardé dans ce navigateur.</p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="left">Joueur</th><th>LNH</th><th>Âge</th><th>Statut</th>
                {league.seasons.map((s) => <th key={s.id}>{s.id}</th>)}
                <th>Fin</th><th />
              </tr>
            </thead>
            {(["F", "D", "G"] as Pos[]).map((pos) => {
              const rows = players.filter((p) => p.pos === pos)
                .sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status)
                  || (b.contract.years[0]?.capHit ?? 0) - (a.contract.years[0]?.capHit ?? 0));
              return (
                <tbody key={pos}>
                  <tr className="group"><td colSpan={7 + league.seasons.length}>{POS_LABEL[pos]} · {rows.length}</td></tr>
                  {rows.map((p) => {
                    const changed = !!sc.statuses[p.id] || p.hypothetical;
                    return (
                      <tr key={p.id} className={changed ? "changed" : ""}>
                        <td className="left name">
                          {p.name}
                          {p.minorsEligible && <span className="tag m" title="Admissible aux mineures">M</span>}
                          {p.hypothetical && <span className="tag h">simulé</span>}
                        </td>
                        <td>{p.nhlTeam}</td>
                        <td>{p.age}</td>
                        <td>
                          <select value={p.status} onChange={(e) => setStatus(p.id, e.target.value as Status)}
                            className={`st ${p.status}`}>
                            {STATUSES.map((s) => (
                              <option key={s} value={s} disabled={s === "MINORS" && !p.minorsEligible}>{STATUS_LABEL[s]}</option>
                            ))}
                          </select>
                        </td>
                        {league.seasons.map((s) => {
                          const hit = capHitFor(p, s.id, league.seasons);
                          const st = projectedStatus(p, s.id, league.currentSeason);
                          const counted = counts(st, league);
                          const src = p.contract.years.find((y) => y.season === s.id)?.source;
                          if (hit === undefined) return <td key={s.id} className="num unknown" title="Contrat inconnu — à compléter avec PuckPedia">?</td>;
                          if (hit === 0) return <td key={s.id} className="num empty">—</td>;
                          return (
                            <td key={s.id} className={`num ${counted ? "" : "not-counted"} ${src === "excel" ? "from-excel" : ""}`}
                              title={`${counted ? "Compte" : "Ne compte pas"} dans le plafond · source : ${src}`}>
                              {short(hit)}
                            </td>
                          );
                        })}
                        <td className="end">
                          {p.contract.endSeason ? <>{p.contract.endSeason.slice(2)}{" "}
                            {p.contract.expiryStatus && <span className={`tag ${p.contract.expiryStatus.toLowerCase()}`}>{p.contract.expiryStatus}</span>}</>
                            : <span className="unknown">?</span>}
                        </td>
                        <td><button className="x" title="Libérer (scénario)" onClick={() => release(p.id)}>×</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
            <tfoot>
              <tr>
                <td className="left" colSpan={4}>Total compté au plafond</td>
                {proj.map((s) => <td key={s.season.id} className="num">{short(s.total)}</td>)}
                <td colSpan={2} />
              </tr>
              <tr>
                <td className="left" colSpan={4}>Espace</td>
                {proj.map((s) => <td key={s.season.id} className={`num ${s.space < 0 ? "neg" : "pos"}`}>{short(s.space)}</td>)}
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="legend small muted">
          Montants en M$. <span className="not-counted-demo">gris</span> = ne compte pas (IR / mineures) ·
          <span className="from-excel-demo"> souligné</span> = années futures tirées de l'ancien Excel, à confirmer avec PuckPedia ·
          <span className="unknown"> ?</span> = inconnu
        </div>
        {sc.released.length > 0 && (
          <div className="small muted released">
            Libérés dans ce scénario : {sc.released.map((id) => BASE.find((p) => p.id === id)?.name).join(", ")}{" "}
            <button className="link" onClick={() => setSc((s) => ({ ...s, released: [] }))}>annuler</button>
          </div>
        )}
        <SigningForm onAdd={(p) => setSc((s) => ({ ...s, signings: [...s.signings, p] }))} />
      </section>

      <footer className="muted small">
        Règles : plafond {fmtM(league.seasons[0].cap)}, plancher {fmtM(league.seasons[0].floor ?? 0)} · comptent : actifs + réserve ·
        max {league.rules.roster.maxActive} actifs, {league.rules.roster.maxReserve} réserve, {league.rules.roster.maxIR} IR, {league.rules.roster.maxMinors} mineures ·
        mineures : ≤ 165 PJ (patineurs), ≤ 125 PJ (gardiens) · date limite des échanges : {leagueJson.tradeDeadline}
      </footer>
    </main>
  );
}

function Kpi({ label, value, sub, tone, delta, small }: {
  label: string; value: string; sub?: string; tone?: "good" | "warn" | "bad"; delta?: number; small?: boolean;
}) {
  return (
    <div className={`kpi ${tone ?? ""} ${small ? "small-kpi" : ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {delta !== undefined && Math.abs(delta) > 0 && (
        <div className={`kpi-delta ${delta > 0 ? "up" : "down"}`}>{delta > 0 ? "+" : ""}{fmtM(delta)} vs actuel</div>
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
  const [status, setStatus] = useState<Status>("RESERVE");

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
        {(["ACTIVE", "RESERVE", "IR"] as Status[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
      </select>
      <button type="submit">Ajouter</button>
    </form>
  );
}
