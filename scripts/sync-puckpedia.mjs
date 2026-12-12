// Relevé des contrats PuckPedia (mêmes 32 pages d'équipes que le relevé manuel du 11 déc. 2026).
// Lancé SEULEMENT à la demande (workflow « Relevé PuckPedia »), jamais en automatique.
// Écrit src/data/contracts.json : tous les contrats LNH (joueurs de la ligue ET agents libres).
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "node-html-parser";

const OUT = new URL("../src/data/contracts.json", import.meta.url);
const FANTRAX = new URL("../src/data/fantrax.json", import.meta.url);
const CURRENT = 2026; // première année de la saison en cours (2026-27)

const TEAMS = ("anaheim-ducks boston-bruins buffalo-sabres calgary-flames carolina-hurricanes chicago-blackhawks colorado-avalanche "
  + "columbus-blue-jackets dallas-stars detroit-red-wings edmonton-oilers florida-panthers los-angeles-kings minnesota-wild "
  + "montreal-canadiens nashville-predators new-jersey-devils new-york-islanders new-york-rangers ottawa-senators "
  + "philadelphia-flyers pittsburgh-penguins san-jose-sharks seattle-kraken st-louis-blues tampa-bay-lightning "
  + "toronto-maple-leafs utah-mammoth vancouver-canucks vegas-golden-knights washington-capitals winnipeg-jets").split(" ");

export const norm = (n) => n.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const label = (y) => `${y}-${String(y + 1).slice(2)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Extrait les contrats d'une page d'équipe PuckPedia. */
export function parseTeamPage(html, nhlTeam) {
  const out = {};
  for (const tr of parse(html).querySelectorAll("tr")) {
    const cells = tr.childNodes.filter((c) => c.tagName === "TD" || c.tagName === "TH")
      .map((c) => c.text.replace(/\s+/g, " ").trim());
    if (!cells.length || !/ age\s?\d+/.test(" " + cells[0])) continue;
    const m = cells[0].match(/^(.+?), (.+?) age\s?(\d+)/);
    if (!m) continue;
    const name = `${m[2].replace(/\s+(A|C)$/, "").trim()} ${m[1].trim()}`;
    const posRaw = (cells[0].match(/pos\s?([A-Z,]+)/) ?? [])[1] ?? "";
    const pos = /G/.test(posRaw) ? "G" : /^D/.test(posRaw) ? "D" : "F";
    const age = +m[3];
    const caps = [];
    let st = null, fa = null;
    for (const c of cells.slice(1)) {
      const s = c.match(/(UFA|RFA)(?:\s*(\d{4}))?/);
      if (s) { st = s[1]; fa = s[2] ? +s[2] : null; break; }
      const d = c.match(/^\$([\d,]+)/);
      if (d) caps.push(+d[1].replace(/,/g, ""));
    }
    while (caps.length && caps[caps.length - 1] === 0) caps.pop();
    if (!caps.length) continue;
    let last;
    if (st) { last = (fa ?? CURRENT + caps.length) - 1; } else { last = CURRENT + caps.length - 1; }
    while (caps.length < last - CURRENT + 1) caps.push(caps[caps.length - 1]);
    caps.length = last - CURRENT + 1;
    const k = norm(name);
    if (out[k] && out[k].years.length >= caps.length) continue;
    out[k] = {
      name, nhlTeam, pos, age,
      years: caps.map((capHit, i) => ({ season: label(CURRENT + i), capHit })),
      endSeason: label(last), expiryStatus: st, source: "puckpedia",
    };
  }
  return out;
}

async function main() {
  const all = {};
  for (const slug of TEAMS) {
    const res = await fetch(`https://puckpedia.com/team/${slug}`, {
      headers: { "User-Agent": "torpedo-cap-manager (usage personnel, releve ponctuel)" },
    });
    if (!res.ok) throw new Error(`${slug}: HTTP ${res.status}`);
    const found = parseTeamPage(await res.text(), slug);
    Object.assign(all, found);
    console.log(`${slug.padEnd(24)} ${Object.keys(found).length} contrats`);
    await sleep(1500); // rythme d'une personne qui navigue
  }
  if (Object.keys(all).length < 800) throw new Error(`Trop peu de contrats (${Object.keys(all).length}) : page modifiée ?`);

  // Alias pour les joueurs de la ligue dont le nom diffère (Tommy/Thomas Novak, JJ/John Jason Peterka…) :
  // même nom de famille + même salaire.
  const fx = JSON.parse(readFileSync(FANTRAX, "utf8"));
  let aliases = 0;
  for (const t of fx.teams) for (const p of t.players) {
    const k = norm(p.name);
    if (all[k] || !p.salary) continue;
    const last = norm(p.name.split(" ").slice(-1)[0]);
    const c = Object.entries(all).filter(([kk, e]) => kk.endsWith(last) && e.years[0]?.capHit === p.salary);
    if (c.length === 1) { all[k] = { ...c[0][1], aliasOf: c[0][0] }; aliases++; }
  }

  const players = Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b)));
  const doc = {
    _note: "Contrats LNH relevés sur PuckPedia (pages d'équipes), à la demande. Clé = nom normalisé. Saison en cours : salaire Fantrax. "
      + "Si PuckPedia et Fantrax diffèrent pour la saison en cours, la durée vient de PuckPedia et le montant de Fantrax.",
    updatedAt: new Date().toISOString().slice(0, 10),
    players,
  };
  writeFileSync(OUT, JSON.stringify(doc, null, 1) + "\n");
  console.log(`OK — ${Object.keys(players).length} contrats (dont ${aliases} alias de noms)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
