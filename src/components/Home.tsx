"use client";

import { fmtM } from "@/lib/cap";
import { league, PLAYERS_BY_TEAM, PROJ_BY_TEAM, syncedLabel, TEAMS } from "@/lib/store";
import TeamLogo from "./TeamLogo";
import InstallButton from "./InstallButton";

export default function Home({ onPick }: { onPick: (teamId: string) => void }) {
  return (
    <main className="wrap">
      <header className="home-head">
        <div className="home-top">
          <div className="eyebrow">{league.name} · Fantrax</div>
          <InstallButton />
        </div>
        <h1>Choisis une équipe</h1>
        <div className="muted">Plafond {fmtM(league.seasons[0].cap)} · saison {league.currentSeason} · alignements synchronisés le {syncedLabel}</div>
      </header>
      <section className="team-grid">
        {TEAMS.map((t) => {
          const proj = PROJ_BY_TEAM[t.id];
          const count = PLAYERS_BY_TEAM[t.id].filter((p) => p.status === "ACTIVE").length;
          return (
            <button key={t.id} className="team-card" onClick={() => onPick(t.id)}>
              <TeamLogo name={t.name} logo={t.logo} size={64} />
              <div className="tc-name">{t.name}</div>
              <div className="tc-stats">
                <div><span className="muted">Espace {proj[0].season.id.slice(2)}</span>
                  <b className={proj[0].space < 0 ? "neg" : proj[0].space < 5e6 ? "warn-t" : "pos"}>{fmtM(proj[0].space)}</b></div>
                <div><span className="muted">Espace {proj[1].season.id.slice(2)}</span>
                  <b className={proj[1].space < 0 ? "neg" : "pos"}>{fmtM(proj[1].space)}</b></div>
                <div><span className="muted">Effectif</span><b>{count} / {league.rules.roster.maxTotal}</b></div>
              </div>
            </button>
          );
        })}
      </section>
    </main>
  );
}
