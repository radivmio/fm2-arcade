import Link from "next/link";
import type { Metadata } from "next";
import gamesData from "@/data/games.json";
import GameCatalogClient from "@/components/GameCatalogClient";

export const metadata: Metadata = {
  title: "Game Catalog — Probability Arcade",
  description: "Browse all games, mathematical concepts, and ticket rewards.",
};

export default function GameCatalogPage() {
  return (
    <div
      className="min-h-dvh flex flex-col relative"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(56, 189, 248, 0.13), transparent 70%)",
      }}
    >
      {/* Hardware Header */}
      <header
        className="sticky top-[45px] z-30 border-b backdrop-blur-md"
        style={{
          background: "rgba(9, 10, 13, 0.88)",
          borderColor: "rgba(56, 189, 248, 0.28)",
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
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--primary)", boxShadow: "0 0 8px var(--primary)" }}
            />
            <span className="font-arcade text-sm sm:text-base text-white truncate tracking-wide">
              GAME <span style={{ color: "var(--primary)" }}>CATALOG</span>
            </span>
          </div>
          <span
            className="label-caps px-3 py-1.5 rounded-lg border font-mono shrink-0"
            style={{
              background: "#090a0d",
              borderColor: "rgba(56, 189, 248, 0.35)",
              color: "var(--primary)",
            }}
          >
            {gamesData.length} Booths
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 sm:py-8 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        {/* Hardware Directory Chassis */}
        <section
          className="rounded-2xl overflow-hidden shadow-xl"
          style={{
            background: "linear-gradient(180deg, #131926 0%, #0e1016 100%)",
            border: "1px solid rgba(56, 189, 248, 0.35)",
          }}
        >
          <div
            className="px-5 py-2.5 flex items-center justify-between border-b"
            style={{
              background: "rgba(56, 189, 248, 0.08)",
              borderColor: "rgba(56, 189, 248, 0.22)",
            }}
          >
            <span className="label-caps" style={{ color: "var(--primary)" }}>
              🕹️ Arcade Floor Directory
            </span>
            <span className="font-mono text-xs" style={{ color: "var(--coin)" }}>
              ₱1 = 50 Coins
            </span>
          </div>
          <div className="p-5 sm:p-6 flex flex-col gap-2">
            <h1
              className="font-arcade tracking-tight text-white"
              style={{ fontSize: "clamp(24px, 4vw, 34px)" }}
            >
              Probability Booths &amp; Payouts
            </h1>
            <p style={{ color: "var(--muted)", fontSize: "0.9rem" }} className="max-w-2xl">
              Explore all probability booths, underlying math concepts, entry costs, and grand ticket payouts.
            </p>
          </div>
        </section>

        {/* Game Booth Cards Grid with Live Booth Status Alerts */}
        <GameCatalogClient />

        <footer className="text-center py-6 mt-auto">
          <p className="label-caps" style={{ color: "var(--dim)" }}>
            Probability Arcade · RMCHS Math Month · ₱1 = 50 Coins
          </p>
        </footer>
      </main>
    </div>
  );
}
