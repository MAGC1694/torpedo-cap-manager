// Assemble les joueurs d'une équipe : alignement + salaire actuel = Fantrax (synchro quotidienne),
// années futures = src/data/contracts.json.
import type { League, Player, Pos, Status } from "./cap";

export interface FantraxPlayer {
  fantraxId: string; name: string; nhlTeam: string; pos: string; status: Status;
  age: number; salary: number; gp: number | null; minorsEligible: boolean; rookie: boolean;
}
export interface FantraxTeam { id: string; name: string; shortName?: string; logo?: string; capUsed: number | null; cap: number | null; floor: number | null; players: FantraxPlayer[] }
export interface FantraxData { syncedAt: string; leagueId: string; teams: FantraxTeam[] }
export interface ContractEntry {
  name?: string;
  nhlTeam?: string;   // slug PuckPedia de l'équipe LNH
  pos?: string;
  age?: number;
  aliasOf?: string;   // même joueur, nom différent entre Fantrax et PuckPedia
  years: { season: string; capHit: number }[];
  endSeason: string | null;
  expiryStatus: "RFA" | "UFA" | null;
  source: string;
}

export const normName = (n: string) =>
  n.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");

export function buildPlayers(team: FantraxTeam, contracts: Record<string, ContractEntry>, league: League): Player[] {
  const cur = league.currentSeason;
  return team.players.map((fp) => {
    const c = contracts[normName(fp.name)];
    const years = [{ season: cur, capHit: fp.salary, source: "fantrax" }];
    let lengthKnown = false;
    if (c) {
      // Si PuckPedia et Fantrax ne s'entendent pas sur la saison en cours (retenue de salaire, etc.),
      // on garde la durée de PuckPedia mais le montant de Fantrax (le salaire de la ligue).
      const ppCur = c.years.find((y) => y.season === cur)?.capHit;
      const aligned = ppCur === undefined || ppCur === fp.salary;
      for (const y of c.years) {
        if (y.season > cur) years.push({ season: y.season, capHit: aligned ? y.capHit : fp.salary, source: aligned ? c.source : `${c.source} (montant Fantrax)` });
      }
      // un contrat dont la fin est déjà passée (ex. prolongation signée depuis) n'est plus fiable
      lengthKnown = !!c.endSeason && c.endSeason >= cur;
    }
    return {
      id: fp.fantraxId,
      name: fp.name,
      nhlTeam: fp.nhlTeam,
      pos: (["F", "D", "G"].includes(fp.pos) ? fp.pos : "F") as Pos,
      status: fp.status,
      age: fp.age,
      minorsEligible: fp.minorsEligible,
      rookie: fp.rookie,
      contract: {
        years: lengthKnown ? years : years.slice(0, 1),
        endSeason: lengthKnown ? c!.endSeason : null,
        expiryStatus: lengthKnown ? c!.expiryStatus : null,
        lengthKnown,
      },
    };
  });
}

const NHL_ABBR: Record<string, string> = {
  "anaheim-ducks": "ANA", "boston-bruins": "BOS", "buffalo-sabres": "BUF", "calgary-flames": "CGY", "carolina-hurricanes": "CAR",
  "chicago-blackhawks": "CHI", "colorado-avalanche": "COL", "columbus-blue-jackets": "CBJ", "dallas-stars": "DAL",
  "detroit-red-wings": "DET", "edmonton-oilers": "EDM", "florida-panthers": "FLA", "los-angeles-kings": "LAK",
  "minnesota-wild": "MIN", "montreal-canadiens": "MTL", "nashville-predators": "NSH", "new-jersey-devils": "NJD",
  "new-york-islanders": "NYI", "new-york-rangers": "NYR", "ottawa-senators": "OTT", "philadelphia-flyers": "PHI",
  "pittsburgh-penguins": "PIT", "san-jose-sharks": "SJS", "seattle-kraken": "SEA", "st-louis-blues": "STL",
  "tampa-bay-lightning": "TBL", "toronto-maple-leafs": "TOR", "utah-mammoth": "UTA", "vancouver-canucks": "VAN",
  "vegas-golden-knights": "VGK", "washington-capitals": "WSH", "winnipeg-jets": "WPG",
};

/** Joueurs LNH sous contrat (PuckPedia) qui ne sont dans aucune équipe de la ligue : les agents libres Fantrax. */
export function freeAgents(fx: FantraxData, contracts: Record<string, ContractEntry>, league: League): Player[] {
  const taken = new Set(fx.teams.flatMap((t) => t.players.map((p) => normName(p.name))));
  const out: Player[] = [];
  for (const [k, c] of Object.entries(contracts)) {
    if (taken.has(k) || c.aliasOf || !c.name || !c.years.length) continue;
    const cur = c.years.find((y) => y.season === league.currentSeason);
    out.push({
      id: `fa-${k}`, name: c.name, nhlTeam: NHL_ABBR[c.nhlTeam ?? ""] ?? "—",
      pos: (["F", "D", "G"].includes(c.pos ?? "") ? c.pos : "F") as Pos, status: "ACTIVE", age: c.age ?? 0,
      minorsEligible: false, rookie: false,
      contract: {
        years: c.years.filter((y) => y.season >= league.currentSeason).map((y) => ({ ...y, source: "puckpedia (agent libre)" })),
        endSeason: c.endSeason, expiryStatus: c.expiryStatus, lengthKnown: !!cur || c.years.some((y) => y.season > league.currentSeason),
      },
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
