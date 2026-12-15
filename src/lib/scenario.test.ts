import { describe, expect, it } from "vitest";
import leagueJson from "@/data/league.json";
import fantraxJson from "@/data/fantrax.json";
import contractsJson from "@/data/contracts.json";
import { capHitFor, League, projectedStatus, rosterChecks, seasonSummary } from "./cap";
import { buildPlayers, ContractEntry, FantraxData } from "./data";
import { applyScenario, emptyScenario, migrateScenario, parseMoney, predictAllExpiring } from "./scenario";

const league = leagueJson as unknown as League & { myTeamId: string };
const team = (fantraxJson as unknown as FantraxData).teams.find((t) => t.id === league.myTeamId)!;
const base = buildPlayers(team, contractsJson.players as Record<string, ContractEntry>, league);
const id = (name: string) => base.find((p) => p.name === name)!.id;
const sc = () => emptyScenario(league.myTeamId, "test");

describe("Planner", () => {
  it("n'altère jamais l'alignement réel", () => {
    const s = sc();
    s.released.push(id("Timo Meier"));
    s.salaryEdits[id("Connor Bedard")] = { "2027-28": 1 };
    applyScenario(base, s, league);
    expect(base.find((p) => p.name === "Timo Meier")).toBeDefined();
    expect(capHitFor(base.find((p) => p.name === "Connor Bedard")!, "2027-28", league.seasons)).toBe(15_000_000);
  });

  it("prédiction RFA : Levi re-signé 2 ans à 2 M$, marquée RFA", () => {
    const s = sc();
    s.extensions[id("Devon Levi")] = { capHit: 2_000_000, years: 2 };
    const levi = applyScenario(base, s, league).find((p) => p.name === "Devon Levi")!;
    expect(capHitFor(levi, "2027-28", league.seasons)).toBe(2_000_000);
    expect(capHitFor(levi, "2028-29", league.seasons)).toBe(2_000_000);
    expect(capHitFor(levi, "2029-30", league.seasons)).toBe(0);
    expect(levi.contract.years.find((y) => y.season === "2027-28")!.predicted).toBe("RFA");
  });

  it("modifier un salaire change le plafond de la saison", () => {
    const s = sc();
    s.salaryEdits[id("Bowen Byram")] = { "2027-28": 8_000_000 };
    const before = seasonSummary(base, league, "2027-28").total;
    const after = seasonSummary(applyScenario(base, s, league), league, "2027-28").total;
    expect(before - after).toBe(4_500_000);
  });

  it("monter un espoir du minor spot à partir de 27-28 seulement", () => {
    const s = sc();
    s.moves[id("Carter Bear")] = [{ status: "ACTIVE", from: "2027-28" }];
    const ps = applyScenario(base, s, league);
    const bear = ps.find((p) => p.name === "Carter Bear")!;
    expect(bear.status).toBe("MINORS");
    expect(projectedStatus(bear, "2027-28", league.currentSeason)).toBe("ACTIVE");
    expect(seasonSummary(ps, league, "2026-27").total).toBe(seasonSummary(base, league, "2026-27").total);
  });

  it("sortir Bedard de l'IR maintenant : +15 M$ et effectif 28", () => {
    const s = sc();
    s.moves[id("Connor Bedard")] = [{ status: "ACTIVE", from: "2026-27" }];
    const ps = applyScenario(base, s, league);
    expect(seasonSummary(ps, league, "2026-27").total - seasonSummary(base, league, "2026-27").total).toBe(15_000_000);
    expect(rosterChecks(ps, league).find((c) => c.label === "Effectif")!.ok).toBe(false);
  });

  it("prédire toutes les échéances au même salaire", () => {
    const s = sc();
    s.extensions = predictAllExpiring(base, s, league);
    const newhook = applyScenario(base, s, league).find((p) => p.name === "Alex Newhook")!;
    expect(Object.keys(s.extensions).length).toBeGreaterThan(5);
    expect(newhook.contract.endSeason).toBe("2030-31"); // contrat jusqu'à la fin de la fenêtre : rien à prédire
  });

  it("migre les anciens scénarios", () => {
    const m = migrateScenario({ id: "x", teamId: "t", name: "Ancien", statuses: { a: "IR" }, released: [], signings: [] }, "2026-27");
    expect(m.moves.a).toEqual([{ status: "IR", from: "2026-27" }]);
  });

  it("lit les salaires saisis", () => {
    expect(parseMoney("6,25")).toBe(6_250_000);
    expect(parseMoney("6250000")).toBe(6_250_000);
    expect(parseMoney("0.875 M$")).toBe(875_000);
    expect(parseMoney("abc")).toBeNull();
  });
});

import { parseRoute, routeHash, TEAMS } from "./store";
describe("navigation", () => {
  it("lit et écrit l'adresse des écrans", () => {
    const id = TEAMS[0].id;
    expect(parseRoute("")).toEqual({ view: "home" });
    expect(parseRoute(`#/equipe/${id}`)).toEqual({ view: "team", teamId: id, tab: "roster" });
    expect(parseRoute(`#/equipe/${id}/agents-libres`)).toEqual({ view: "team", teamId: id, tab: "fa" });
    expect(parseRoute("#/equipe/inconnue")).toEqual({ view: "home" });
    expect(routeHash({ view: "team", teamId: id, tab: "fa" })).toBe(`#/equipe/${id}/agents-libres`);
  });
});

import { decodePlan, encodePlan } from "./scenario";
describe("lien de partage", () => {
  it("encode puis décode un scénario sans perte", async () => {
    const s = sc();
    s.name = "Échange Meier";
    s.moves[id("Bowen Byram")] = [{ status: "ACTIVE", from: "2027-28" }];
    s.extensions[id("Devon Levi")] = { capHit: 2_500_000, years: 2 };
    s.salaryEdits[id("Timo Meier")] = { "2027-28": 7_000_000 };
    const code = await encodePlan(s);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = await decodePlan(code, league.currentSeason);
    expect(back).toEqual(s);
  });
  it("refuse un lien abîmé", async () => {
    expect(await decodePlan("pas-un-plan", league.currentSeason)).toBeNull();
  });
  it("l'adresse avec ?plan= garde la bonne équipe", () => {
    const team = TEAMS[0].id;
    expect(parseRoute(`#/equipe/${team}?plan=abc`)).toEqual({ view: "team", teamId: team, tab: "roster" });
  });
});

import { withMove } from "./scenario";
describe("glisser-déposer", () => {
  const meier = () => base.find((p) => p.name === "Timo Meier")!;
  it("IR maintenant puis retour en 27-28 : deux mouvements conservés", () => {
    let s = sc();
    s = withMove(s, meier(), "IR", "2026-27", league);
    s = withMove(s, meier(), "ACTIVE", "2027-28", league);
    const m = applyScenario(base, s, league).find((p) => p.name === "Timo Meier")!;
    expect(projectedStatus(m, "2026-27", league.currentSeason)).toBe("IR");
    expect(projectedStatus(m, "2027-28", league.currentSeason)).toBe("ACTIVE");
    expect(s.moves[meier().id]).toHaveLength(2);
  });
  it("remettre un joueur là où il était annule le mouvement", () => {
    let s = sc();
    s = withMove(s, meier(), "IR", "2026-27", league);
    s = withMove(s, meier(), "ACTIVE", "2026-27", league);
    expect(s.moves[meier().id]).toBeUndefined();
  });
  it("Byram (IR) placé dans l'effectif dès maintenant", () => {
    const byram = base.find((p) => p.name === "Bowen Byram")!;
    const s = withMove(sc(), byram, "ACTIVE", "2026-27", league);
    expect(applyScenario(base, s, league).find((p) => p.id === byram.id)!.status).toBe("ACTIVE");
  });
});
