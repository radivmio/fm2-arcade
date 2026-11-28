import Link from "next/link";
import type { Metadata } from "next";
import gamesData from "@/data/games.json";

export const metadata: Metadata = {
  title: "Game Catalog — Probability Arcade",
  description: "Browse all games, mathematical concepts, and ticket rewards.",
};

export default function GameCatalogPage() {
  return (
    <div className="min-h-dvh flex flex-col">
      {/* Sticky Glassmorphic Header */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          background: "rgba(10, 11, 16, 0.85)",
          borderColor: "rgba(255, 255, 255, 0.08)",
        }}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="btn btn-secondary text-xs px-3.5"
            style={{ minHeight: "38px" }}
            id="catalog-back"
          >
            ← Hub
          </Link>
          <span
            className="label-caps px-3 py-1.5 rounded"
            style={{
              background: "rgba(0, 240, 255, 0.1)",
              border: "1px solid rgba(0, 240, 255, 0.35)",
              color: "var(--primary)",
            }}
          >
            {gamesData.length} Active Cabinets
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 sm:py-8 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        {/* Hero */}
        <section className="flex flex-col items-center text-center gap-2 pt-1">
          <span className="label-caps" style={{ color: "var(--primary)" }}>
            Arcade Floor Directory
          </span>
          <h1
            className="font-arcade tracking-tight text-white"
            style={{
              fontSize: "clamp(28px, 5vw, 42px)",
              textShadow: "0 0 24px rgba(0, 240, 255, 0.3)",
            }}
          >
            Game <span style={{ color: "var(--primary)" }}>Catalog</span>
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "0.9375rem" }} className="max-w-md">
            Explore all carnival cabinets, probability concepts, and coin prices. Beat the odds, know the math.
          </p>
        </section>

        {/* Game Cabinet Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {gamesData.map((game) => {
            const mathConcept = (game as { mathConcept?: string }).mathConcept;
            const oncePerCard = (game as { oncePerCard?: boolean }).oncePerCard;
            return (
              <article
                key={game.id}
                className="card-elevated overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:border-[#00f0ff]/60 group"
              >
                {/* Top CRT Scanline Accent Strip */}
                <div
                  className="h-2 w-full crt-scanlines"
                  style={{
                    backgroundColor: game.color,
                    boxShadow: `0 0 16px ${game.color}88`,
                  }}
                />

                <div className="p-5 flex flex-col gap-3 flex-1">
                  {/* Title & Coin Capsule */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          background: "var(--ok)",
                          boxShadow: "0 0 8px var(--ok)",
                        }}
                      />
                      <h2 className="font-arcade text-lg sm:text-xl text-white truncate group-hover:text-[#00f0ff] transition-colors">
                        {game.name}
                      </h2>
                    </div>

                    <span
                      className="font-mono font-bold text-xs px-2.5 py-1 rounded shrink-0"
                      style={{
                        background: "#0a0b10",
                        color: "var(--coin)",
                        border: "1px solid rgba(255, 184, 0, 0.45)",
                        boxShadow: "0 0 12px -2px rgba(255, 184, 0, 0.25)",
                      }}
                    >
                      {game.cost} COINS
                    </span>
                  </div>

                  {/* Tags */}
                  {(mathConcept || oncePerCard) && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {mathConcept && (
                        <span
                          className="label-caps px-2 py-0.5 rounded"
                          style={{
                            fontSize: "10px",
                            background: `${game.color}18`,
                            color: game.color,
                            border: `1px solid ${game.color}55`,
                          }}
                        >
                          {mathConcept}
                        </span>
                      )}
                      {oncePerCard && (
                        <span
                          className="label-caps px-2 py-0.5 rounded"
                          style={{
                            fontSize: "10px",
                            background: "rgba(255, 0, 127, 0.14)",
                            color: "var(--secondary)",
                            border: "1px solid rgba(255, 0, 127, 0.45)",
                          }}
                        >
                          1× Per Card
                        </span>
                      )}
                    </div>
                  )}

                  <p className="text-sm leading-relaxed" style={{ color: "var(--muted)" }}>
                    {game.description && game.description.trim().length > 0
                      ? game.description
                      : "Description coming soon."}
                  </p>
                </div>

                {/* Footer */}
                <div
                  className="px-5 py-3 border-t flex items-center justify-between text-xs"
                  style={{
                    borderColor: "rgba(255, 255, 255, 0.08)",
                    background: "rgba(10, 11, 16, 0.45)",
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="label-caps" style={{ color: "var(--dim)" }}>
                      Grand Win
                    </span>
                    <span className="font-mono font-bold text-sm" style={{ color: "var(--secondary)" }}>
                      +{game.rewards.grand} TIX
                    </span>
                  </div>
                  <span className="label-caps" style={{ color: "var(--dim)" }}>
                    #{game.id.toUpperCase()}
                  </span>
                </div>
              </article>
            );
          })}
        </div>

        <footer className="text-center py-6 mt-auto">
          <p className="label-caps" style={{ color: "var(--dim)" }}>
            Probability Arcade · RMCHS Math Month · ₱1 = 50 Coins
          </p>
        </footer>
      </main>
    </div>
  );
}
