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
      {/* Header */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          background: "var(--bg)",
          borderColor: "var(--border)",
        }}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="btn btn-secondary text-xs px-3.5"
            style={{ minHeight: "36px" }}
            id="catalog-back"
          >
            ← Hub
          </Link>
          <span
            className="label-caps px-3 py-1 rounded border"
            style={{
              background: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--primary)",
            }}
          >
            {gamesData.length} Active Booths
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 sm:py-8 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        {/* Hero */}
        <section className="flex flex-col gap-2 border-b pb-5" style={{ borderColor: "var(--border)" }}>
          <span className="label-caps" style={{ color: "var(--primary)" }}>
            Arcade Floor Directory
          </span>
          <h1
            className="font-arcade tracking-tight text-white"
            style={{ fontSize: "clamp(26px, 4.5vw, 38px)" }}
          >
            Game Catalog
          </h1>
          <p style={{ color: "var(--muted)", fontSize: "0.9375rem" }} className="max-w-xl">
            Explore all probability booths, underlying math concepts, entry costs, and grand ticket payouts.
          </p>
        </section>

        {/* Game Booth Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {gamesData.map((game) => {
            const mathConcept = (game as { mathConcept?: string }).mathConcept;
            const oncePerCard = (game as { oncePerCard?: boolean }).oncePerCard;
            return (
              <article
                key={game.id}
                className="card overflow-hidden flex flex-col justify-between transition-colors hover:border-[#3a4154]"
              >
                <div className="h-1 w-full" style={{ backgroundColor: game.color }} />

                <div className="p-5 flex flex-col gap-3 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: game.color }}
                      />
                      <h2 className="font-arcade text-lg text-white truncate">
                        {game.name}
                      </h2>
                    </div>

                    <span
                      className="font-mono font-bold text-xs px-2.5 py-1 rounded border shrink-0"
                      style={{
                        background: "var(--bg)",
                        color: "var(--coin)",
                        borderColor: "var(--border)",
                      }}
                    >
                      {game.cost} COINS
                    </span>
                  </div>

                  {(mathConcept || oncePerCard) && (
                    <div className="flex items-center gap-2 flex-wrap">
                      {mathConcept && (
                        <span
                          className="label-caps px-2 py-0.5 rounded border"
                          style={{
                            fontSize: "10px",
                            background: "var(--bg)",
                            color: game.color,
                            borderColor: "var(--border)",
                          }}
                        >
                          {mathConcept}
                        </span>
                      )}
                      {oncePerCard && (
                        <span
                          className="label-caps px-2 py-0.5 rounded border"
                          style={{
                            fontSize: "10px",
                            background: "var(--bg)",
                            color: "var(--secondary)",
                            borderColor: "var(--border)",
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

                <div
                  className="px-5 py-3 border-t flex items-center justify-between text-xs"
                  style={{
                    borderColor: "var(--border)",
                    background: "var(--bg)",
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
