"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  getCard,
  redeemPromoCode,
  formatRewardSummary,
  computePlayerBadges,
  computePlayerQuests,
  claimPlayerQuest,
  subscribeLeaderboard,
  ArcadeCard,
} from "@/lib/cards";
import { PASSPORT_STAMPS, PASSPORT_MILESTONES, getPassportProgress } from "@/lib/passport";
import QrCameraScanner from "@/components/QrCameraScanner";

const KIOSK_TABS = ["overview", "quests", "passport", "activity"] as const;
type KioskTab = (typeof KIOSK_TABS)[number];

function BadgesPanel({ card }: { card: ArcadeCard }) {
  const badges = computePlayerBadges(card);
  const unlockedCount = badges.filter((b) => b.unlocked).length;
  return (
    <div
      className="p-4 rounded-xl flex flex-col gap-2.5"
      style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
    >
      <div className="flex items-center justify-between">
        <span className="label-caps" style={{ color: "var(--coin)" }}>
          🏅 Achievements &amp; Badges
        </span>
        <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
          {unlockedCount} / {badges.length} Unlocked
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {badges.map((b) => (
          <div
            key={b.id}
            className="px-2.5 py-2 rounded-lg flex items-center gap-2 border"
            style={{
              background: b.unlocked ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.25)",
              borderColor: b.unlocked ? b.color : "rgba(255,255,255,0.06)",
              opacity: b.unlocked ? 1 : 0.45,
            }}
            title={b.description}
          >
            <span className="text-lg shrink-0" aria-hidden>{b.icon}</span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{b.name}</p>
              <p className="text-[10px] truncate" style={{ color: b.unlocked ? b.color : "var(--dim)" }}>
                {b.unlocked ? "Unlocked" : b.description}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function QuestsPanel({
  card,
  onCardUpdated,
  compact = false,
}: {
  card: ArcadeCard;
  onCardUpdated: (updated: ArcadeCard) => void;
  compact?: boolean;
}) {
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [questMsg, setQuestMsg] = useState<string | null>(null);
  const quests = computePlayerQuests(card);
  const claimableCount = quests.filter((q) => q.completed && !q.claimed).length;
  const completedCount = quests.filter((q) => q.completed).length;

  async function handleClaim(questId: string) {
    setClaimingId(questId);
    setQuestMsg(null);
    try {
      const res = await claimPlayerQuest(card.id, questId);
      const fresh = await getCard(card.id);
      if (fresh) onCardUpdated(fresh);
      setQuestMsg(`🎉 Claimed "${res.title}": +${res.rewardCoins} coins & +${res.rewardTickets} tickets!`);
    } catch (e: unknown) {
      setQuestMsg(e instanceof Error ? e.message : "Failed to claim quest");
    } finally {
      setClaimingId(null);
    }
  }

  return (
    <div
      className={`${compact ? "p-3 gap-2" : "p-4 gap-2.5"} rounded-xl flex flex-col`}
      style={{ background: "#0a0b10", border: "1px solid rgba(0, 240, 255, 0.2)" }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="label-caps" style={{ color: "var(--primary)" }}>
          🎯 Arcade Quests {claimableCount > 0 ? `(${claimableCount} Ready!)` : ""}
        </span>
        <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
          {completedCount} / {quests.length} Done
        </span>
      </div>

      {questMsg && (
        <div
          className="px-3 py-1.5 rounded text-xs font-semibold"
          style={{
            background: "rgba(57, 255, 20, 0.12)",
            border: "1px solid rgba(57, 255, 20, 0.35)",
            color: "var(--ok)",
          }}
        >
          {questMsg}
        </div>
      )}

      <div className={`grid grid-cols-1 sm:grid-cols-2 ${compact ? "gap-1.5" : "gap-2"}`}>
        {quests.map((q) => {
          const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
          const ready = q.completed && !q.claimed;
          return (
            <div
              key={q.id}
              className={`${compact ? "p-2 gap-1" : "p-2.5 gap-1.5"} rounded-lg flex flex-col border min-w-0`}
              style={{
                background: ready ? "rgba(57, 255, 20, 0.08)" : "rgba(255,255,255,0.03)",
                borderColor: ready
                  ? "rgba(57, 255, 20, 0.5)"
                  : q.claimed
                  ? "rgba(255,255,255,0.06)"
                  : "rgba(255,255,255,0.08)",
                opacity: q.claimed ? 0.65 : 1,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base shrink-0">{q.icon}</span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{q.title}</p>
                    <p className="text-[10px] truncate" style={{ color: "var(--dim)" }}>
                      {q.description}
                    </p>
                  </div>
                </div>
                {ready ? (
                  <button
                    type="button"
                    onClick={() => handleClaim(q.id)}
                    disabled={claimingId === q.id}
                    className="px-2 py-1 rounded text-[10px] font-bold shrink-0 cursor-pointer"
                    style={{
                      background: "var(--ok)",
                      color: "#05070b",
                    }}
                  >
                    {claimingId === q.id ? "…" : "Claim!"}
                  </button>
                ) : (
                  <span
                    className="text-[10px] font-mono shrink-0"
                    style={{ color: q.claimed ? "var(--ok)" : "var(--muted)" }}
                  >
                    {q.claimed ? "✓ Claimed" : `${q.progress}/${q.target}`}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "#05070b" }}>
                  <div
                    className="h-full rounded-full transition-[width]"
                    style={{
                      width: `${pct}%`,
                      background: q.completed ? "var(--ok)" : "var(--primary)",
                    }}
                  />
                </div>
                <span className="text-[10px] font-mono shrink-0" style={{ color: "var(--coin)" }}>
                  +{q.rewardCoins}c · +{q.rewardTickets}t
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function PlayerPage() {
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);
  const [kioskCountdown, setKioskCountdown] = useState(5);
  const [kioskTab, setKioskTab] = useState<KioskTab>("overview");
  const [profileTab, setProfileTab] = useState<"passport" | "activity">("passport");
  const [promoCode, setPromoCode] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const [allCards, setAllCards] = useState<ArcadeCard[]>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kioskTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const kioskListRef = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    const unsub = subscribeLeaderboard(setAllCards, 2000);
    return () => unsub();
  }, []);

  const sectionStanding = useMemo(() => {
    const sec = card?.section?.trim();
    if (!sec || allCards.length === 0) return null;
    const totals = new Map<string, number>();
    for (const c of allCards) {
      const s = c.section?.trim();
      if (!s) continue;
      totals.set(s, (totals.get(s) ?? 0) + (c.tickets || 0));
    }
    const ranked = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
    const idx = ranked.findIndex(([s]) => s === sec);
    if (idx === -1) return null;
    return {
      section: sec,
      rank: idx + 1,
      total: ranked.length,
      tickets: ranked[idx][1],
    };
  }, [card?.section, allCards]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("kiosk") === "1") {
        setKioskMode(true);
      }
    } catch {}
  }, []);

  function resetKioskCountdown() {
    if (kioskTimerRef.current) {
      clearInterval(kioskTimerRef.current);
      kioskTimerRef.current = null;
    }
    setKioskCountdown(5);
    kioskTimerRef.current = setInterval(() => {
      setKioskCountdown((prev) => {
        if (prev <= 1) {
          if (kioskTimerRef.current) {
            clearInterval(kioskTimerRef.current);
            kioskTimerRef.current = null;
          }
          setCard(null);
          setCardId("");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }

  // Auto-dismiss player stats after 5 seconds in Kiosk Mode
  useEffect(() => {
    if (kioskTimerRef.current) {
      clearInterval(kioskTimerRef.current);
      kioskTimerRef.current = null;
    }
    if (!kioskMode || !card) return;

    setKioskTab("overview");
    resetKioskCountdown();

    return () => {
      if (kioskTimerRef.current) {
        clearInterval(kioskTimerRef.current);
        kioskTimerRef.current = null;
      }
    };
  }, [kioskMode, card]);

  // Keyboard arrow navigation in Kiosk Mode
  useEffect(() => {
    if (!kioskMode) return;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        setKioskTab((prev) => {
          const idx = KIOSK_TABS.indexOf(prev);
          const delta = e.key === "ArrowRight" ? 1 : -1;
          return KIOSK_TABS[(idx + delta + KIOSK_TABS.length) % KIOSK_TABS.length];
        });
        if (card) resetKioskCountdown();
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        kioskListRef.current?.scrollBy({ top: -90, behavior: "smooth" });
        if (card) resetKioskCountdown();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        kioskListRef.current?.scrollBy({ top: 90, behavior: "smooth" });
        if (card) resetKioskCountdown();
      } else if ((e.key === " " || e.key === "Enter") && card) {
        if (target?.tagName === "BUTTON") return;
        e.preventDefault();
        setCard(null);
        setCardId("");
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (card) {
          setCard(null);
          setCardId("");
        } else {
          setKioskMode(false);
          try {
            if (document.fullscreenElement) {
              void document.exitFullscreen().catch(() => {});
            }
          } catch {}
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [kioskMode, card]);

  function toggleKioskMode() {
    setKioskMode((prev) => {
      const next = !prev;
      setCard(null);
      setCardId("");
      setIsCameraOpen(false);
      try {
        if (next && !document.fullscreenElement) {
          void document.documentElement.requestFullscreen().catch(() => {});
        } else if (!next && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {}
      return next;
    });
  }

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), ok ? 3500 : 5000);
  }

  async function handleLookup(idToLookup?: string) {
    const target = (idToLookup || cardId).trim();
    if (!target) return;
    if (idToLookup) setCardId(idToLookup);
    setLoading(true);
    try {
      const found = await getCard(target);
      if (!found) {
        showToast("Card not found. Check the QR code and scan again.", false);
        setCard(null);
        return;
      }
      if (found.name === null) {
        showToast("Unregistered card — send player to Cashier first.", false);
        setCard(null);
        return;
      }
      if (found.frozen) {
        showToast("This card has been FROZEN/LOST. Please contact an arcade host.", false);
        setCard(null);
        return;
      }
      setProfileTab("passport");
      setPromoCode("");
      setCard(found);
      showToast(`Welcome back, ${found.name}!`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Lookup failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleRedeemPromo() {
    if (!card || !promoCode.trim()) return;
    setPromoLoading(true);
    try {
      const res = await redeemPromoCode(card.id, promoCode);
      setPromoCode("");
      showToast(`🎟️ Promo ${res.code} claimed! ${res.summary || formatRewardSummary(res)}`, true);
      // Best-effort refresh of card data; if getCard fails, we still show success
      try {
        const updated = await getCard(card.id);
        if (updated) setCard(updated);
      } catch {
        // Update local state from the promo result as fallback
        setCard((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            coins: res.newCoins,
            tickets: res.newTickets,
            vouchers: res.vouchers.length > 0 ? [...(prev.vouchers ?? []), ...res.vouchers] : prev.vouchers,
          };
        });
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to redeem promo code", false);
    } finally {
      setPromoLoading(false);
    }
  }

  return (
    <div
      className={kioskMode ? "h-dvh overflow-hidden flex flex-col relative" : "min-h-dvh flex flex-col relative"}
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(56, 189, 248, 0.14), transparent 70%)",
      }}
    >
      {toast && (
        <div
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-panel-in flex items-center gap-2 pointer-events-none"
          style={{
            background: toast.ok ? "rgba(34, 197, 94, 0.16)" : "rgba(239, 68, 68, 0.2)",
            border: `1px solid ${toast.ok ? "var(--ok)" : "var(--err)"}`,
            color: toast.ok ? "var(--ok)" : "var(--err)",
            maxWidth: "calc(100vw - 2rem)",
          }}
          role="status"
        >
          <span>{toast.ok ? "✓" : "⚠"}</span>
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Hardware Header */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          background: "rgba(9, 10, 13, 0.88)",
          borderColor: "rgba(56, 189, 248, 0.28)",
        }}
      >
        <div className={`${kioskMode ? "max-w-none px-5 sm:px-8 py-2" : "max-w-5xl px-4 sm:px-6 py-3"} mx-auto flex items-center justify-between gap-3`}>
          {!kioskMode ? (
            <Link
              href="/"
              className="btn btn-secondary text-xs px-3.5 shrink-0"
              style={{ minHeight: "38px" }}
              id="player-back"
            >
              ← Hub
            </Link>
          ) : (
            <span className="label-caps px-2.5 py-1 rounded-lg border shrink-0" style={{ background: "#090a0d", color: "var(--primary)", borderColor: "rgba(56, 189, 248, 0.35)" }}>
              Self-Check Kiosk
            </span>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--primary)", boxShadow: "0 0 8px var(--primary)" }}
            />
            <span className="font-arcade text-sm sm:text-base text-white truncate tracking-wide">
              PLAYER <span style={{ color: "var(--primary)" }}>{kioskMode ? "STATS TV" : "PROFILE"}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={toggleKioskMode}
            className={`btn text-xs px-3 shrink-0 active:scale-[0.96] ${kioskMode ? "btn-primary" : "btn-secondary"}`}
            style={{ minHeight: "38px" }}
            title="Toggle always-on Player Stats Kiosk TV Mode (auto-clears after 5s)"
          >
            {kioskMode ? "Exit Kiosk" : "Kiosk TV"}
          </button>
        </div>
      </header>

      {kioskMode ? (
        <main className="flex-1 min-h-0 flex flex-col md:flex-row items-center justify-center gap-4 md:gap-5 lg:gap-10 px-4 sm:px-8 lg:px-12 py-3 w-full overflow-hidden animate-panel-in">
          {/* LEFT: Always-On Square Camera Station */}
          <div className="w-full max-w-[260px] md:w-[38%] md:max-w-[400px] flex flex-col items-center justify-center shrink-0 gap-2">
            <QrCameraScanner
              isOpen={true}
              inline={true}
              continuous={true}
              cooldownMs={3500}
              viewfinderClassName="aspect-square max-h-[62dvh]"
              onClose={toggleKioskMode}
              onScan={(code) => handleLookup(code)}
              title="Scan Your Arcade Pass"
            />
            <p className="text-[11px] text-center font-mono" style={{ color: "var(--muted)" }}>
              Hold QR pass to camera · Auto-clears in 5s
            </p>
          </div>

          {/* RIGHT: 5-Second Auto-Dismiss Stats Display (Fits 16:9 & 4:3 with 0 scroll) */}
          <div className="flex-1 min-w-0 max-w-2xl h-full flex flex-col justify-center overflow-hidden">
            {card ? (
              <section
                key={card.id}
                className="rounded-2xl overflow-hidden flex flex-col max-h-full animate-panel-in shadow-2xl"
                style={{
                  background: "linear-gradient(180deg, #111927 0%, #101116 100%)",
                  border: "1px solid rgba(56, 189, 248, 0.45)",
                  boxShadow: "0 20px 50px -20px rgba(56, 189, 248, 0.28)",
                }}
              >
                {/* Hardware Module Bar */}
                <div
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-2 border-b shrink-0"
                  style={{
                    background: "rgba(56, 189, 248, 0.09)",
                    borderColor: "rgba(56, 189, 248, 0.25)",
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }}
                    />
                    <span className="label-caps truncate" style={{ color: "var(--ok)", fontSize: "9px" }}>
                      Pass Verified · ID #{card.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>

                  {/* Keyboard-navigable view switcher */}
                  <div
                    className="inline-flex rounded-lg p-1 gap-1 shrink-0"
                    style={{ background: "#090a0d", border: "1px solid rgba(255, 255, 255, 0.1)" }}
                  >
                    {(
                      [
                        { id: "overview", label: "Overview" },
                        { id: "quests", label: "Quests" },
                        { id: "passport", label: "Passport" },
                        { id: "activity", label: "Activity" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setKioskTab(tab.id);
                          resetKioskCountdown();
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer ${
                          kioskTab === tab.id ? "text-black" : "text-white/70 hover:text-white"
                        }`}
                        style={kioskTab === tab.id ? { background: "var(--primary)" } : undefined}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 sm:p-5 flex flex-col gap-3 min-h-0 overflow-hidden">
                {/* Player Name + Section Rank */}
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <h2 className="font-arcade text-2xl sm:text-3xl lg:text-4xl text-white truncate">
                    {card.name || "Player"}
                  </h2>
                  {card.section && (
                    <span
                      className="px-2 py-0.5 rounded text-[11px] font-bold max-w-full truncate"
                      style={{
                        background: "rgba(56, 189, 248, 0.14)",
                        border: "1px solid rgba(56, 189, 248, 0.4)",
                        color: "var(--primary)",
                      }}
                    >
                      🏫 {card.section}
                      {sectionStanding
                        ? ` · #${sectionStanding.rank}/${sectionStanding.total} (${sectionStanding.tickets.toLocaleString()} tix)`
                        : ""}
                    </span>
                  )}
                </div>

                {kioskTab === "overview" ? (
                  <div className="flex flex-col gap-2.5 min-h-0">
                    {/* Big Coins & Tickets */}
                    <div className="grid grid-cols-2 gap-3">
                      <div
                        className="p-3 sm:p-4 rounded-xl flex flex-col gap-0.5 min-w-0 overflow-hidden"
                        style={{ background: "#0a0b10", border: "1px solid rgba(255, 184, 0, 0.45)" }}
                      >
                        <span className="label-caps" style={{ color: "var(--muted)", fontSize: "9px" }}>
                          Coins
                        </span>
                        <span className="font-mono font-bold text-2xl sm:text-3xl lg:text-4xl glow-coin leading-none truncate" style={{ color: "var(--coin)" }}>
                          {card.coins.toLocaleString()}
                        </span>
                      </div>
                      <div
                        className="p-3 sm:p-4 rounded-xl flex flex-col gap-0.5 min-w-0 overflow-hidden"
                        style={{ background: "#0a0b10", border: "1px solid rgba(255, 0, 127, 0.45)" }}
                      >
                        <span className="label-caps" style={{ color: "var(--muted)", fontSize: "9px" }}>
                          Tickets
                        </span>
                        <span className="font-mono font-bold text-2xl sm:text-3xl lg:text-4xl glow-ticket leading-none truncate" style={{ color: "var(--secondary)" }}>
                          {card.tickets.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Compact Math Passport Progress Pill */}
                    {(() => {
                      const passport = getPassportProgress(card);
                      return (
                        <div
                          className="px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3"
                          style={{ background: "#0a0b10", border: "1px solid rgba(0, 240, 255, 0.25)" }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span>🎓</span>
                            <span className="label-caps" style={{ color: "var(--primary)", fontSize: "10px" }}>
                              Math Passport
                            </span>
                            <span className="text-xs truncate" style={{ color: "var(--muted)" }}>
                              {passport.nextMilestone
                                ? `Next: +${passport.nextMilestone.bonusTickets} tix at ${passport.nextMilestone.requiredStamps}`
                                : "All milestones unlocked!"}
                            </span>
                          </div>
                          <span className="font-mono text-sm font-bold shrink-0" style={{ color: "var(--ok)" }}>
                            {passport.collectedCount}/{passport.totalCount}
                          </span>
                        </div>
                      );
                    })()}

                    {/* Badges & Quests Summary Capsules */}
                    {(() => {
                      const badges = computePlayerBadges(card);
                      const unlockedBadges = badges.filter((b) => b.unlocked);
                      const quests = computePlayerQuests(card);
                      const doneQuests = quests.filter((q) => q.completed).length;
                      const readyQuests = quests.filter((q) => q.completed && !q.claimed).length;
                      return (
                        <div className="grid grid-cols-2 gap-3">
                          <div
                            className="px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2"
                            style={{ background: "#0a0b10", border: "1px solid rgba(255, 184, 0, 0.25)" }}
                          >
                            <div className="min-w-0">
                              <span className="label-caps block" style={{ color: "var(--coin)", fontSize: "9px" }}>
                                🏅 Badges
                              </span>
                              <span className="text-xs text-white truncate block">
                                {unlockedBadges.length > 0
                                  ? unlockedBadges.map((b) => b.icon).join(" ")
                                  : "None yet"}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-bold shrink-0" style={{ color: "var(--coin)" }}>
                              {unlockedBadges.length}/{badges.length}
                            </span>
                          </div>
                          <div
                            className="px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2"
                            style={{ background: "#0a0b10", border: "1px solid rgba(0, 240, 255, 0.25)" }}
                          >
                            <div className="min-w-0">
                              <span className="label-caps block" style={{ color: "var(--primary)", fontSize: "9px" }}>
                                🎯 Quests
                              </span>
                              <span className="text-xs truncate block" style={{ color: readyQuests > 0 ? "var(--ok)" : "var(--muted)" }}>
                                {readyQuests > 0 ? `${readyQuests} ready (→)` : "Press → to view"}
                              </span>
                            </div>
                            <span className="font-mono text-xs font-bold shrink-0" style={{ color: "var(--primary)" }}>
                              {doneQuests}/{quests.length}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Prizes Redeemed (compact top 3) */}
                    {(() => {
                      const redeemedPrizes = (card.recentLogs ?? []).filter((l) => l.type === "redeem");
                      return (
                        <div
                          className="px-3.5 py-2.5 rounded-xl flex flex-col gap-1.5"
                          style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
                        >
                          <div className="flex items-center justify-between">
                            <span className="label-caps" style={{ color: "var(--secondary)", fontSize: "9px" }}>
                              🎁 Prizes Redeemed
                            </span>
                            <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                              {redeemedPrizes.length} claimed
                            </span>
                          </div>
                          {redeemedPrizes.length === 0 ? (
                            <p className="text-xs" style={{ color: "var(--dim)" }}>
                              No prizes redeemed yet — visit the Prize Counter!
                            </p>
                          ) : (
                            <ul className="flex flex-col gap-1">
                              {redeemedPrizes.slice(0, 3).map((p) => (
                                <li key={p.id} className="flex items-center justify-between text-xs">
                                  <span className="text-white font-semibold truncate">{p.label}</span>
                                  <span className="font-mono shrink-0 ml-2" style={{ color: "var(--secondary)" }}>
                                    {Math.abs(p.delta)} tix
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : kioskTab === "quests" ? (
                  <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                    <QuestsPanel card={card} onCardUpdated={setCard} compact />
                  </div>
                ) : kioskTab === "passport" ? (
                  /* Math Passport Stamps Tab */
                  (() => {
                    const passport = getPassportProgress(card);
                    const collectedSet = new Set(passport.collectedIds);
                    return (
                      <div
                        className="p-3 rounded-xl flex flex-col gap-2 min-h-0 flex-1 overflow-hidden"
                        style={{ background: "#0a0b10", border: "1px solid rgba(0, 240, 255, 0.25)" }}
                      >
                        <div className="flex items-center justify-between shrink-0">
                          <span className="label-caps" style={{ color: "var(--primary)", fontSize: "10px" }}>
                            🎓 Math Passport Stamps
                          </span>
                          <span className="font-mono text-xs font-bold" style={{ color: "var(--ok)" }}>
                            {passport.collectedCount} / {passport.totalCount} Collected
                          </span>
                        </div>
                        <div className="grid grid-cols-2 lg:grid-cols-3 gap-1.5 overflow-y-auto min-h-0 pr-1">
                          {PASSPORT_STAMPS.map((stamp) => {
                            const has = collectedSet.has(stamp.id);
                            return (
                              <div
                                key={stamp.id}
                                className="p-2 rounded-lg flex items-center gap-2 min-w-0"
                                style={{
                                  background: has ? "rgba(57, 255, 20, 0.08)" : "rgba(255, 255, 255, 0.02)",
                                  border: `1px solid ${has ? "rgba(57, 255, 20, 0.4)" : "rgba(255, 255, 255, 0.06)"}`,
                                  opacity: has ? 1 : 0.6,
                                }}
                              >
                                <span className="text-sm shrink-0">{has ? "✅" : "⬜"}</span>
                                <div className="min-w-0">
                                  <p className="text-[11px] font-semibold text-white truncate">{stamp.name}</p>
                                  <p className="text-[9px] truncate" style={{ color: stamp.color }}>
                                    {stamp.mathConcept}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  /* Recent Activity Tab */
                  <div
                    className="p-3.5 rounded-xl flex flex-col gap-2 min-h-0 flex-1 overflow-hidden"
                    style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
                  >
                    <div className="flex items-center justify-between shrink-0">
                      <span className="label-caps" style={{ color: "var(--primary)", fontSize: "10px" }}>
                        Recent Activity
                      </span>
                      <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                        {(card.recentLogs ?? []).length} events
                      </span>
                    </div>
                    {(card.recentLogs ?? []).length === 0 ? (
                      <p className="text-xs" style={{ color: "var(--dim)" }}>
                        No activity recorded yet.
                      </p>
                    ) : (
                      <ul ref={kioskListRef} className="flex flex-col gap-1.5 overflow-y-auto min-h-0 pr-1">
                        {(card.recentLogs ?? []).slice(0, 12).map((log) => (
                          <li key={log.id} className="flex items-center justify-between text-xs border-b pb-1" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                            <span className="text-white font-medium truncate">{log.label}</span>
                            <span
                              className="font-mono shrink-0 ml-2"
                              style={{
                                color:
                                  log.type === "voucher"
                                    ? "var(--primary)"
                                    : log.delta >= 0
                                    ? "var(--ok)"
                                    : "var(--secondary)",
                              }}
                            >
                              {log.type === "voucher" && log.delta === 0
                                ? "🎟️ PERK"
                                : log.delta >= 0
                                ? `+${log.delta}`
                                : log.delta}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Bottom Row: Auto-Dismiss Bar + Clear Button on the Right */}
                <div className="flex items-center gap-3 pt-1 shrink-0">
                  <div className="flex-1 flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                      <span>← → Switch Tab · Space Clear</span>
                      <span>{kioskCountdown}s</span>
                    </div>
                    <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "#090a0d" }}>
                      <div
                        className="h-full rounded-full transition-[width] duration-1000 ease-linear"
                        style={{
                          width: `${(kioskCountdown / 5) * 100}%`,
                          background: "var(--primary)",
                          boxShadow: "0 0 8px rgba(56, 189, 248, 0.6)",
                        }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCard(null);
                      setCardId("");
                    }}
                    className="btn btn-secondary text-xs px-3.5 shrink-0 active:scale-[0.96]"
                    style={{ minHeight: "34px" }}
                  >
                    Clear ({kioskCountdown}s)
                  </button>
                </div>
                </div>
              </section>
            ) : (
              <div
                className="rounded-2xl overflow-hidden shadow-2xl"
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
                    🪪 Self-Check Kiosk · Standby
                  </span>
                  <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }} />
                </div>
                <div className="p-8 sm:p-12 flex flex-col items-center justify-center text-center gap-3">
                  <span className="text-4xl sm:text-5xl">🎟️</span>
                  <h2 className="font-arcade text-xl sm:text-3xl text-white">
                    Ready for Next Player
                  </h2>
                  <p className="text-xs sm:text-sm max-w-md" style={{ color: "var(--muted)" }}>
                    Present your QR pass to the camera on the left to check your coins, tickets, section rank, quests, and prizes.
                  </p>
                  <span className="font-mono text-[11px] px-3 py-1 rounded-full" style={{ background: "#090a0d", color: "var(--dim)", border: "1px solid rgba(255,255,255,0.08)" }}>
                    ← → Switch Tab · Esc Exit
                  </span>
                </div>
              </div>
            )}
          </div>
        </main>
      ) : (
      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        <div className={`flex flex-col gap-6 ${card ? "md:grid md:grid-cols-12 md:items-start" : "max-w-md w-full mx-auto"}`}>
          <div className={`flex flex-col gap-5 ${card ? "md:col-span-5" : ""}`}>
            {/* Card Scan Hardware Chassis */}
            <section
              className="rounded-2xl overflow-hidden shadow-2xl"
              style={{
                background: "linear-gradient(180deg, #111927 0%, #101116 100%)",
                border: "1px solid rgba(56, 189, 248, 0.35)",
              }}
            >
              <div
                className="px-5 py-3 flex items-center justify-between border-b"
                style={{
                  background: "rgba(56, 189, 248, 0.08)",
                  borderColor: "rgba(56, 189, 248, 0.22)",
                }}
              >
                <span className="label-caps" style={{ color: "var(--primary)" }}>
                  🪪 Pass Reader Terminal
                </span>
                <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                  QR or Pass ID
                </span>
              </div>

              <div className="p-5 flex flex-col gap-4">
              <button
                type="button"
                onClick={() => setIsCameraOpen(true)}
                className="btn btn-primary w-full text-base font-bold active:scale-[0.97]"
                style={{ minHeight: "52px", boxShadow: "0 10px 28px -10px rgba(56, 189, 248, 0.55)" }}
                id="player-camera-btn"
              >
                <span>Scan Player Card QR</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
                <span className="label-caps" style={{ color: "var(--dim)" }}>
                  or enter ID
                </span>
                <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
              </div>

              <div className="flex gap-2">
                <input
                  id="player-card-id"
                  type="text"
                  value={cardId}
                  onChange={(e) => setCardId(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleLookup()}
                  placeholder="Paste or type Pass ID"
                  className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => handleLookup()}
                  disabled={loading || !cardId.trim()}
                  className="btn btn-secondary px-4 text-xs shrink-0 active:scale-[0.96]"
                >
                  {loading ? "..." : "Look Up"}
                </button>
              </div>
              </div>
            </section>

            {/* Player Identity & Segmented Balance Capsules */}
            {card && (
              <section
                className="rounded-2xl p-5 flex flex-col gap-4 animate-panel-in shadow-2xl"
                style={{
                  background: "linear-gradient(180deg, #161922 0%, #101116 100%)",
                  border: "1px solid rgba(56, 189, 248, 0.3)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="label-caps" style={{ color: "var(--muted)" }}>
                      Player Pass
                    </span>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <h1 className="font-arcade text-2xl text-white truncate">
                        {card.name || "Unregistered Card"}
                      </h1>
                      {card.section && (
                        <span
                          className="px-2 py-0.5 rounded text-[11px] font-bold"
                          style={{
                            background: "rgba(0, 240, 255, 0.14)",
                            border: "1px solid rgba(0, 240, 255, 0.4)",
                            color: "var(--primary)",
                          }}
                        >
                          🏫 {card.section}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-xs mt-1" style={{ color: "var(--dim)" }}>
                      ID #{card.id.slice(0, 8).toUpperCase()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className="label-caps px-2.5 py-1 rounded"
                      style={{
                        background: card.name ? "rgba(57, 255, 20, 0.14)" : "rgba(255, 184, 0, 0.14)",
                        color: card.name ? "var(--ok)" : "var(--coin)",
                        border: `1px solid ${card.name ? "rgba(57, 255, 20, 0.45)" : "rgba(255, 184, 0, 0.45)"}`,
                      }}
                    >
                      {card.name ? "ACTIVE" : "UNREGISTERED"}
                    </span>
                    <button
                      type="button"
                      id="player-clear-card"
                      onClick={() => {
                        setCard(null);
                        setCardId("");
                      }}
                      className="label-caps px-2.5 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                      style={{
                        fontSize: "9px",
                        background: "rgba(255, 77, 109, 0.14)",
                        color: "var(--err)",
                        border: "1px solid rgba(255, 77, 109, 0.4)",
                      }}
                    >
                      ✕ Clear
                    </button>
                  </div>
                </div>

                {/* Segmented Balance Capsules */}
                <div className="grid grid-cols-2 gap-3 pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                  <div
                    className="p-3.5 rounded-lg flex flex-col gap-1 border min-w-0 overflow-hidden"
                    style={{
                      background: "var(--bg)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <span className="label-caps" style={{ color: "var(--muted)" }}>
                      Coins
                    </span>
                    <span
                      className="font-mono font-bold text-2xl sm:text-3xl leading-none truncate"
                      style={{ color: "var(--coin)" }}
                    >
                      {card.coins.toLocaleString()}
                    </span>
                  </div>

                  <div
                    className="p-3.5 rounded-lg flex flex-col gap-1 border min-w-0 overflow-hidden"
                    style={{
                      background: "var(--bg)",
                      borderColor: "var(--border)",
                    }}
                  >
                    <span className="label-caps" style={{ color: "var(--muted)" }}>
                      Tickets
                    </span>
                    <span
                      className="font-mono font-bold text-2xl sm:text-3xl leading-none truncate"
                      style={{ color: "var(--secondary)" }}
                    >
                      {card.tickets.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Promo / Voucher Code Redemption */}
                <div className="pt-2 border-t flex flex-col gap-2" style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}>
                  <span className="label-caps" style={{ color: "var(--primary)" }}>
                    🎟️ Redeem Promo Code
                  </span>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => e.key === "Enter" && handleRedeemPromo()}
                      placeholder="Enter promo code"
                      className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleRedeemPromo}
                      disabled={promoLoading || !promoCode.trim()}
                      className="btn btn-secondary px-3.5 text-xs shrink-0"
                      style={{ minHeight: "36px" }}
                    >
                      {promoLoading ? "..." : "Claim"}
                    </button>
                  </div>
                  {(card.vouchers ?? []).length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1">
                      <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                        Active Vouchers &amp; Perks ({(card.vouchers ?? []).length})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(card.vouchers ?? []).map((v) => (
                          <span
                            key={v.id}
                            className="px-2 py-0.5 rounded text-[11px] font-semibold"
                            style={{
                              background: "rgba(0, 240, 255, 0.12)",
                              color: "var(--primary)",
                              border: "1px solid rgba(0, 240, 255, 0.3)",
                            }}
                            title={`From: ${v.source}`}
                          >
                            🎟️ {v.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* Right Column: Tabbed Math Passport & Recent Activity */}
          {card && (
            <div className="md:col-span-7 flex flex-col gap-4 animate-panel-in">
              <BadgesPanel card={card} />
              <QuestsPanel card={card} onCardUpdated={setCard} />
              <div
                className="inline-flex rounded-xl p-1 gap-1 w-fit max-w-full overflow-x-auto"
                style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
              >
                <button
                  type="button"
                  onClick={() => setProfileTab("passport")}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
                  style={{
                    background: profileTab === "passport" ? "rgba(0, 240, 255, 0.14)" : "transparent",
                    color: profileTab === "passport" ? "var(--primary)" : "var(--muted)",
                    border: profileTab === "passport" ? "1px solid rgba(0, 240, 255, 0.45)" : "1px solid transparent",
                  }}
                >
                  🎓 Math Passport
                </button>
                <button
                  type="button"
                  onClick={() => setProfileTab("activity")}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
                  style={{
                    background: profileTab === "activity" ? "rgba(255, 0, 127, 0.14)" : "transparent",
                    color: profileTab === "activity" ? "var(--secondary)" : "var(--muted)",
                    border: profileTab === "activity" ? "1px solid rgba(255, 0, 127, 0.45)" : "1px solid transparent",
                  }}
                >
                  Recent Activity ({card.recentLogs?.length || 0})
                </button>
              </div>

              {/* Math Passport Stamp Collection */}
              {profileTab === "passport" && (() => {
                const passport = getPassportProgress(card);
                const collectedSet = new Set(passport.collectedIds);
                return (
                  <section className="card p-4 sm:p-5 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-arcade text-base text-white">🎓 Math Passport</h2>
                        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                          Play math booths to collect stamps &amp; unlock automatic ticket bonuses!
                        </p>
                      </div>
                      <span
                        className="font-mono text-xs font-bold px-2.5 py-1 rounded-full"
                        style={{
                          background: "rgba(0, 240, 255, 0.12)",
                          color: "var(--primary)",
                          border: "1px solid rgba(0, 240, 255, 0.35)",
                        }}
                      >
                        {passport.collectedCount} / {passport.totalCount} Stamps
                      </span>
                    </div>

                    {/* Milestone Badges */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PASSPORT_MILESTONES.map((m) => {
                        const unlocked = passport.unlockedMilestones.includes(m.key) || passport.collectedCount >= m.requiredStamps;
                        return (
                          <div
                            key={m.key}
                            className="px-3 py-2 rounded-lg flex items-center justify-between text-xs"
                            style={{
                              background: unlocked ? "rgba(57, 255, 20, 0.1)" : "#0a0b10",
                              border: `1px solid ${unlocked ? "rgba(57, 255, 20, 0.4)" : "rgba(255, 255, 255, 0.08)"}`,
                            }}
                          >
                            <span className="font-semibold text-white">
                              {unlocked ? "🏆" : "🔒"} {m.label} ({m.requiredStamps})
                            </span>
                            <span className="font-mono font-bold" style={{ color: unlocked ? "var(--ok)" : "var(--coin)" }}>
                              +{m.bonusTickets} tix
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {/* Stamp Grid */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {PASSPORT_STAMPS.map((stamp) => {
                        const has = collectedSet.has(stamp.id);
                        return (
                          <div
                            key={stamp.id}
                            className="p-2.5 rounded-lg flex items-center gap-2.5"
                            style={{
                              background: has ? "rgba(57, 255, 20, 0.08)" : "#0a0b10",
                              border: `1px solid ${has ? "rgba(57, 255, 20, 0.4)" : "rgba(255, 255, 255, 0.07)"}`,
                              opacity: has ? 1 : 0.65,
                            }}
                          >
                            <span className="text-base shrink-0">{has ? "✅" : "⬜"}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-white truncate">{stamp.name}</p>
                              <p className="text-[11px] truncate" style={{ color: stamp.color }}>
                                {stamp.mathConcept}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })()}

              {profileTab === "activity" && (
              <section className="card p-4 sm:p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-arcade text-base text-white">Recent Activity</h2>
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    {card.recentLogs?.length || 0} Events
                  </span>
                </div>

                {!card.recentLogs || card.recentLogs.length === 0 ? (
                  <div className="py-10 text-center flex flex-col items-center gap-2">
                    <p className="text-sm font-semibold" style={{ color: "var(--muted)" }}>
                      No activity recorded on this pass yet.
                    </p>
                    <p className="text-xs" style={{ color: "var(--dim)" }}>
                      Visit Cashier to load coins or Booth to play games.
                    </p>
                  </div>
                ) : (
                  <ul className="flex flex-col gap-2 max-h-[520px] overflow-y-auto pr-1">
                    {card.recentLogs.map((log) => {
                      const isCoins = log.currency === "coins";
                      const isVoucher = log.type === "voucher";
                      const isPositive = log.delta > 0;
                      const deltaColor =
                        log.type === "win"
                          ? "var(--ok)"
                          : log.type === "voucher"
                          ? "var(--primary)"
                          : log.type === "recharge" || log.type === "refund"
                          ? "var(--coin)"
                          : log.type === "redeem"
                          ? "var(--secondary)"
                          : log.type === "loss"
                          ? "var(--muted)"
                          : "var(--err)";

                      const badge =
                        log.type === "recharge"
                          ? "LOAD"
                          : log.type === "win"
                          ? "WIN"
                          : log.type === "loss" || log.type === "charge"
                          ? "PLAY"
                          : log.type === "redeem"
                          ? "PRIZE"
                          : log.type === "refund"
                          ? "REFUND"
                          : log.type === "voucher"
                          ? "PERK"
                          : "ACT";

                      let timeStr = "";
                      try {
                        const d = new Date(log.timestamp);
                        timeStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                      } catch {
                        timeStr = "";
                      }

                      return (
                        <li
                          key={log.id}
                          className="p-3 rounded-lg flex items-center justify-between gap-3 transition-colors hover:bg-[#1a1c29]"
                          style={{
                            background: "rgba(10, 11, 16, 0.65)",
                            border: "1px solid rgba(255, 255, 255, 0.06)",
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="label-caps px-2 py-1 rounded shrink-0"
                              style={{
                                fontSize: "9px",
                                background: `${deltaColor}18`,
                                color: deltaColor,
                                border: `1px solid ${deltaColor}44`,
                              }}
                            >
                              {badge}
                            </span>
                            <div className="flex flex-col min-w-0">
                              <span className="font-semibold text-xs sm:text-sm text-white truncate">
                                {log.label}
                              </span>
                              <span className="text-[11px] font-mono" style={{ color: "var(--dim)" }}>
                                {isVoucher
                                  ? `${timeStr || "Recent"} · Card Perk`
                                  : `${timeStr || "Recent"} · Bal: ${log.balanceAfter} ${log.currency}`}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {isVoucher && log.delta === 0 ? (
                              <>
                                <span className="font-mono font-bold text-sm block" style={{ color: deltaColor }}>
                                  🎟️
                                </span>
                                <span className="label-caps" style={{ fontSize: "9px", color: "var(--dim)" }}>
                                  perk
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="font-mono font-bold text-sm block" style={{ color: deltaColor }}>
                                  {isPositive ? `+${log.delta}` : `${log.delta}`}
                                </span>
                                <span className="label-caps" style={{ fontSize: "9px", color: "var(--dim)" }}>
                                  {isCoins ? "coins" : "tix"}
                                </span>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              )}
            </div>
          )}
        </div>
      </main>
      )}

      <QrCameraScanner
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={(code) => handleLookup(code)}
        title="Player Profile — Scan Pass"
      />
    </div>
  );
}
