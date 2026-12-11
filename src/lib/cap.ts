// Moteur de calcul du plafond salarial — règles de la ligue Anti-Byfield 2.0.
// Fonctions pures : aucune donnée n'est stockée, tout est recalculé.

// ACTIVE = dans l'effectif (compte dans le plafond). IR et MINORS sont hors plafond.
export type Status = "ACTIVE" | "IR" | "MINORS";
export type Pos = "F" | "D" | "G";

export interface ContractYear {
  season: string; capHit: number; source: string;
  predicted?: "RFA" | "UFA"; // prédiction du Planner (affichée en jaune / rouge)
  edited?: boolean;          // salaire modifié à la main dans le Planner
}
export interface Player {
  id: string;
  name: string;
  nhlTeam: string;
  pos: Pos;
  status: Status;
  age: number;
  minorsEligible: boolean;
  rookie: boolean;
  contract: {
    years: ContractYear[];
    endSeason: string | null; // dernière saison connue du contrat (null = durée inconnue)
    expiryStatus: "RFA" | "UFA" | null;
    lengthKnown: boolean;
  };
  hypothetical?: boolean; // ajouté dans le Planner
  statusBySeason?: Partial<Record<string, Status>>; // statut prévu par saison (Planner)
  joinsFrom?: string; // ajouté dans le Planner : arrive à partir de cette saison
}

/** Le joueur fait-il partie de l'équipe cette saison-là ? (faux pour une arrivée future) */
export const presentIn = (p: Player, season: string) => !p.joinsFrom || p.joinsFrom <= season;
export interface Season { id: string; cap: number; floor: number | null; capSource: string }
export interface League {
  name: string;
  currentSeason: string;
  seasons: Season[];
  rules: {
    countedStatuses: Status[];
    roster: {
      minTotal: number; maxTotal: number; maxIR: number; maxMinors: number;
    };
    floorRatio: number;
  };
}

export const STATUS_LABEL: Record<Status, string> = {
  ACTIVE: "Effectif", IR: "IR", MINORS: "Minor spot",
};

/** Cap hit d'un joueur pour une saison. `undefined` = contrat inconnu pour cette saison. `0` = contrat terminé. */
export function capHitFor(p: Player, season: string, seasons: Season[]): number | undefined {
  const y = p.contract.years.find((c) => c.season === season);
  if (y) return y.capHit;
  if (!p.contract.lengthKnown) return undefined;
  void seasons;
  return 0; // au-delà de la fin connue du contrat
}

/** Statut projeté d'un joueur pour une saison future.
 *  Hypothèse : l'IR est temporaire, donc un joueur à l'IR revient dans l'effectif les saisons suivantes. */
export function projectedStatus(p: Player, season: string, current: string): Status {
  const planned = p.statusBySeason?.[season];
  if (planned) return planned;
  if (season === current) return p.status;
  if (p.status === "IR") return "ACTIVE";
  return p.status;
}

export function counts(status: Status, league: League) {
  return league.rules.countedStatuses.includes(status);
}

export interface SeasonSummary {
  season: Season;
  total: number;          // cap hits connus qui comptent
  space: number;          // cap - total
  floor: number;
  unknownCount: number;   // joueurs qui comptent mais dont le contrat est inconnu pour cette saison
  unknownNames: string[];
  unknownAtCurrent: number; // somme des salaires actuels des contrats inconnus (hypothèse « reconduit au même salaire »)
  expiring: { name: string; status: "RFA" | "UFA" | null; capHit: number }[]; // contrats qui se terminent à la fin de cette saison
}

export function seasonSummary(players: Player[], league: League, seasonId: string): SeasonSummary {
  const season = league.seasons.find((s) => s.id === seasonId)!;
  let total = 0;
  const unknownNames: string[] = [];
  let unknownAtCurrent = 0;
  const expiring: SeasonSummary["expiring"] = [];
  for (const p of players) {
    const st = projectedStatus(p, seasonId, league.currentSeason);
    const hit = capHitFor(p, seasonId, league.seasons);
    if (p.contract.endSeason === seasonId && hit) {
      expiring.push({ name: p.name, status: p.contract.expiryStatus, capHit: hit });
    }
    if (!counts(st, league)) continue;
    if (hit === undefined) {
      unknownNames.push(p.name);
      unknownAtCurrent += p.contract.years[0]?.capHit ?? 0;
    }
    else total += hit;
  }
  const floor = season.floor ?? Math.round(season.cap * league.rules.floorRatio);
  return {
    season, total, space: season.cap - total, floor,
    unknownCount: unknownNames.length, unknownNames, unknownAtCurrent, expiring,
  };
}

export function projection(players: Player[], league: League): SeasonSummary[] {
  return league.seasons.map((s) => seasonSummary(players, league, s.id));
}

export interface RosterCheck { label: string; value: number; max?: number; min?: number; ok: boolean }

export function rosterChecks(players: Player[], league: League): RosterCheck[] {
  const r = league.rules.roster;
  const cur = league.currentSeason;
  const n = (st: Status) => players.filter((p) => p.status === st && presentIn(p, cur)).length;
  const checks: RosterCheck[] = [
    { label: "Effectif", value: n("ACTIVE"), min: r.minTotal, max: r.maxTotal, ok: false },
    { label: "IR", value: n("IR"), max: r.maxIR, ok: false },
    { label: "Minor spot", value: n("MINORS"), max: r.maxMinors, ok: false },
  ];
  for (const c of checks) c.ok = (c.max === undefined || c.value <= c.max) && (c.min === undefined || c.value >= c.min);
  return checks;
}

export type AlertLevel = "danger" | "warning" | "info";
export interface Alert { level: AlertLevel; title: string; detail?: string }

export const fmtM = (n: number) =>
  `${n < 0 ? "−" : ""}${(Math.abs(n) / 1e6).toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M$`;

export function alerts(players: Player[], league: League): Alert[] {
  const out: Alert[] = [];
  const cur = seasonSummary(players, league, league.currentSeason);

  // 1. Limites de joueurs
  for (const c of rosterChecks(players, league)) {
    if (!c.ok) {
      const lim = c.max !== undefined && c.value > c.max ? `max ${c.max}` : `min ${c.min}`;
      out.push({ level: "danger", title: `Limite de joueurs dépassée : ${c.label} = ${c.value} (${lim})` });
    }
  }
  // 2. Plafond de la saison en cours
  if (cur.space < 0) out.push({ level: "danger", title: `Plafond dépassé de ${fmtM(-cur.space)} en ${cur.season.id}` });
  if (cur.total < cur.floor) out.push({ level: "warning", title: `Sous le plancher (${fmtM(cur.floor)}) en ${cur.season.id}` });

  // 3. Retours de l'IR
  const ir = players.filter((p) => p.status === "IR");
  for (const p of ir) {
    const hit = capHitFor(p, league.currentSeason, league.seasons) ?? 0;
    const after = cur.space - hit;
    if (after < 0) out.push({ level: "warning", title: `Retour de ${p.name} de l'IR : espace ${fmtM(after)}`,
      detail: `Son salaire (${fmtM(hit)}) recompterait dans le plafond.` });
  }
  if (ir.length > 1) {
    const all = ir.reduce((s, p) => s + (capHitFor(p, league.currentSeason, league.seasons) ?? 0), 0);
    if (cur.space - all < 0) out.push({ level: "warning", title: `Si tous les joueurs de l'IR reviennent : espace ${fmtM(cur.space - all)}` });
  }
  // 4. Saisons futures (cap crunch)
  for (const s of projection(players, league).slice(1)) {
    if (s.space < 0) out.push({ level: "danger", title: `Cap crunch ${s.season.id} : ${fmtM(s.space)}`,
      detail: s.unknownCount ? `Et ${s.unknownCount} contrat(s) encore inconnu(s) — la réalité sera pire.` : undefined });
  }
  // 5. Contrats à renouveler à la fin de la saison en cours
  if (cur.expiring.length) {
    out.push({ level: "info", title: `${cur.expiring.length} contrat(s) se terminent après ${cur.season.id}`,
      detail: cur.expiring.map((e) => `${e.name} (${e.status ?? "?"})`).join(", ") });
  }
  // 6. Minor spot : admissibilité
  const notEligible = players.filter((p) => p.status === "MINORS" && !p.minorsEligible);
  if (notEligible.length) out.push({ level: "warning", title: `Non admissible(s) au minor spot : ${notEligible.map((p) => p.name).join(", ")}`,
    detail: "Plus de 165 PJ (125 pour un gardien) : Fantrax refuserait ce mouvement." });
  // 7. Données manquantes
  const unknown = players.filter((p) => !p.contract.lengthKnown && counts(p.status === "IR" ? "ACTIVE" : p.status, league));
  if (unknown.length) out.push({ level: "info", title: `Durée de contrat inconnue pour ${unknown.length} joueur(s) de l'effectif`,
    detail: "À compléter avec PuckPedia : " + unknown.map((p) => p.name).join(", ") });
  return out;
}
