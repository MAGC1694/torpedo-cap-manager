// Synchronise les alignements des 12 équipes depuis Fantrax (ligue publique, sans connexion).
// Écrit src/data/fantrax.json. Lancé chaque nuit par GitHub Actions (ou à la main : node scripts/sync-fantrax.mjs).
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";

const LEAGUE_ID = JSON.parse(readFileSync(new URL("../src/data/league.json", import.meta.url))).fantraxLeagueId;
const OUT = new URL("../src/data/fantrax.json", import.meta.url);
const OUT_FA = new URL("../public/data/free-agents.json", import.meta.url);
const STATUS = { "1": "ACTIVE", "2": "ACTIVE", "3": "IR", "9": "MINORS" }; // actif et réserve confondus

async function fx(method, data = {}) {
  const res = await fetch(`https://www.fantrax.com/fxpa/req?leagueId=${LEAGUE_ID}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "torpedo-cap-manager (sync quotidienne)" },
    body: JSON.stringify({ msgs: [{ method, data: { leagueId: LEAGUE_ID, ...data } }] }),
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const json = await res.json();
  if (json.pageError) throw new Error(`${method}: ${json.pageError.code}`);
  return json.responses[0].data;
}

const num = (s) => (s ? Number(String(s).replace(/[^\d.-]/g, "")) || 0 : 0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function parseRoster(d) {
  const players = [];
  for (const t of d.tables ?? []) {
    const hdr = (t.header?.cells ?? []).map((c) => c.shortName || c.name);
    const col = (name) => hdr.indexOf(name);
    for (const row of t.rows ?? []) {
      const s = row.scorer;
      if (!s) continue;
      players.push({
        fantraxId: s.scorerId,
        name: s.name,
        nhlTeam: s.teamShortName ?? "",
        pos: (s.posShortNames ?? "F").split(",")[0].trim().replace(/^(C|LW|RW)$/, "F"),
        status: STATUS[row.statusId] ?? "ACTIVE",
        fantraxStatusId: row.statusId,
        age: num(row.cells[col("Age")]?.content),
        salary: num(row.cells[col("Sal")]?.content),
        gp: num(row.cells[col("GP")]?.content),
        minorsEligible: !!s.minorsEligible,
        rookie: !!s.rookie,
      });
    }
  }
  const info = Object.fromEntries((d.miscData?.salaryInfo?.info ?? []).map((x) => [x.key, x.value]));
  return { players, capUsed: info.salaryUsed ?? null, cap: info.salaryCap ?? null, floor: info.salaryFloor ?? null };
}

export const FA_FIELDS = ["id", "name", "nhlTeam", "pos", "age", "salary", "gp", "fpts", "fpg", "rostered", "minorsEligible", "rookie"];

/** Une page de la liste des joueurs disponibles → lignes compactes (dans l'ordre de FA_FIELDS). */
export function parseFreeAgents(d) {
  const hdr = (d.tableHeader?.cells ?? []).map((c) => c.shortName || c.name);
  const col = (n) => hdr.indexOf(n);
  const rows = [];
  for (const row of d.statsTable ?? []) {
    const s = row.scorer;
    if (!s) continue;
    const c = (n) => row.cells[col(n)]?.content;
    rows.push([
      s.scorerId, s.name, s.teamShortName && s.teamShortName !== "(N/A)" ? s.teamShortName : "",
      (s.posShortNames ?? "F").split(",")[0].trim().replace(/^(C|LW|RW)$/, "F"),
      num(c("Age")), num(c("Sal")), num(c("GP")), num(c("FPts")), Number(String(c("FP/G") ?? "0").replace(",", ".")) || 0,
      num(c("Ros")), s.minorsEligible ? 1 : 0, s.rookie ? 1 : 0,
    ]);
  }
  return rows;
}

async function main() {
  const first = await fx("getTeamRosterInfo");
  const teams = first.fantasyTeams.map((t) => ({ id: t.id, name: t.name, shortName: t.shortName ?? "", logo: t.logoUrl256 ?? t.logoUrl128 ?? "" }));
  const out = [];
  for (const t of teams) {
    const d = await fx("getTeamRosterInfo", { teamId: t.id });
    const r = parseRoster(d);
    out.push({ ...t, ...r });
    console.log(`${t.name.padEnd(28)} ${String(r.players.length).padStart(3)} joueurs  ${r.capUsed?.toLocaleString("fr-CA")} $`);
    await sleep(400);
  }
  const data = { syncedAt: new Date().toISOString(), leagueId: LEAGUE_ID, teams: out };
  writeFileSync(OUT, JSON.stringify(data, null, 1) + "\n");
  console.log(`OK — ${out.length} équipes, ${out.reduce((a, t) => a + t.players.length, 0)} joueurs`);

  // Agents libres (tous les joueurs disponibles dans Fantrax), chargés à la demande par l'onglet « Agents libres »
  const fa = [];
  let page = 1, pages = 1;
  do {
    const d = await fx("getPlayerStats", { statusOrTeamFilter: "ALL_AVAILABLE", pageNumber: String(page), maxResultsPerPage: "500" });
    pages = d.paginatedResultSet?.totalNumPages ?? 1;
    fa.push(...parseFreeAgents(d));
    page++;
    await sleep(400);
  } while (page <= pages);
  mkdirSync(new URL("../public/data/", import.meta.url), { recursive: true });
  writeFileSync(OUT_FA, JSON.stringify({ syncedAt: data.syncedAt, fields: FA_FIELDS, players: fa }) + "\n");
  console.log(`OK — ${fa.length} agents libres`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
