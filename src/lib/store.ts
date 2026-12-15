// Données partagées par les écrans (chargées une fois, au build).
import leagueJson from "@/data/league.json";
import fantraxJson from "@/data/fantrax.json";
import contractsJson from "@/data/contracts.json";
import { buildPlayers, ContractEntry, FantraxData } from "./data";
import { League, projection } from "./cap";

export const league = leagueJson as unknown as League & {
  myTeamId: string; fantraxLeagueId: string; tradeDeadline: string; logoOverrides?: Record<string, string>;
};
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const RAW_FX = fantraxJson as unknown as FantraxData;
// Logos choisis à la main (league.json → logoOverrides) : remplacent ceux de Fantrax (ex. logos de Noël temporaires).
export const FX: FantraxData = {
  ...RAW_FX,
  teams: RAW_FX.teams.map((t) => (league.logoOverrides?.[t.id] ? { ...t, logo: `${BASE_PATH}/${league.logoOverrides[t.id]}` } : t)),
};
export const CONTRACTS = contractsJson.players as Record<string, ContractEntry>;
export const CONTRACTS_DATE = (contractsJson as { updatedAt?: string }).updatedAt ?? "";
export const TEAMS = [...FX.teams].sort((a, b) => a.name.localeCompare(b.name, "fr"));
export const PLAYERS_BY_TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, buildPlayers(t, CONTRACTS, league)]));
export const PROJ_BY_TEAM = Object.fromEntries(TEAMS.map((t) => [t.id, projection(PLAYERS_BY_TEAM[t.id], league)]));
export const syncedLabel = new Date(FX.syncedAt).toLocaleString("fr-CA", { dateStyle: "long", timeStyle: "short", timeZone: "America/Toronto" });
export const initials = (name: string) => name.split(/\s+/).filter((w) => /^[A-ZÀ-Ý]/.test(w)).map((w) => w[0]).join("").slice(0, 3);

// Navigation par l'adresse : #/ (accueil) · #/equipe/<id> · #/equipe/<id>/agents-libres
export type Route = { view: "home" } | { view: "team"; teamId: string; tab: "roster" | "fa" };
export function parseRoute(hash: string): Route {
  const m = hash.match(/^#\/equipe\/([^/?]+)(\/agents-libres)?/);
  if (m && TEAMS.some((t) => t.id === m[1])) return { view: "team", teamId: m[1], tab: m[2] ? "fa" : "roster" };
  return { view: "home" };
}
export const routeHash = (r: Route) => (r.view === "home" ? "#/" : `#/equipe/${r.teamId}${r.tab === "fa" ? "/agents-libres" : ""}`);
