import { describe, expect, it } from "vitest";
import leagueJson from "@/data/league.json";
import teamJson from "@/data/torpedo.json";
import { alerts, capHitFor, League, Player, projection, rosterChecks, seasonSummary } from "./cap";

const league = leagueJson as League;
const players = teamJson.players as Player[];
const clone = () => structuredClone(players);

describe("plafond — saison en cours", () => {
  it("reproduit exactement le total de Fantrax (actifs + réserve)", () => {
    const s = seasonSummary(players, league, "2026-27");
    expect(s.total).toBe(teamJson.fantraxCapUsed);
    expect(s.space).toBe(145_000_000 - 133_130_825);
    expect(s.unknownCount).toBe(0);
  });

  it("l'IR et les mineures ne comptent pas", () => {
    const ps = clone();
    const bedard = ps.find((p) => p.name === "Connor Bedard")!;
    expect(bedard.status).toBe("IR");
    bedard.status = "RESERVE";
    expect(seasonSummary(ps, league, "2026-27").total).toBe(133_130_825 + 15_000_000);
  });
});

describe("projections", () => {
  it("un contrat de durée connue vaut 0 après sa fin", () => {
    const newhook = players.find((p) => p.name === "Alex Newhook")!;
    expect(capHitFor(newhook, "2026-27", league.seasons)).toBe(2_900_000);
    expect(capHitFor(newhook, "2027-28", league.seasons)).toBe(0);
  });

  it("un contrat de durée inconnue est signalé, pas compté à 0", () => {
    const meier = players.find((p) => p.name === "Timo Meier")!;
    expect(capHitFor(meier, "2027-28", league.seasons)).toBeUndefined();
    expect(seasonSummary(players, league, "2027-28").unknownNames).toContain("Timo Meier");
  });

  it("les joueurs à l'IR sont projetés de retour les saisons suivantes", () => {
    const s = seasonSummary(players, league, "2027-28");
    // Bedard (15 M$) et Byram (12,5 M$) comptent en 27-28
    const p = projection(players, league);
    expect(p).toHaveLength(5);
    expect(s.total).toBeGreaterThanOrEqual(15_000_000 + 12_500_000);
  });
});

describe("alignement et alertes", () => {
  it("détecte les 13 attaquants actifs (max 12)", () => {
    const f = rosterChecks(players, league).find((c) => c.label === "F actifs")!;
    expect(f.value).toBe(13);
    expect(f.ok).toBe(false);
    expect(alerts(players, league).some((a) => a.level === "danger" && a.title.includes("F actifs"))).toBe(true);
  });

  it("alerte sur le retour de Bedard de l'IR (−3,13 M$)", () => {
    const a = alerts(players, league).find((x) => x.title.includes("Connor Bedard"));
    expect(a?.title).toContain("−3,13 M$");
  });

  it("mettre seulement un attaquant en réserve ne suffit pas (réserve 8 > 7)", () => {
    const ps = clone();
    ps.find((p) => p.name === "Brad Marchand")!.status = "RESERVE";
    const r = rosterChecks(ps, league).find((c) => c.label === "Réserve")!;
    expect(r.ok).toBe(false);
  });

  it("échanger un attaquant actif avec Chychrun (réserve) rend l'alignement légal", () => {
    const ps = clone();
    ps.find((p) => p.name === "Brad Marchand")!.status = "RESERVE";
    ps.find((p) => p.name === "Jakob Chychrun")!.status = "ACTIVE";
    expect(rosterChecks(ps, league).every((c) => c.ok)).toBe(true);
  });
});
