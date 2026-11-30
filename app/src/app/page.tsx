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
    <div
      className="min-h-dvh flex flex-col relative"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(56, 189, 248, 0.13), transparent 70%)",
      }}
    >
      <main className="flex-1 flex flex-col gap-7 px-4 sm:px-6 md:px-8 py-6 md:py-10 max-w-6xl w-full mx-auto animate-panel-in">
        {/* Hardware Command Chassis Header */}
        <header
          className="rounded-2xl overflow-hidden shadow-2xl"
          style={{
            background: "linear-gradient(180deg, #131926 0%, #0e1016 100%)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            boxShadow: "0 20px 50px -22px rgba(56, 189, 248, 0.25)",
          }}
        >
          <div
            className="px-5 py-2.5 flex items-center justify-between border-b"
            style={{
              background: "rgba(56, 189, 248, 0.08)",
              borderColor: "rgba(56, 189, 248, 0.22)",
            }}
          >
            <div className="flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full animate-pulse"
                style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }}
              />
              <span className="label-caps" style={{ color: "var(--primary)" }}>
                RMCHS Math Fair · Master Console
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="label-caps px-2.5 py-0.5 rounded font-mono"
                style={{
                  background: "#090a0d",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                  color: "var(--coin)",
                }}
              >
                ₱1 = 50 Coins
              </span>
              <span
                className="label-caps px-2.5 py-0.5 rounded hidden sm:inline-block"
                style={{
                  background: "#090a0d",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  color: "var(--muted)",
                }}
              >
                Math Passport
              </span>
            </div>
          </div>

          <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="flex flex-col gap-3 min-w-0">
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
                className="btn btn-primary text-xs sm:text-sm px-5 justify-between gap-4 active:scale-[0.96]"
                style={{ boxShadow: "0 8px 24px -8px rgba(56, 189, 248, 0.55)" }}
              >
                <span>Launch Jumbotron TV</span>
                <span aria-hidden>→</span>
              </Link>
              <Link
                href="/player?kiosk=1"
                className="btn btn-secondary text-xs sm:text-sm px-5 justify-between gap-4 active:scale-[0.96]"
                style={{ background: "#090a0d", borderColor: "rgba(255,255,255,0.14)" }}
              >
                <span>Open Player Kiosk TV</span>
                <span aria-hidden>→</span>
              </Link>
            </div>
          </div>
        </header>

        <LiveBannerStrip />

        {/* Public & Player Floor */}
        <section aria-label="Player and Public Screens" className="flex flex-col gap-3">
          <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
            <p className="label-caps" style={{ color: "var(--text)" }}>
              Player Floor &amp; Displays
            </p>
            <span className="font-mono text-xs" style={{ color: "var(--ok)" }}>
              ● Open Access
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {publicStations.map((s) => (
              <div
                key={s.href}
                className="rounded-2xl overflow-hidden flex flex-col justify-between transition-transform hover:-translate-y-0.5 shadow-xl"
                style={{
                  background: "linear-gradient(180deg, #161922 0%, #101116 100%)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                }}
              >
                <Link
                  href={s.href}
                  id={s.id}
                  className="p-5 flex flex-col gap-3 flex-1 no-underline group"
                  style={{ color: "var(--text)" }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className="font-mono text-xs font-bold px-2.5 py-1 rounded-md border"
                      style={{
                        background: "#090a0d",
                        borderColor: "rgba(255,255,255,0.1)",
                        color: s.accent,
                      }}
                    >
                      {s.code}
                    </span>
                    <span
                      className="label-caps px-2 py-0.5 rounded border inline-flex items-center gap-1.5"
                      style={{
                        fontSize: "9px",
                        background: "#090a0d",
                        color: "var(--ok)",
                        borderColor: "rgba(34, 197, 94, 0.3)",
                      }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--ok)" }} />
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
                      background: "#090a0d",
                      borderColor: "rgba(255, 255, 255, 0.08)",
                    }}
                  >
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--dim)" }}>
                      Display Mode
                    </span>
                    <Link
                      href={s.quickLink.href}
                      className="label-caps px-2.5 py-1 rounded no-underline border transition-colors hover:bg-[#1a1d26] active:scale-[0.96]"
                      style={{
                        fontSize: "10px",
                        background: "#12141b",
                        color: s.accent,
                        borderColor: "rgba(255, 255, 255, 0.12)",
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
          <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: "rgba(255,255,255,0.1)" }}>
            <p className="label-caps" style={{ color: "var(--text)" }}>
              Crew Operations
            </p>
            <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
              🔒 PIN Protected
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {crewStations.map((s) => (
              <Link
                key={s.href}
                href={s.href}
                id={s.id}
                className="rounded-2xl overflow-hidden group p-4 flex flex-col gap-3 no-underline transition-transform hover:-translate-y-0.5 active:scale-[0.98] shadow-xl"
                style={{
                  background: "linear-gradient(180deg, #161922 0%, #101116 100%)",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                  color: "var(--text)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md border"
                    style={{
                      background: "#090a0d",
                      borderColor: "rgba(255, 255, 255, 0.1)",
                      color: s.accent,
                    }}
                  >
                    {s.code}
                  </span>
                  <span
                    className="label-caps px-2 py-0.5 rounded border"
                    style={{
                      fontSize: "9px",
                      background: "#090a0d",
                      color: "var(--muted)",
                      borderColor: "rgba(255, 255, 255, 0.08)",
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
                  style={{ borderColor: "rgba(255, 255, 255, 0.08)", color: s.accent }}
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
            className="rounded-2xl overflow-hidden group p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-underline transition-transform hover:-translate-y-0.5 active:scale-[0.99] shadow-xl"
            style={{
              background: "linear-gradient(180deg, #191426 0%, #101116 100%)",
              border: "1px solid rgba(192, 132, 252, 0.35)",
              color: "var(--text)",
            }}
          >
            <div className="flex items-start sm:items-center gap-4">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center font-mono text-sm font-bold shrink-0 border"
                style={{
                  background: "#090a0d",
                  borderColor: "rgba(192, 132, 252, 0.35)",
                  color: "var(--purple)",
                  boxShadow: "0 0 18px -6px rgba(192, 132, 252, 0.5)",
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
                      background: "#090a0d",
                      color: "var(--purple)",
                      borderColor: "rgba(192, 132, 252, 0.3)",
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

            <span
              className="btn btn-secondary text-xs px-4 shrink-0 self-start sm:self-center"
              style={{ background: "#090a0d", borderColor: "rgba(192, 132, 252, 0.35)" }}
            >
              Open Console →
            </span>
          </Link>
        </section>

        {/* Booth Quick-Launch Hardware Bay */}
        <section
          aria-label="Games Quick Launch"
          className="rounded-2xl overflow-hidden shadow-xl"
          style={{
            background: "linear-gradient(180deg, #161922 0%, #101116 100%)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <div
            className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b"
            style={{
              background: "rgba(255, 255, 255, 0.03)",
              borderColor: "rgba(255, 255, 255, 0.08)",
            }}
          >
            <p className="label-caps" style={{ color: "var(--text)" }}>
              🎮 Booth Quick-Launch ({games.length} Games)
            </p>
            <span className="text-xs font-mono" style={{ color: "var(--dim)" }}>
              Select a game to open its Booth
            </span>
          </div>

          <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {games.map((g) => (
              <Link
                key={g.slug}
                href={`/booth?game=${encodeURIComponent(g.id)}`}
                className="px-3 py-2.5 rounded-xl text-xs font-medium no-underline transition-colors hover:bg-[#1a1d26] active:scale-[0.97] flex items-center justify-between gap-2 border"
                style={{
                  background: "#090a0d",
                  borderColor: "rgba(255, 255, 255, 0.08)",
                  color: "var(--text)",
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: g.color, boxShadow: `0 0 6px ${g.color}` }}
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
                        background: "#14161f",
                        color: "var(--secondary)",
                        borderColor: "rgba(251, 113, 133, 0.35)",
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
    </div>
  );
}
