import { initials } from "@/lib/store";

export default function TeamLogo({ name, logo, size = 40 }: { name: string; logo?: string; size?: number }) {
  return logo
    ? <img className="team-logo" src={logo} alt="" width={size} height={size} loading="lazy" />
    : <span className="team-logo fallback" style={{ width: size, height: size, fontSize: size * 0.34 }}>{initials(name)}</span>;
}
