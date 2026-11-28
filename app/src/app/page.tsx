import Link from "next/link";
import type { Metadata } from "next";
import gamesData from "@/data/games.json";
import EventCountdown from "@/components/EventCountdown";
import LiveBannerStrip from "@/components/LiveBannerStrip";

export const metadata: Metadata = {
  title: "Probability Arcade — Hub",
};

const games = gamesData.map((g) => ({
  id: g.id,
  name: g.name,
  color: g.color,
  slug: g.slug,
  cost: g.cost,
  oncePerCard: (g as { oncePerCard?: boolean }).oncePerCard ?? false,
}));

const publicStations = [
  {
    id: "nav-player",
    label: "Player Profile",
    href: "/player",
    icon: "🪪",
    desc: "Scan pass for coins, tickets, Math Passport stamps & promo codes",
    accent: "#00f0ff",
    badge: "PUBLIC",
    quickLink: { label: "📺 Kiosk TV", href: "/player?kiosk=1" },
  },
  {
    id: "nav-live",
    label: "Leaderboard",
    href: "/live",
    icon: "🏆",
    desc: "Live high rollers, podium standings & booth activity feed",
    accent: "#ffb800",
    badge: "PUBLIC",
    quickLink: { label: "📺 Jumbotron TV", href: "/live?tv=1" },
  },
  {
    id: "nav-games",
    label: "Game Catalog",
    href: "/games",
    icon: "🕹️",
    desc: `Browse all ${games.length} math booths, entry costs, payouts & rules`,
    accent: "#ff007f",
    badge: "PUBLIC",
    quickLink: null,
  },
];

const crewStations = [
  {
    id: "nav-booth",
    label: "Booth Operator",
    href: "/booth",
    icon: "🎮",
    desc: "Solo & group play, persistent game lock & instant payouts",
    accent: "#39ff14",
    badge: "CREW PIN",
  },
  {
    id: "nav-cashier",
    label: "Cashier",
    href: "/cashier",
    icon: "💰",
    desc: "Register passes, load coins & apply promo vouchers",
    accent: "#ffb800",
    badge: "CREW PIN",
  },
  {
    id: "nav-prizes",
    label: "Prize Counter",
    href: "/prizes",
    icon: "🎁",
    desc: "Redeem player tickets & track live prize inventory",
    accent: "#ff007f",
    badge: "CREW PIN",
  },
  {
    id: "nav-cards",
    label: "Card Generator",
    href: "/cards",
    icon: "🃏",
    desc: "Batch-generate & print CR80 neon QR player passes",
    accent: "#00f0ff",
    badge: "CREW PIN",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-dvh flex flex-col gap-7 px-4 sm:px-6 md:px-8 py-6 md:py-10 max-w-6xl mx-auto animate-panel-in">
      {/* Arcade Marquee Hero */}
      <header
        className="relative overflow-hidden rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6"
        style={{
          background:
            "radial-gradient(circle at 12% 15%, rgba(0, 240, 255, 0.14), transparent 48%), radial-gradient(circle at 88% 85%, rgba(255, 0, 127, 0.14), transparent 48%), rgba(18, 19, 28, 0.94)",
          border: "1px solid rgba(0, 240, 255, 0.28)",
          boxShadow: "0 0 40px -14px rgba(0, 240, 255, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
        }}
      >
        <div
          className="absolute inset-x-0 top-0 h-1 crt-scanlines"
          style={{
            background: "linear-gradient(90deg, var(--primary), var(--secondary), var(--coin))",
          }}
          aria-hidden
        />

        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="label-caps px-2.5 py-1 rounded inline-flex items-center gap-1.5"
              style={{
                background: "rgba(57, 255, 20, 0.1)",
                border: "1px solid rgba(57, 255, 20, 0.35)",
                color: "var(--ok)",
              }}
            >
              <span
                className="inline-block w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ background: "var(--ok)" }}
              />
              PixelPulse Arcade
            </span>
            <span
              className="label-caps px-2.5 py-1 rounded font-mono"
              style={{
                background: "rgba(255, 184, 0, 0.12)",
                border: "1px solid rgba(255, 184, 0, 0.35)",
                color: "var(--coin)",
              }}
            >
              ₱1 = 50 Coins
            </span>
            <span
              className="label-caps px-2.5 py-1 rounded"
              style={{
                background: "rgba(255, 0, 127, 0.12)",
                border: "1px solid rgba(255, 0, 127, 0.35)",
                color: "var(--secondary)",
              }}
            >
              Math Passport
            </span>
          </div>

          <h1
            className="font-arcade leading-none tracking-tight text-white"
            style={{
              fontSize: "clamp(30px, 5vw, 52px)",
              textShadow: "0 0 28px rgba(0, 240, 255, 0.35)",
            }}
          >
            Probability <span style={{ color: "var(--primary)" }}>Arcade</span>
          </h1>
          <p className="text-sm max-w-xl" style={{ color: "var(--muted)" }}>
            Command hub for player passes, live probability booths, ticket redemptions, and real-time jumbotron displays.
          </p>
          <div className="pt-1">
            <EventCountdown compact />
          </div>
        </div>

        {/* Instant TV & Display Launchers */}
        <div className="flex flex-wrap lg:flex-col gap-2.5 shrink-0">
          <Link
            href="/live?tv=1"
            className="btn btn-primary cyber-bevel text-xs sm:text-sm px-5 justify-between gap-3"
          >
            <span>📺 Launch Jumbotron TV</span>
            <span aria-hidden>→</span>
          </Link>
          <Link
            href="/player?kiosk=1"
            className="btn btn-secondary text-xs sm:text-sm px-5 justify-between gap-3"
          >
            <span>🪪 Open Player Kiosk TV</span>
            <span aria-hidden>→</span>
          </Link>
        </div>
      </header>

      <LiveBannerStrip />

      {/* Public & Player Floor */}
      <section aria-label="Player and Public Screens" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p className="label-caps" style={{ color: "var(--primary)" }}>
            Player Floor &amp; Live Displays
          </p>
          <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
            Open Access
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {publicStations.map((s) => (
            <div
              key={s.href}
              className="group relative rounded-xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5"
              style={{
                background: "rgba(18, 19, 28, 0.92)",
                border: `1px solid ${s.accent}44`,
                boxShadow: `0 0 24px -14px ${s.accent}66, inset 0 1px 0 rgba(255,255,255,0.06)`,
              }}
            >
              <div className="h-1 w-full" style={{ background: s.accent }} aria-hidden />
              <Link
                href={s.href}
                id={s.id}
                className="p-4 sm:p-5 flex flex-col gap-3 flex-1 no-underline"
                style={{ color: "var(--text)" }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className="w-11 h-11 rounded-lg flex items-center justify-center text-2xl shrink-0"
                    style={{
                      background: `${s.accent}18`,
                      border: `1px solid ${s.accent}55`,
                    }}
                    aria-hidden
                  >
                    {s.icon}
                  </div>
                  <span
                    className="label-caps px-2 py-0.5 rounded"
                    style={{
                      fontSize: "9px",
                      background: "rgba(57, 255, 20, 0.12)",
                      color: "var(--ok)",
                      border: "1px solid rgba(57, 255, 20, 0.35)",
                    }}
                  >
                    {s.badge}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-arcade text-lg text-white group-hover:underline">
                      {s.label}
                    </h2>
                    <span className="text-base transition-transform group-hover:translate-x-1" style={{ color: s.accent }} aria-hidden>
                      →
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                    {s.desc}
                  </p>
                </div>
              </Link>

              {s.quickLink && (
                <div
                  className="px-4 py-2.5 border-t flex items-center justify-between"
                  style={{
                    background: "#0a0b10",
                    borderColor: "rgba(255, 255, 255, 0.06)",
                  }}
                >
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--dim)" }}>
                    Quick Launch
                  </span>
                  <Link
                    href={s.quickLink.href}
                    className="label-caps px-2.5 py-1 rounded no-underline transition-all hover:brightness-125"
                    style={{
                      fontSize: "10px",
                      background: `${s.accent}1a`,
                      color: s.accent,
                      border: `1px solid ${s.accent}55`,
                    }}
                  >
                    {s.quickLink.label}
                  </Link>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Crew Operations Deck */}
      <section aria-label="Crew Stations" className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <p className="label-caps" style={{ color: "var(--coin)" }}>
            Crew Operations Deck
          </p>
          <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
            PIN Protected
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {crewStations.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              id={s.id}
              className="group relative rounded-xl p-4 flex flex-col gap-3 no-underline transition-all duration-200 hover:-translate-y-0.5"
              style={{
                background: "rgba(26, 28, 41, 0.85)",
                border: "1px solid rgba(255, 255, 255, 0.08)",
                borderLeft: `3px solid ${s.accent}`,
                color: "var(--text)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xl" aria-hidden>
                  {s.icon}
                </span>
                <span
                  className="label-caps px-2 py-0.5 rounded"
                  style={{
                    fontSize: "9px",
                    background: `${s.accent}18`,
                    color: s.accent,
                    border: `1px solid ${s.accent}44`,
                  }}
                >
                  {s.badge}
                </span>
              </div>

              <div className="flex flex-col gap-1 flex-1">
                <h2 className="font-arcade text-base text-white">{s.label}</h2>
                <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                  {s.desc}
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t text-xs font-mono" style={{ borderColor: "rgba(255,255,255,0.06)", color: s.accent }}>
                <span>Open Station</span>
                <span className="transition-transform group-hover:translate-x-1" aria-hidden>→</span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Host Command Console */}
      <section aria-label="Host Admin">
        <Link
          href="/admin"
          id="nav-admin"
          className="group rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-underline transition-all duration-200 hover:-translate-y-0.5"
          style={{
            background: "linear-gradient(135deg, rgba(157, 0, 255, 0.14), rgba(18, 19, 28, 0.94))",
            border: "1px solid rgba(157, 0, 255, 0.45)",
            boxShadow: "0 0 28px -14px rgba(157, 0, 255, 0.45)",
            color: "var(--text)",
          }}
        >
          <div className="flex items-start sm:items-center gap-4">
            <div
              className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl shrink-0"
              style={{
                background: "rgba(157, 0, 255, 0.18)",
                border: "1px solid rgba(157, 0, 255, 0.5)",
              }}
              aria-hidden
            >
              ⚡
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-arcade text-lg text-white">Host Admin Console</h2>
                <span
                  className="label-caps px-2 py-0.5 rounded"
                  style={{
                    fontSize: "9px",
                    background: "rgba(157, 0, 255, 0.2)",
                    color: "#d59eff",
                    border: "1px solid rgba(157, 0, 255, 0.5)",
                  }}
                >
                  ADMIN PIN
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Manage player cards, live analytics, dynamic promo codes, bulk coin/ticket drops &amp; CSV exports.
              </p>
            </div>
          </div>

          <span
            className="btn text-xs px-4 shrink-0 self-start sm:self-center"
            style={{
              background: "rgba(157, 0, 255, 0.22)",
              color: "#e2baff",
              border: "1px solid rgba(157, 0, 255, 0.55)",
              minHeight: "38px",
            }}
          >
            Open Console →
          </span>
        </Link>
      </section>

      {/* Interactive Booth Quick-Launch */}
      <section
        aria-label="Games Quick Launch"
        className="rounded-xl p-4 sm:p-5 flex flex-col gap-3"
        style={{
          background: "rgba(18, 19, 28, 0.85)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="label-caps" style={{ color: "var(--muted)" }}>
            Booth Quick-Launch ({games.length} Games)
          </p>
          <span className="text-xs font-mono" style={{ color: "var(--dim)" }}>
            Click any game to open its Booth
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {games.map((g) => (
            <Link
              key={g.slug}
              href={`/booth?game=${encodeURIComponent(g.id)}`}
              className="px-3 py-2 rounded-lg text-xs font-semibold no-underline transition-all hover:scale-[1.02] flex items-center justify-between gap-2"
              style={{
                background: `${g.color}12`,
                border: `1px solid ${g.color}55`,
                color: "var(--text)",
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: g.color, boxShadow: `0 0 8px ${g.color}` }}
                  aria-hidden
                />
                <span className="truncate">{g.name}</span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                <span className="font-mono text-[10px]" style={{ color: "var(--coin)" }}>
                  {g.cost}c
                </span>
                {g.oncePerCard && (
                  <span
                    className="label-caps px-1 py-0.5 rounded"
                    style={{
                      fontSize: "8px",
                      background: "rgba(255, 0, 127, 0.18)",
                      color: "var(--secondary)",
                      border: "1px solid rgba(255, 0, 127, 0.45)",
                    }}
                  >
                    1×
                  </span>
                )}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto pt-2 text-center label-caps" style={{ color: "var(--dim)" }}>
        Probability Arcade · PixelPulse Host Console
      </footer>
    </main>
  );
}
