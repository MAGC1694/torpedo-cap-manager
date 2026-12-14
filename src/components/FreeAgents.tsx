"use client";

import { useEffect, useMemo, useState } from "react";
import { fmtM, Player, Pos } from "@/lib/cap";
import { normName } from "@/lib/data";
import { BASE_PATH, CONTRACTS, league } from "@/lib/store";

type Row = [string, string, string, string, number, number, number, number, number, number, number, number];
interface FA {
  id: string; name: string; nhlTeam: string; pos: string; age: number; salary: number; gp: number;
  fpts: number; fpg: number; rostered: number; minorsEligible: boolean; rookie: boolean;
  contract?: { end: string; status: "RFA" | "UFA" | null; capHit: number };
}
type SortKey = "fpg" | "fpts" | "salary" | "age" | "name" | "rostered";
const PAGE = 50;

function toFA(r: Row): FA {
  const [id, name, nhlTeam, pos, age, salary, gp, fpts, fpg, rostered, me, rk] = r;
  const c = CONTRACTS[normName(name)];
  const cur = c?.years.find((y) => y.season === league.currentSeason);
  return {
    id, name, nhlTeam, pos: ["F", "D", "G"].includes(pos) ? pos : "F", age, salary, gp, fpts, fpg, rostered,
    minorsEligible: !!me, rookie: !!rk,
    contract: c && c.endSeason ? { end: c.endSeason, status: c.expiryStatus, capHit: cur?.capHit ?? c.years[0]?.capHit ?? 0 } : undefined,
  };
}

/** Joueur prêt à ajouter dans le Planner : contrat PuckPedia si connu, sinon salaire Fantrax (durée inconnue). */
export function faToPlayer(f: FA): Player {
  const c = CONTRACTS[normName(f.name)];
  const years = c
    ? c.years.filter((y) => y.season >= league.currentSeason).map((y) => ({ ...y, source: "puckpedia (agent libre)" }))
    : [{ season: league.currentSeason, capHit: f.salary, source: "fantrax (agent libre)" }];
  if (c && years[0]?.season === league.currentSeason && f.salary && years[0].capHit !== f.salary) years[0] = { ...years[0], capHit: f.salary };
  return {
    id: `fx-${f.id}`, name: f.name, nhlTeam: f.nhlTeam || "—", pos: f.pos as Pos, status: "ACTIVE", age: f.age,
    minorsEligible: f.minorsEligible, rookie: f.rookie, hypothetical: true,
    contract: { years, endSeason: c?.endSeason ?? null, expiryStatus: c?.expiryStatus ?? null, lengthKnown: !!c },
  };
}

export default function FreeAgents({ existing, onAdd }: { existing: string[]; onAdd: (p: Player) => void }) {
  const [rows, setRows] = useState<FA[] | null>(null);
  const [syncedAt, setSyncedAt] = useState("");
  const [error, setError] = useState(false);
  const [q, setQ] = useState("");
  const [pos, setPos] = useState<"" | "F" | "D" | "G">("");
  const [contract, setContract] = useState<"" | "yes" | "no">("");
  const [maxAge, setMaxAge] = useState("");
  const [sort, setSort] = useState<SortKey>("fpg");
  const [page, setPage] = useState(0);
  const [added, setAdded] = useState<string[]>([]);

  useEffect(() => {
    fetch(`${BASE_PATH}/data/free-agents.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d: { syncedAt: string; players: Row[] }) => { setRows(d.players.map(toFA)); setSyncedAt(d.syncedAt); })
      .catch(() => setError(true));
  }, []);

  const list = useMemo(() => {
    if (!rows) return [];
    const nq = normName(q);
    const age = parseInt(maxAge) || 99;
    const out = rows.filter((f) =>
      (!nq || normName(f.name).includes(nq)) && (!pos || f.pos === pos) && f.age <= age
      && (!contract || (contract === "yes" ? !!f.contract : !f.contract)));
    const dir = sort === "name" || sort === "age" ? 1 : -1;
    return out.sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : (a[sort] - b[sort]) * dir) || b.fpts - a.fpts);
  }, [rows, q, pos, contract, maxAge, sort]);

  useEffect(() => setPage(0), [q, pos, contract, maxAge, sort]);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice(page * PAGE, page * PAGE + PAGE);

  if (error) return <section className="card"><p className="muted">La liste des agents libres n&apos;est pas encore disponible : elle sera créée à la prochaine synchro Fantrax.</p></section>;
  if (!rows) return <section className="card"><p className="muted">Chargement des agents libres…</p></section>;

  return (
    <section className="card">
      <h2>Agents libres <span className="muted small">· {rows.length.toLocaleString("fr-CA")} joueurs disponibles dans Fantrax
        {syncedAt && ` · ${new Date(syncedAt).toLocaleDateString("fr-CA", { dateStyle: "long" })}`}</span></h2>
      <div className="fa-filters">
        <input placeholder="Rechercher un joueur" value={q} onChange={(e) => setQ(e.target.value)} className="w-name" />
        <div className="seg">
          {(["", "F", "D", "G"] as const).map((p) => (
            <button key={p || "all"} className={pos === p ? "on" : ""} onClick={() => setPos(p)}>{p || "Tous"}</button>
          ))}
        </div>
        <select value={contract} onChange={(e) => setContract(e.target.value as "" | "yes" | "no")}>
          <option value="">Tous les contrats</option>
          <option value="yes">Sous contrat LNH</option>
          <option value="no">Sans contrat LNH</option>
        </select>
        <input className="w-xs" inputMode="numeric" placeholder="Âge max" value={maxAge} onChange={(e) => setMaxAge(e.target.value)} />
        <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
          <option value="fpg">Tri : FP/G</option>
          <option value="fpts">Tri : points fantasy</option>
          <option value="rostered">Tri : % possédé</option>
          <option value="salary">Tri : salaire</option>
          <option value="age">Tri : âge</option>
          <option value="name">Tri : nom</option>
        </select>
        <span className="muted small">{list.length.toLocaleString("fr-CA")} résultat{list.length > 1 ? "s" : ""}</span>
      </div>
      <div className="table-wrap">
        <table className="fa-table">
          <thead>
            <tr>
              <th className="left sticky-col">Joueur</th><th>Pos</th><th className="hm">LNH</th><th>Âge</th><th className="hm">PJ</th><th className="hm">FPts</th><th>FP/G</th>
              <th className="hm">% possédé</th><th>Salaire</th><th>Contrat</th><th />
            </tr>
          </thead>
          <tbody>
            {shown.map((f) => {
              const pid = `fx-${f.id}`;
              const isIn = existing.includes(pid) || added.includes(pid);
              return (
                <tr key={f.id}>
                  <td className="left name sticky-col">{f.name}
                    {f.minorsEligible && <span className="tag m" title="Admissible au minor spot">M</span>}
                    {f.rookie && <span className="tag rk" title="Recrue">R</span>}
                  </td>
                  <td>{f.pos}</td><td className="hm">{f.nhlTeam || "—"}</td><td>{f.age || ""}</td><td className="hm">{f.gp}</td>
                  <td className="num hm">{f.fpts}</td><td className="num">{f.fpg.toFixed(2)}</td><td className="hm">{f.rostered}%</td>
                  <td className="num">{f.salary ? fmtM(f.salary) : "—"}</td>
                  <td>{f.contract
                    ? <>{f.contract.end.slice(2)} {f.contract.status && <span className={`tag ${f.contract.status.toLowerCase()}`}>{f.contract.status}</span>}</>
                    : <span className="muted">—</span>}</td>
                  <td>
                    <button className="add-btn" disabled={isIn} title="Ajouter dans le Planner de l'équipe"
                      onClick={() => { onAdd(faToPlayer(f)); setAdded((a) => [...a, pid]); }}>
                      {isIn ? "✓" : "+"}<span className="hm-inline">{isIn ? " Ajouté" : " Planner"}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <button disabled={page === 0} onClick={() => setPage((p) => p - 1)}>← Précédent</button>
        <span className="muted small">Page {page + 1} / {pages}</span>
        <button disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Suivant →</button>
      </div>
    </section>
  );
}
