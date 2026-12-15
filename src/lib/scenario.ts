// Scénarios du Planner : une liste de modifications appliquées par-dessus l'alignement réel.
// L'alignement réel (Fantrax + PuckPedia) n'est jamais modifié.
import { projectedStatus } from "./cap";
import type { ContractYear, League, Player, Status } from "./cap";

export interface Move { status: Status; from: string }          // nouveau statut à partir d'une saison
export interface Extension { capHit: number; years: number }      // prédiction de contrat RFA/UFA après l'échéance

export interface Scenario {
  id: string;
  teamId: string;
  name: string;
  moves: Record<string, Move[]>;                                  // mouvements par joueur, triés par saison
  released: string[];
  salaryEdits: Record<string, Record<string, number>>;           // joueur → saison → cap hit
  extensions: Record<string, Extension>;
  signings: Player[];                                             // acquisitions / signatures ajoutées
}

export const emptyScenario = (teamId: string, name: string): Scenario => ({
  id: `s${Date.now()}${Math.floor(Math.random() * 1000)}`, teamId, name,
  moves: {}, released: [], salaryEdits: {}, extensions: {}, signings: [],
});

/** Met à niveau un scénario enregistré par une version précédente de l'outil. */
export function migrateScenario(raw: Record<string, unknown>, current: string): Scenario {
  const s = raw as Partial<Scenario> & { statuses?: Record<string, Status> };
  const moves: Record<string, Move[]> = {};
  for (const [id, m] of Object.entries((s.moves ?? {}) as Record<string, Move | Move[]>)) moves[id] = Array.isArray(m) ? m : [m];
  for (const [id, st] of Object.entries(s.statuses ?? {})) moves[id] = [{ status: st, from: current }];
  return {
    id: s.id ?? `s${Date.now()}`, teamId: s.teamId ?? "", name: s.name ?? "Scénario",
    moves, released: s.released ?? [], salaryEdits: s.salaryEdits ?? {},
    extensions: s.extensions ?? {}, signings: s.signings ?? [],
  };
}

export const changeCount = (s: Scenario) =>
  Object.values(s.moves).reduce((a, m) => a + m.length, 0) + s.released.length + s.signings.length
  + Object.values(s.salaryEdits).reduce((a, e) => a + Object.keys(e).length, 0)
  + Object.keys(s.extensions).length;

export const seasonLabel = (startYear: number) => `${startYear}-${String(startYear + 1).slice(2)}`;
export const startYear = (season: string) => parseInt(season.slice(0, 4), 10);

/** Saisons de la prédiction : celles qui suivent la fin du contrat (ou la saison en cours si durée inconnue). */
export function extensionSeasons(p: Player, ext: Extension, current: string): string[] {
  const first = (p.contract.endSeason ? startYear(p.contract.endSeason) : startYear(current)) + 1;
  return Array.from({ length: Math.max(0, ext.years) }, (_, i) => seasonLabel(first + i));
}

export function applyToPlayer(base: Player, sc: Scenario, league: League): Player {
  const cur = league.currentSeason;
  const p: Player = { ...base, contract: { ...base.contract, years: base.contract.years.map((y) => ({ ...y })) } };

  // 1. Prédiction RFA / UFA
  const ext = sc.extensions[p.id];
  if (ext) {
    const kind = p.contract.expiryStatus ?? "UFA";
    const seasons = extensionSeasons(p, ext, cur);
    for (const season of seasons) {
      p.contract.years = p.contract.years.filter((y) => y.season !== season);
      p.contract.years.push({ season, capHit: ext.capHit, source: `prédiction ${kind}`, predicted: kind });
    }
    if (seasons.length) {
      p.contract.endSeason = seasons[seasons.length - 1];
      p.contract.lengthKnown = true;
    }
  }

  // 2. Salaires modifiés à la main
  for (const [season, capHit] of Object.entries(sc.salaryEdits[p.id] ?? {})) {
    const prev = p.contract.years.find((y) => y.season === season);
    const y: ContractYear = { season, capHit, source: "modifié (Planner)", edited: true, predicted: prev?.predicted };
    p.contract.years = [...p.contract.years.filter((x) => x.season !== season), y];
  }
  p.contract.years.sort((a, b) => a.season.localeCompare(b.season));

  // 3. Mouvement (effectif / IR / minor spot) à partir d'une saison
  const mvs = [...(sc.moves[p.id] ?? [])].sort((a, b) => a.from.localeCompare(b.from));
  if (mvs.length) {
    const by: Partial<Record<string, Status>> = { ...(p.statusBySeason ?? {}) };
    for (const mv of mvs) {
      for (const s of league.seasons) if (s.id >= mv.from) by[s.id] = mv.status;
      if (mv.from <= cur) p.status = mv.status;
    }
    p.statusBySeason = by;
  }
  return p;
}

export function applyScenario(base: Player[], sc: Scenario, league: League): Player[] {
  const known = new Set(base.map((p) => p.id));
  const kept = base.filter((p) => !sc.released.includes(p.id));
  const added = sc.signings.filter((p) => !known.has(p.id));
  return [...kept, ...added].map((p) => applyToPlayer(p, sc, league));
}

/** Prédit le renouvellement de toutes les échéances visibles au même salaire, jusqu'à la fin de la projection. */
export function predictAllExpiring(players: Player[], sc: Scenario, league: League): Record<string, Extension> {
  const last = startYear(league.seasons[league.seasons.length - 1].id);
  const out = { ...sc.extensions };
  for (const p of players) {
    if (out[p.id] || !p.contract.lengthKnown || !p.contract.endSeason || !p.contract.expiryStatus) continue;
    const end = startYear(p.contract.endSeason);
    if (end >= last) continue;
    const lastHit = p.contract.years.find((y) => y.season === p.contract.endSeason)?.capHit ?? 0;
    if (lastHit > 0) out[p.id] = { capHit: lastHit, years: last - end };
  }
  return out;
}

/** Interprète une saisie de salaire : « 6,25 » ou « 6.25 » = M$, « 6250000 » = dollars. */
export function parseMoney(input: string): number | null {
  const t = input.trim().replace(/\s|\$|M/gi, "").replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  if (!Number.isFinite(v) || v < 0) return null;
  return Math.round(v < 1000 ? v * 1e6 : v);
}

// ----- Enregistrement / partage par lien -----
// Le scénario est compressé et mis dans l'adresse (#/equipe/<id>?plan=…) : aucun serveur, rien n'est stocké ailleurs.
const b64url = (bytes: Uint8Array) => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromB64url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

export async function encodePlan(sc: Scenario): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, sc }));
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return b64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function decodePlan(data: string, current: string): Promise<Scenario | null> {
  try {
    const stream = new Blob([fromB64url(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const obj = JSON.parse(await new Response(stream).text()) as { v: number; sc: Record<string, unknown> };
    if (obj?.v !== 1 || !obj.sc) return null;
    return migrateScenario(obj.sc, current);
  } catch {
    return null;
  }
}

/** Ajoute un mouvement « statut X à partir de la saison S ». Le retire s'il ne change rien par rapport aux mouvements précédents. */
export function withMove(sc: Scenario, base: Player, status: Status, from: string, league: League): Scenario {
  const others = (sc.moves[base.id] ?? []).filter((m) => m.from !== from);
  const before = applyToPlayer(base, { ...sc, moves: { ...sc.moves, [base.id]: others.filter((m) => m.from < from) } }, league);
  const prevStatus = projectedStatus(before, from, league.currentSeason);
  const list = prevStatus === status ? others : [...others, { status, from }].sort((a, b) => a.from.localeCompare(b.from));
  const moves = { ...sc.moves };
  if (list.length) moves[base.id] = list; else delete moves[base.id];
  return { ...sc, moves };
}
