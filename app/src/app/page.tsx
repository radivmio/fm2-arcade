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
    code: "01",
    desc: "Scan pass for coins, tickets, Math Passport stamps & promo codes",
    accent: "var(--primary)",
    badge: "PUBLIC",
    quickLink: { label: "Kiosk TV", href: "/player?kiosk=1" },
  },
  {
    id: "nav-live",
    label: "Leaderboard",
    href: "/live",
    code: "02",
    desc: "Live high rollers, podium standings & booth activity feed",
    accent: "var(--coin)",
    badge: "PUBLIC",
    quickLink: { label: "Jumbotron TV", href: "/live?tv=1" },
  },
  {
    id: "nav-games",
    label: "Game Catalog",
    href: "/games",
    code: "03",
    desc: `Browse all ${games.length} math booths, entry costs, payouts & rules`,
    accent: "var(--secondary)",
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
    accent: "var(--ok)",
    badge: "CREW PIN",
  },
  {
    id: "nav-cashier",
    label: "Cashier",
    href: "/cashier",
    code: "C1",
    desc: "Register passes, load coins & apply promo vouchers",
    accent: "var(--coin)",
    badge: "CREW PIN",
  },
  {
    id: "nav-prizes",
    label: "Prize Counter",
    href: "/prizes",
    code: "P1",
    desc: "Redeem player tickets & track live prize inventory",
    accent: "var(--secondary)",
    badge: "CREW PIN",
  },
  {
    id: "nav-cards",
    label: "Card Generator",
    href: "/cards",
    code: "G1",
    desc: "Batch-generate & print CR80 QR player passes",
    accent: "var(--primary)",
    badge: "CREW PIN",
  },
];

export default function HomePage() {
  return (
    <main className="min-h-dvh flex flex-col gap-8 px-4 sm:px-6 md:px-8 py-6 md:py-10 max-w-6xl mx-auto animate-panel-in">
      {/* Studio Header */}
      <header
        className="rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 border border-l-4"
        style={{
          background: "var(--surface)",
          borderColor: "var(--border)",
          borderLeftColor: "var(--primary)",
        }}
      >
        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="label-caps px-2.5 py-1 rounded inline-flex items-center gap-1.5 border"
              style={{
                background: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--ok)",
              }}
            >
              <span
                className="inline-block w-1.5 h-1.5 rounded-full animate-pulse"
                style={{ background: "var(--ok)" }}
              />
              RMCHS Math Fair
            </span>
            <span
              className="label-caps px-2.5 py-1 rounded font-mono border"
              style={{
                background: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--coin)",
              }}
            >
              ₱1 = 50 Coins
            </span>
            <span
              className="label-caps px-2.5 py-1 rounded border"
              style={{
                background: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--muted)",
              }}
            >
              Math Passport
            </span>
          </div>

          <h1
            className="font-arcade leading-none tracking-tight text-white"
            style={{ fontSize: "clamp(30px, 5vw, 48px)" }}
          >
            Probability <span style={{ color: "var(--primary)" }}>Arcade</span>
          </h1>
          <p className="text-sm max-w-xl" style={{ color: "var(--muted)" }}>
            Central command hub for player passes, live probability booths, ticket redemptions, and jumbotron displays.
          </p>
          <div className="pt-1">
            <EventCountdown compact />
          </div>
        </div>

        {/* Display Launchers */}
        <div className="flex flex-wrap lg:flex-col gap-2.5 shrink-0">
          <Link
            href="/live?tv=1"
            className="btn btn-primary text-xs sm:text-sm px-5 justify-between gap-4"
          >
            <span>Launch Jumbotron TV</span>
            <span aria-hidden>→</span>
          </Link>
          <Link
            href="/player?kiosk=1"
            className="btn btn-secondary text-xs sm:text-sm px-5 justify-between gap-4"
          >
            <span>Open Player Kiosk TV</span>
            <span aria-hidden>→</span>
          </Link>
        </div>
      </header>

      <LiveBannerStrip />

      {/* Public & Player Floor */}
      <section aria-label="Player and Public Screens" className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: "var(--border)" }}>
          <p className="label-caps" style={{ color: "var(--text)" }}>
            Player Floor &amp; Displays
          </p>
          <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
            Open Access
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {publicStations.map((s) => (
            <div
              key={s.href}
              className="nav-card overflow-hidden flex flex-col justify-between"
            >
              <Link
                href={s.href}
                id={s.id}
                className="p-5 flex flex-col gap-3 flex-1 no-underline group"
                style={{ color: "var(--text)" }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span
                    className="font-mono text-xs font-bold px-2 py-1 rounded border"
                    style={{
                      background: "var(--bg)",
                      borderColor: "var(--border)",
                      color: s.accent,
                    }}
                  >
                    {s.code}
                  </span>
                  <span
                    className="label-caps px-2 py-0.5 rounded border"
                    style={{
                      fontSize: "9px",
                      background: "var(--bg)",
                      color: "var(--ok)",
                      borderColor: "var(--border)",
                    }}
                  >
                    {s.badge}
                  </span>
                </div>

                <div className="flex flex-col gap-1 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-arcade text-lg text-white group-hover:underline">
                      {s.label}
                    </h2>
                    <span className="text-sm transition-transform group-hover:translate-x-1" style={{ color: s.accent }} aria-hidden>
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
                  className="px-5 py-2.5 border-t flex items-center justify-between"
                  style={{
                    background: "var(--bg)",
                    borderColor: "var(--border)",
                  }}
                >
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--dim)" }}>
                    Display Mode
                  </span>
                  <Link
                    href={s.quickLink.href}
                    className="label-caps px-2.5 py-1 rounded no-underline border transition-colors hover:bg-[var(--raised)]"
                    style={{
                      fontSize: "10px",
                      background: "var(--surface)",
                      color: s.accent,
                      borderColor: "var(--border)",
                    }}
                  >
                    {s.quickLink.label} →
                  </Link>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Crew Operations Deck */}
      <section aria-label="Crew Stations" className="flex flex-col gap-3">
        <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: "var(--border)" }}>
          <p className="label-caps" style={{ color: "var(--text)" }}>
            Crew Operations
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
              className="nav-card group p-4 flex flex-col gap-3 no-underline"
              style={{ color: "var(--text)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono text-xs font-bold px-2 py-0.5 rounded border"
                  style={{
                    background: "var(--bg)",
                    borderColor: "var(--border)",
                    color: s.accent,
                  }}
                >
                  {s.code}
                </span>
                <span
                  className="label-caps px-2 py-0.5 rounded border"
                  style={{
                    fontSize: "9px",
                    background: "var(--bg)",
                    color: "var(--muted)",
                    borderColor: "var(--border)",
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

              <div
                className="flex items-center justify-between pt-2.5 border-t text-xs font-mono"
                style={{ borderColor: "var(--border)", color: s.accent }}
              >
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
          className="nav-card group p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-underline"
          style={{ color: "var(--text)" }}
        >
          <div className="flex items-start sm:items-center gap-4">
            <div
              className="w-11 h-11 rounded-lg flex items-center justify-center font-mono text-sm font-bold shrink-0 border"
              style={{
                background: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--purple)",
              }}
              aria-hidden
            >
              ADM
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-arcade text-lg text-white">Host Admin Console</h2>
                <span
                  className="label-caps px-2 py-0.5 rounded border"
                  style={{
                    fontSize: "9px",
                    background: "var(--bg)",
                    color: "var(--purple)",
                    borderColor: "var(--border)",
                  }}
                >
                  ADMIN PIN
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Manage player cards, live analytics, dynamic promo codes, bulk drops &amp; CSV exports.
              </p>
            </div>
          </div>

          <span className="btn btn-secondary text-xs px-4 shrink-0 self-start sm:self-center">
            Open Console →
          </span>
        </Link>
      </section>

      {/* Booth Quick-Launch */}
      <section
        aria-label="Games Quick Launch"
        className="card p-5 flex flex-col gap-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="label-caps" style={{ color: "var(--text)" }}>
            Booth Quick-Launch ({games.length} Games)
          </p>
          <span className="text-xs font-mono" style={{ color: "var(--dim)" }}>
            Select a game to open its Booth
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {games.map((g) => (
            <Link
              key={g.slug}
              href={`/booth?game=${encodeURIComponent(g.id)}`}
              className="px-3 py-2.5 rounded-lg text-xs font-medium no-underline transition-colors hover:bg-[var(--raised)] flex items-center justify-between gap-2 border"
              style={{
                background: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: g.color }}
                  aria-hidden
                />
                <span className="truncate">{g.name}</span>
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span className="font-mono text-[11px]" style={{ color: "var(--coin)" }}>
                  {g.cost}c
                </span>
                {g.oncePerCard && (
                  <span
                    className="label-caps px-1 py-0.5 rounded border"
                    style={{
                      fontSize: "8px",
                      background: "var(--surface)",
                      color: "var(--secondary)",
                      borderColor: "var(--border)",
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
        Probability Arcade · RMCHS Math Fair
      </footer>
    </main>
  );
}
