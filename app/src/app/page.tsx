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
  description: g.description,
  oncePerCard: (g as { oncePerCard?: boolean }).oncePerCard ?? false,
}));

const publicStations = [
  {
    id: "nav-player",
    label: "Player Profile",
    href: "/player",
    code: "01",
    desc: "Scan pass for coins, tickets, Math Passport stamps & promo codes",
    accent: "#C0392B",
    ink: "var(--primary-text)",
    badge: "PUBLIC",
    quickLink: { label: "Kiosk TV", href: "/player?kiosk=1" },
  },
  {
    id: "nav-live",
    label: "Leaderboard",
    href: "/live",
    code: "02",
    desc: "Live high rollers, podium standings & booth activity feed",
    accent: "#F5A623",
    ink: "var(--coin-text)",
    badge: "PUBLIC",
    quickLink: { label: "Jumbotron TV", href: "/live?tv=1" },
  },
  {
    id: "nav-games",
    label: "Game Catalog",
    href: "/games",
    code: "03",
    desc: `Browse all ${games.length} math booths, entry costs, payouts & rules`,
    accent: "#E8821A",
    ink: "var(--secondary-text)",
    badge: "PUBLIC",
    quickLink: null,
  },
];

const crewStations = [
  {
    id: "nav-booth",
    label: "Booth Operator",
    href: "/booth",
    code: "B1",
    desc: "Solo & group play, persistent game lock & instant payouts",
    accent: "#2E7D32",
    ink: "#1F5522",
    badge: "CREW PIN",
  },
  {
    id: "nav-cashier",
    label: "Cashier",
    href: "/cashier",
    code: "C1",
    desc: "Register passes, load coins & apply promo vouchers",
    accent: "#F5A623",
    ink: "var(--coin-text)",
    badge: "CREW PIN",
  },
  {
    id: "nav-prizes",
    label: "Prize Counter",
    href: "/prizes",
    code: "P1",
    desc: "Redeem player tickets & track live prize inventory",
    accent: "#E8821A",
    ink: "var(--secondary-text)",
    badge: "CREW PIN",
  },
  {
    id: "nav-cards",
    label: "Card Generator",
    href: "/cards",
    code: "G1",
    desc: "Batch-generate & print CR80 QR player passes",
    accent: "#C0392B",
    ink: "var(--primary-text)",
    badge: "CREW PIN",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-dvh flex flex-col relative">
      <main className="flex-1 flex flex-col gap-7 px-4 sm:px-6 md:px-8 py-6 md:py-10 max-w-6xl w-full mx-auto animate-panel-in">
        {/* Carnival Curtain Header */}
        <header className="curtain-header rounded-2xl overflow-hidden shadow-2xl">
          <div className="px-5 sm:px-6 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b" style={{ borderColor: "rgba(245, 166, 35, 0.35)", background: "rgba(139, 26, 26, 0.2)" }}>
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }} />
              <span className="label-caps" style={{ fontSize: "12px", color: "var(--curtain-deep)" }}>CARNIVAL OPEN</span>
            </div>
            <div className="flex items-center gap-3 sm:gap-4">
              <span
                className="label-caps px-3 py-1.5 rounded font-mono hidden sm:inline-block"
                style={{ fontSize: "12px", background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.5)", color: "var(--coin-text)" }}
              >
                ₱1 = 50 COINS
              </span>
              <span className="label-caps hidden md:inline" style={{ fontSize: "12px", color: "var(--muted)" }}>RMCHS MATH FAIR</span>
              <EventCountdown />
            </div>
          </div>
          <div className="px-5 py-5 sm:py-7 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, #C0392B 0%, #E8821A 100%)", boxShadow: "0 0 24px rgba(192, 57, 43, 0.4)" }}>
                <span className="text-3xl sm:text-4xl" aria-hidden>🎪</span>
              </div>
              <div className="min-w-0">
                <h1 className="font-arcade text-2xl sm:text-3xl md:text-4xl text-text truncate tracking-tight">PROBABILITY ARCADE</h1>
                <p className="label-caps mt-1 tracking-wider" style={{ color: "var(--muted)" }}>STEP RIGHT UP · BEAT THE ODDS · KNOW THE MATH</p>
              </div>
            </div>
            <LiveBannerStrip />
          </div>
        </header>

        {/* Public Stations — Carnival Card Grid */}
        <section className="flex flex-col gap-4 animate-panel-in">
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border px-4 py-3" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
            <span className="label-caps" style={{ fontSize: "12px", color: "var(--primary-text)" }}>🎪 MAIN MIDWAY — PUBLIC STATIONS</span>
            <span className="label-caps px-3.5 py-1.5 rounded-lg border font-mono shrink-0" style={{ fontSize: "12px", background: "var(--bg)", borderColor: "var(--border)", color: "var(--coin-text)" }}>
              {publicStations.length} BOOTHS
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {publicStations.map((station) => (
              <div className="card-interactive group relative p-5 flex flex-col gap-3" key={station.id}>
                <Link href={station.href} aria-label={station.label} className="absolute inset-0 rounded-2xl" />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 font-arcade text-xl" style={{ background: `linear-gradient(135deg, ${station.accent}26, ${station.accent}14)`, color: station.ink, border: `1.5px solid ${station.accent}80` }}>
                      {station.code}
                    </div>
                    <div className="min-w-0">
                      <p className="font-arcade text-lg text-text truncate">{station.label}</p>
                      <p className="text-xs truncate" style={{ color: "var(--muted)" }}>{station.desc}</p>
                    </div>
                  </div>
                  <span className="label-caps px-2 py-1 rounded border shrink-0" style={{ fontSize: "9px", background: "var(--bg)", color: station.ink, borderColor: `${station.accent}80` }}>
                    {station.badge}
                  </span>
                </div>
                {station.quickLink && (
                  <Link href={station.quickLink.href} className="btn btn-marquee btn-sm w-full justify-center mt-1 relative" style={{ fontSize: "12px", padding: "0.5rem 1rem" }}>
                    {station.quickLink.label}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Crew Stations — Carnival Card Grid */}
        <section className="flex flex-col gap-4 animate-panel-in">
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border px-4 py-3" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
            <span className="label-caps" style={{ fontSize: "12px", color: "var(--secondary-text)" }}>🎟️ BACKSTAGE — CREW ONLY</span>
            <span className="label-caps px-3.5 py-1.5 rounded-lg border font-mono shrink-0" style={{ fontSize: "12px", background: "var(--bg)", borderColor: "var(--border)", color: "var(--coin-text)" }}>
              {crewStations.length} STATIONS
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {crewStations.map((station) => (
              <Link key={station.id} href={station.href} className="card-interactive group p-4 flex flex-col gap-2.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-arcade text-lg" style={{ background: `linear-gradient(135deg, ${station.accent}26, ${station.accent}14)`, color: station.ink, border: `1.5px solid ${station.accent}80` }}>
                    {station.code}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-arcade text-base text-text truncate">{station.label}</p>
                    <p className="text-[11px] truncate" style={{ color: "var(--dim-text)" }}>{station.desc}</p>
                  </div>
                </div>
                <span className="label-caps px-2 py-0.5 rounded border mt-1 shrink-0" style={{ fontSize: "8px", background: "var(--bg)", color: station.ink, borderColor: `${station.accent}80` }}>
                  {station.badge}
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Host Command Console */}
        <section aria-label="Host Admin">
          <Link
            href="/admin"
            id="nav-admin"
            className="curtain-card group rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-underline transition-transform hover:-translate-y-0.5 active:scale-[0.99]"
          >
            <div className="flex items-start sm:items-center gap-4">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center font-mono text-sm font-bold shrink-0 border"
                style={{
                  background: "rgba(123, 31, 23, 0.45)",
                  borderColor: "rgba(255, 226, 168, 0.6)",
                  color: "#FFE2A8",
                }}
                aria-hidden
              >
                ADM
              </div>
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-arcade text-lg">Host Admin Console</h2>
                  <span
                    className="label-caps px-2 py-0.5 rounded border"
                    style={{
                      fontSize: "9px",
                      background: "rgba(123, 31, 23, 0.4)",
                      borderColor: "rgba(255, 226, 168, 0.5)",
                    }}
                  >
                    ADMIN PIN
                  </span>
                </div>
                <p className="text-xs" style={{ color: "#FFE2A8" }}>
                  Manage player cards, live analytics, dynamic promo codes, bulk drops &amp; CSV exports.
                </p>
              </div>
            </div>

            <span className="btn btn-coin text-xs px-4 shrink-0 self-start sm:self-center">
              Open Console →
            </span>
          </Link>
        </section>

        {/* Booth Quick-Launch */}
        <section aria-label="Games Quick Launch" className="flex flex-col gap-3 animate-panel-in">
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border px-4 py-2.5" style={{ background: "var(--surface)", borderColor: "var(--border)" }}>
            <span className="label-caps" style={{ fontSize: "12px", color: "var(--primary-text)" }}>🎮 BOOTH QUICK-LAUNCH · {games.length} GAMES</span>
            <span className="label-caps" style={{ fontSize: "12px", color: "var(--muted)" }}>OPENS THE BOOTH WITH THE GAME READY</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {games.map((g) => (
              <Link
                key={g.id}
                href={`/booth?game=${encodeURIComponent(g.id)}`}
                className="btn btn-secondary btn-sm gap-2"
                title={`Open ${g.name} in the booth operator`}
              >
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: g.color }} aria-hidden />
                <span className="truncate max-w-[11rem]">{g.name}</span>
                <span className="font-mono text-[11px]" style={{ color: "var(--coin-text)" }}>{g.cost}c</span>
              </Link>
            ))}
          </div>
        </section>

        {/* Display Launchers */}
        <section aria-label="Display Launchers" className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-panel-in">
          <Link href="/live?tv=1" className="card-interactive group p-4 flex items-center gap-3 no-underline">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-lg"
              style={{
                background: "linear-gradient(135deg, rgba(192, 57, 43, 0.16), rgba(192, 57, 43, 0.08))",
                color: "var(--primary-text)",
                border: "1.5px solid rgba(192, 57, 43, 0.45)",
              }}
              aria-hidden
            >
              📺
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-arcade text-base text-text">TV Display</p>
              <p className="text-[11px]" style={{ color: "var(--dim-text)" }}>Full-screen leaderboards for the projector</p>
            </div>
            <span className="label-caps shrink-0" style={{ fontSize: "9px", color: "var(--primary-text)" }}>LAUNCH →</span>
          </Link>
          <Link href="/player?kiosk=1" className="card-interactive group p-4 flex items-center gap-3 no-underline">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-lg"
              style={{
                background: "linear-gradient(135deg, rgba(245, 166, 35, 0.18), rgba(245, 166, 35, 0.08))",
                color: "var(--coin-text)",
                border: "1.5px solid rgba(245, 166, 35, 0.5)",
              }}
              aria-hidden
            >
              🎟️
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-arcade text-base text-text">Player Kiosk</p>
              <p className="text-[11px]" style={{ color: "var(--dim-text)" }}>Self-service card check for the tablet</p>
            </div>
            <span className="label-caps shrink-0" style={{ fontSize: "9px", color: "var(--coin-text)" }}>LAUNCH →</span>
          </Link>
        </section>

        {/* Quick Stats Row */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3 animate-panel-in">
          <div className="card p-4 text-center">
            <p className="font-arcade text-3xl sm:text-4xl" style={{ color: "var(--coin-text)" }}>🎮</p>
            <p className="font-arcade text-xl text-text mt-1">{games.length}</p>
            <p className="label-caps" style={{ color: "var(--muted)" }}>MATH BOOTHS</p>
          </div>
          <div className="card p-4 text-center">
            <p className="font-arcade text-3xl sm:text-4xl" style={{ color: "var(--primary-text)" }}>🎟️</p>
            <p className="font-arcade text-xl text-text mt-1">∞</p>
            <p className="label-caps" style={{ color: "var(--muted)" }}>TICKETS TO WIN</p>
          </div>
          <div className="card p-4 text-center">
            <p className="font-arcade text-3xl sm:text-4xl" style={{ color: "var(--secondary-text)" }}>🏆</p>
            <p className="font-arcade text-xl text-text mt-1">∞</p>
            <p className="label-caps" style={{ color: "var(--muted)" }}>PRIZES TO CLAIM</p>
          </div>
          <div className="card p-4 text-center">
            <p className="font-arcade text-3xl sm:text-4xl" style={{ color: "var(--ok)" }}>🧠</p>
            <p className="font-arcade text-xl text-text mt-1">100%</p>
            <p className="label-caps" style={{ color: "var(--muted)" }}>FUN GUARANTEED</p>
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-auto pt-4 text-center label-caps" style={{ color: "var(--dim-text)" }}>
          Probability Arcade · RMCHS Math Fair
        </footer>
      </main>
    </div>
  );
}



