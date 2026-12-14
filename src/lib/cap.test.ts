import { describe, expect, it } from "vitest";
import leagueJson from "@/data/league.json";
import fantraxJson from "@/data/fantrax.json";
import contractsJson from "@/data/contracts.json";
import { alerts, capHitFor, League, Player, projection, rosterChecks, seasonSummary } from "./cap";
import { buildPlayers, ContractEntry, FantraxData } from "./data";

const league = leagueJson as unknown as League & { myTeamId: string };
const team = (fantraxJson as unknown as FantraxData).teams.find((t) => t.id === league.myTeamId)!;
const players: Player[] = buildPlayers(team, contractsJson.players as Record<string, ContractEntry>, league);
const teamJson = { fantraxCapUsed: team.capUsed! };
const clone = () => structuredClone(players);

describe("plafond — saison en cours", () => {
  it("reproduit exactement le total de Fantrax (alignement)", () => {
    const s = seasonSummary(players, league, "2026-27");
    expect(s.total).toBe(teamJson.fantraxCapUsed);
    expect(s.space).toBe(145_000_000 - 133_130_825);
    expect(s.unknownCount).toBe(0);
  });

  it("l'IR et les mineures ne comptent pas", () => {
    const ps = clone();
    const bedard = ps.find((p) => p.name === "Connor Bedard")!;
    expect(bedard.status).toBe("IR");
    bedard.status = "ACTIVE";
    expect(seasonSummary(ps, league, "2026-27").total).toBe(133_130_825 + 15_000_000);
  });
});

describe("projections", () => {
  it("un contrat de durée connue vaut 0 après sa fin", () => {
    const levi = players.find((p) => p.name === "Devon Levi")!;
    expect(capHitFor(levi, "2026-27", league.seasons)).toBe(812_500);
    expect(capHitFor(levi, "2027-28", league.seasons)).toBe(0);
  });

  it("PuckPedia : la prolongation de Newhook (5,55 M$) est prise en compte", () => {
    const newhook = players.find((p) => p.name === "Alex Newhook")!;
    expect(capHitFor(newhook, "2027-28", league.seasons)).toBe(5_550_000);
    expect(newhook.contract.endSeason).toBe("2030-31");
  });

  it("un joueur sans contrat connu est signalé, pas compté à 0", () => {
    const ps = structuredClone(players);
    const meier = ps.find((p) => p.name === "Timo Meier")!;
    meier.contract = { years: meier.contract.years.slice(0, 1), endSeason: null, expiryStatus: null, lengthKnown: false };
    expect(capHitFor(meier, "2027-28", league.seasons)).toBeUndefined();
    expect(seasonSummary(ps, league, "2027-28").unknownNames).toContain("Timo Meier");
  });

  it("tous les joueurs payés de Torpédo ont un contrat connu", () => {
    const unknown = players.filter((p) => p.contract.years[0].capHit > 0 && !p.contract.lengthKnown).map((p) => p.name);
    expect(unknown).toEqual([]);
  });

  it("les joueurs à l'IR sont projetés de retour les saisons suivantes", () => {
    const s = seasonSummary(players, league, "2027-28");
    // Bedard (15 M$) et Byram (12,5 M$) comptent en 27-28
    const p = projection(players, league);
    expect(p).toHaveLength(5);
    expect(s.total).toBeGreaterThanOrEqual(15_000_000 + 12_500_000);
  });
});

describe("limites de joueurs et alertes", () => {
  it("effectif 27/27, IR 3/3, minor spot 15/15 : tout est dans les limites", () => {
    const c = rosterChecks(players, league);
    expect(c.map((x) => [x.label, x.value])).toEqual([["Effectif", 27], ["IR", 3], ["Minor spot", 15]]);
    expect(c.every((x) => x.ok)).toBe(true);
  });

  it("la distinction actif / réserve n'existe plus", () => {
    expect(players.some((p) => (p.status as string) === "RESERVE")).toBe(false);
  });

  it("un 28e joueur dans l'alignement déclenche une alerte", () => {
    const ps = clone();
    ps.find((p) => p.name === "Ryker Lee")!.status = "ACTIVE";
    expect(alerts(ps, league).some((a) => a.level === "danger" && a.title.includes("Effectif = 28"))).toBe(true);
  });

  it("alerte sur le retour de Bedard de l'IR (−3,13 M$)", () => {
    const a = alerts(players, league).find((x) => x.title.includes("Connor Bedard"));
    expect(a?.title).toContain("−3,13 M$");
  });

  it("un 4e joueur à l'IR dépasse la limite", () => {
    const ps = clone();
    ps.find((p) => p.name === "Timo Meier")!.status = "IR";
    expect(rosterChecks(ps, league).find((c) => c.label === "IR")!.ok).toBe(false);
  });
});

import { readFileSync } from "node:fs";
import changelog from "@/data/changelog.json";
describe("version", () => {
  it("le fichier VERSION correspond à la dernière entrée du changelog du site", () => {
    expect(readFileSync("VERSION", "utf8").trim()).toBe(changelog[0].version);
  });
});
