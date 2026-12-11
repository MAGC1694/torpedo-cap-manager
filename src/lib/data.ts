// Assemble les joueurs d'une équipe : alignement + salaire actuel = Fantrax (synchro quotidienne),
// années futures = src/data/contracts.json.
import type { League, Player, Pos, Status } from "./cap";

export interface FantraxPlayer {
  fantraxId: string; name: string; nhlTeam: string; pos: string; status: Status;
  age: number; salary: number; gp: number | null; minorsEligible: boolean; rookie: boolean;
}
export interface FantraxTeam { id: string; name: string; capUsed: number | null; cap: number | null; floor: number | null; players: FantraxPlayer[] }
export interface FantraxData { syncedAt: string; leagueId: string; teams: FantraxTeam[] }
export interface ContractEntry {
  name?: string;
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
