"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  subscribeLeaderboard,
  subscribeAnalytics,
  subscribeInventory,
  subscribeLuckyDraw,
  subscribeEventBanner,
  subscribeBoothStatuses,
  subscribeBoothQueues,
  subscribeLiveAuction,
  subscribeFlashBounty,
  getGameAnalytics,
  ArcadeCard,
  ArcadeAnalytics,
  LuckyDrawState,
  EventBanner,
  BoothStatus,
  BoothQueue,
  LiveAuctionState,
  FlashBounty,
} from "@/lib/cards";
import { useCatalog } from "@/lib/useCatalog";
import EventCountdown from "@/components/EventCountdown";
import LiveBannerStrip from "@/components/LiveBannerStrip";
import BoothTelemetryHUD from "@/components/BoothTelemetryHUD";
import { playCoinSound, playMinorWinSound, playGrandWinSound, playTickSound } from "@/lib/audio";

type MetricFilter = "tickets" | "coins";
type Tab = "leaderboard" | "games";
type JumbotronSlide = "leaderboard" | "booths" | "prizes" | "titles" | "facts";
const JUMBOTRON_SLIDES: JumbotronSlide[] = ["leaderboard", "booths", "prizes", "titles", "facts"];

const PROBABILITY_FACTS = [
  {
    title: "Monty Hall Paradox",
    stat: "66.7%",
    fact: "Switching doors after a host reveals a goat doubles your win probability from 1/3 to 2/3.",
    color: "var(--primary)",
  },
  {
    title: "Two-Dice Most Common Sum",
    stat: "7 (16.7%)",
    fact: "There are 6 ways to roll a 7 out of 36 outcomes — making 7 the single most likely roll.",
    color: "var(--coin)",
  },
  {
    title: "Plinko & Pascal's Triangle",
    stat: "Binomial",
    fact: "Every peg bounce is a 50/50 trial. Center slots collect the most paths, forming a bell curve.",
    color: "var(--secondary)",
  },
  {
    title: "Gambler's Fallacy",
    stat: "Independent",
    fact: "Five heads in a row does NOT make tails 'due' next — a fair coin has no memory.",
    color: "var(--ok)",
  },
  {
    title: "Law of Large Numbers",
    stat: "n → ∞",
    fact: "Short streaks can swing wildly, but over hundreds of plays, outcomes converge to expected value.",
    color: "var(--primary)",
  },
  {
    title: "Birthday Paradox",
    stat: "23 People",
    fact: "In a group of just 23 students, there is already a >50% chance two share a birthday.",
    color: "var(--coin)",
  },
];

const BOOTH_STATUS_META: Record<BoothStatus, { label: string; color: string; bg: string; border: string }> = {
  open: { label: "Open", color: "var(--ok)", bg: "rgba(34, 197, 94, 0.1)", border: "rgba(34, 197, 94, 0.35)" },
  busy: { label: "Busy", color: "var(--coin)", bg: "rgba(245, 158, 11, 0.1)", border: "rgba(245, 158, 11, 0.35)" },
  break: { label: "Break", color: "var(--err)", bg: "rgba(239, 68, 68, 0.1)", border: "rgba(239, 68, 68, 0.35)" },
};

interface TitleAward {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  color: string;
  winner: string | null;
  stat: string;
}

function getCardLogStats(card: ArcadeCard) {
  const logs = card.recentLogs ?? [];
  let maxWin = 0;
  let coinsSpent = 0;
  let plays = 0;
  let wins = 0;
  let losses = 0;
  let redeems = 0;
  let recharges = 0;
  let bestStreak = 0;
  let curStreak = 0;

  for (const log of logs) {
    if (log.type === "win") {
      wins++;
      if (log.delta > maxWin) maxWin = log.delta;
      curStreak++;
      if (curStreak > bestStreak) bestStreak = curStreak;
    } else if (log.type === "loss") {
      losses++;
      curStreak = 0;
    } else if (log.type === "charge") {
      plays++;
      coinsSpent += Math.abs(log.delta);
    } else if (log.type === "redeem") {
      redeems++;
    } else if (log.type === "recharge") {
      recharges++;
    }
  }

  const resolved = wins + losses;
  const winRate = resolved >= 3 ? Math.round((wins / resolved) * 100) : 0;

  return {
    maxWin,
    coinsSpent,
    plays,
    wins,
    losses,
    redeems,
    recharges,
    bestStreak,
    winRate,
    boothsCount: (card.playedGames ?? []).length,
    isMathMaster: (card.passportMilestones ?? []).includes("complete") ? 1 : 0,
  };
}

function computePlayerTitles(cards: ArcadeCard[]): TitleAward[] {
  const enriched = cards.map((c) => ({
    name: c.name || `#${c.id.slice(0, 6).toUpperCase()}`,
    tickets: c.tickets || 0,
    coins: c.coins || 0,
    ...getCardLogStats(c),
  }));

  const pickBest = (
    scoreFn: (p: (typeof enriched)[number]) => number,
    formatFn: (score: number) => string
  ) => {
    let best: (typeof enriched)[number] | null = null;
    let bestScore = 0;
    for (const p of enriched) {
      const s = scoreFn(p);
      if (s > bestScore) {
        bestScore = s;
        best = p;
      }
    }
    return {
      winner: best ? best.name : null,
      stat: best ? formatFn(bestScore) : "Unclaimed",
    };
  };

  const specs: {
    id: string;
    icon: string;
    title: string;
    subtitle: string;
    color: string;
    score: (p: (typeof enriched)[number]) => number;
    format: (s: number) => string;
  }[] = [
    { id: "tycoon", icon: "🏆", title: "Ticket Tycoon", subtitle: "Most tickets", color: "var(--secondary)", score: (p) => p.tickets, format: (s) => `${s.toLocaleString()} tix` },
    { id: "whale", icon: "🪙", title: "Coin Whale", subtitle: "Most coins", color: "var(--coin)", score: (p) => p.coins, format: (s) => `${s.toLocaleString()} coins` },
    { id: "jackpot", icon: "🎟️", title: "Jackpot Winner", subtitle: "Biggest single win", color: "var(--ok)", score: (p) => p.maxWin, format: (s) => `+${s.toLocaleString()} tix` },
    { id: "spender", icon: "💸", title: "Big Spender", subtitle: "Most coins spent", color: "var(--primary)", score: (p) => p.coinsSpent, format: (s) => `${s.toLocaleString()} spent` },
    { id: "master", icon: "🎓", title: "Math Master", subtitle: "Full passport", color: "var(--ok)", score: (p) => p.isMathMaster, format: () => "All stamps!" },
    { id: "hopper", icon: "🧭", title: "Booth Hopper", subtitle: "Most booths tried", color: "var(--primary)", score: (p) => p.boothsCount, format: (s) => `${s} booths` },
    { id: "regular", icon: "🕹️", title: "Arcade Regular", subtitle: "Most plays", color: "var(--secondary)", score: (p) => p.plays, format: (s) => `${s} plays` },
    { id: "streak", icon: "🔥", title: "Hot Streak", subtitle: "Consecutive wins", color: "var(--coin)", score: (p) => p.bestStreak, format: (s) => `${s} in a row` },
    { id: "lucky", icon: "🍀", title: "Lucky Duck", subtitle: "Best win rate (3+)", color: "var(--ok)", score: (p) => p.winRate, format: (s) => `${s}% wins` },
    { id: "hunter", icon: "🎁", title: "Prize Hunter", subtitle: "Most redemptions", color: "var(--secondary)", score: (p) => p.redeems, format: (s) => `${s} claimed` },
    { id: "house", icon: "💀", title: "House Favorite", subtitle: "Never gives up", color: "var(--err)", score: (p) => p.losses, format: (s) => `${s} losses` },
    { id: "patron", icon: "🏦", title: "VIP Patron", subtitle: "Most coin reloads", color: "var(--coin)", score: (p) => p.recharges, format: (s) => `${s} reloads` },
  ];

  return specs.map(({ id, icon, title, subtitle, color, score, format }) => ({
    id,
    icon,
    title,
    subtitle,
    color,
    ...pickBest(score, format),
  }));
}

function AutoScrollBox({
  children,
  className = "",
  speedPxPerSec = 34,
}: {
  children: React.ReactNode;
  className?: string;
  speedPxPerSec?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafId = 0;
    let lastTs = performance.now();
    let pauseUntil = performance.now() + 1500;
    let direction: 1 | -1 = 1;
    let pos = el.scrollTop;

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll > 2) {
        if (pos > maxScroll) pos = maxScroll;
        if (now >= pauseUntil) {
          pos += direction * speedPxPerSec * dt;
          if (direction === 1 && pos >= maxScroll) {
            pos = maxScroll;
            direction = -1;
            pauseUntil = now + 1800;
          } else if (direction === -1 && pos <= 0) {
            pos = 0;
            direction = 1;
            pauseUntil = now + 1800;
          }
          el.scrollTop = pos;
        }
      } else {
        pos = 0;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [speedPxPerSec]);

  return (
    <div
      ref={ref}
      className={`overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {children}
    </div>
  );
}

export default function LeaderboardPage() {
  const { games: gamesData, rewards: rewardsData } = useCatalog();
  const [cards, setCards] = useState<ArcadeCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<MetricFilter>("tickets");
  const [tab, setTab] = useState<Tab>("leaderboard");
  const [analytics, setAnalytics] = useState<Partial<ArcadeAnalytics>>({});
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [luckyDraw, setLuckyDraw] = useState<LuckyDrawState | null>(null);
  const [eventBanner, setEventBanner] = useState<EventBanner | null>(null);
  const [boothStatuses, setBoothStatuses] = useState<Record<string, BoothStatus>>({});
  const [boothQueues, setBoothQueues] = useState<Record<string, BoothQueue>>({});
  const [liveAuction, setLiveAuction] = useState<LiveAuctionState | null>(null);
  const [flashBounty, setFlashBounty] = useState<FlashBounty | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tvMode, setTvMode] = useState(false);
  const [autoCycle, setAutoCycle] = useState(true);
  const [tvSound, setTvSound] = useState(false);
  const [clock, setClock] = useState("");
  const [jackpotAlert, setJackpotAlert] = useState<{ player: string; delta: number; label: string } | null>(null);
  const [flashRemainingSec, setFlashRemainingSec] = useState(0);
  const [drawSpinName, setDrawSpinName] = useState<string | null>(null);
  const lastWinIdRef = useRef<string | null>(null);
  const lastDrawIsoRef = useRef<string | null>(null);
  const lastBannerSigRef = useRef<string | null>(null);
  const jackpotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Auto-cycling Jumbotron slides ─────────────────────────────────
  const [currentSlide, setCurrentSlide] = useState<JumbotronSlide>("leaderboard");
  const [spotlightIdx, setSpotlightIdx] = useState(0);
  const [showKeybinds, setShowKeybinds] = useState(false);

  // ── Spotlight kinds — computed at component scope so the timer useEffect can see them ──
  type SpotKind =
    | "luckyDraw"
    | "auction"
    | "flashEvent"
    | "flashBounty"
    | "trivia"
    | "banner"
    | "multiplier"
    | "playDiscount"
    | "prizeDiscount";

  const activeSpots = useMemo<SpotKind[]>(() => {
    const spots: SpotKind[] = [];
    if (luckyDraw?.active) spots.push("luckyDraw");
    if (liveAuction?.active && !liveAuction.settled) spots.push("auction");
    if (flashRemainingSec > 0 && eventBanner?.flashLabel) spots.push("flashEvent");
    if (
      flashBounty?.active &&
      flashBounty.remainingClaims > 0 &&
      new Date(flashBounty.endsAtIso).getTime() > nowMs
    ) {
      spots.push("flashBounty");
    }
    if (eventBanner?.triviaQuestion || eventBanner?.triviaWinnerName) spots.push("trivia");
    if (eventBanner?.active && eventBanner.title.trim()) spots.push("banner");
    if ((eventBanner?.ticketMultiplier ?? 1) > 1) spots.push("multiplier");
    if ((eventBanner?.playDiscountPercent ?? 0) > 0) spots.push("playDiscount");
    if ((eventBanner?.prizeDiscountPercent ?? 0) > 0) spots.push("prizeDiscount");
    return spots;
  }, [luckyDraw, liveAuction, flashRemainingSec, eventBanner, flashBounty, nowMs]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("tv") === "1") {
        setTvMode(true);
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!tvMode) return;
    const updateClock = () =>
      setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    updateClock();
    const t = setInterval(updateClock, 10000);
    return () => clearInterval(t);
  }, [tvMode]);

  useEffect(() => {
    if (!tvMode || !autoCycle) return;
    const id = setInterval(() => {
      setMetric((prev) => (prev === "tickets" ? "coins" : "tickets"));
    }, 15000);
    return () => clearInterval(id);
  }, [tvMode, autoCycle]);

  // ── Jumbotron slide cycling (13 s per slide) & spotlight cycling (6 s) ──
  useEffect(() => {
    if (!tvMode || !autoCycle) return;
    const id = setInterval(() => {
      setCurrentSlide((prev) => {
        const idx = JUMBOTRON_SLIDES.indexOf(prev);
        return JUMBOTRON_SLIDES[(idx + 1) % JUMBOTRON_SLIDES.length];
      });
    }, 13000);
    return () => clearInterval(id);
  }, [tvMode, autoCycle]);

  // Spotlight auto-cycle: only tick when 2+ events are active
  useEffect(() => {
    if (!tvMode || !autoCycle || activeSpots.length <= 1) return;
    const spotId = setInterval(() => {
      setSpotlightIdx((prev) => prev + 1);
    }, 6000);
    return () => clearInterval(spotId);
  }, [tvMode, autoCycle, activeSpots.length]);

  useEffect(() => {
    const unsubscribe = subscribeLeaderboard((updated) => {
      setCards(updated);
      setLoading(false);
    }, 2000);
    return () => unsubscribe();
  }, []);

  // Stable subscriptions — no dependency on tvSound so they never restart
  useEffect(() => {
    const unsub = subscribeAnalytics(setAnalytics);
    const unsubInv = subscribeInventory(setInventory);
    const unsubDraw = subscribeLuckyDraw(setLuckyDraw);
    const unsubBooths = subscribeBoothStatuses(setBoothStatuses);
    const unsubQueues = subscribeBoothQueues(setBoothQueues);
    const unsubAuction = subscribeLiveAuction(setLiveAuction);
    const unsubBounty = subscribeFlashBounty(setFlashBounty);
    setNowMs(Date.now());
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      unsub();
      unsubInv();
      unsubDraw();
      unsubBooths();
      unsubQueues();
      unsubAuction();
      unsubBounty();
      clearInterval(tick);
    };
  }, []);

  // Banner subscription — syncs tvSound & autoCycle from Firestore so Admin controls them remotely
  const tvSoundRef = useRef(tvSound);
  useEffect(() => { tvSoundRef.current = tvSound; }, [tvSound]);
  useEffect(() => {
    const unsubBanner = subscribeEventBanner((b: EventBanner | null) => {
      setEventBanner(b);
      // Sync playback controls driven by Admin
      if (b !== null) {
        setTvSound(b.tvSound ?? false);
        setAutoCycle(b.autoCycle ?? true);
      }
      const sig = b ? `${b.active}-${b.ticketMultiplier ?? 1}-${b.title}` : "";
      if (lastBannerSigRef.current !== null && sig !== lastBannerSigRef.current && tvSoundRef.current && b && (b.active || (b.ticketMultiplier ?? 1) > 1)) {
        playCoinSound();
      }
      lastBannerSigRef.current = sig;
    });
    return () => unsubBanner();
  }, []);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  }, []);

  const toggleTvMode = useCallback(() => {
    setTvMode((prev) => {
      const next = !prev;
      try {
        if (next && !document.fullscreenElement) {
          void document.documentElement.requestFullscreen().catch(() => {});
        } else if (!next && document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
      } catch {}
      return next;
    });
  }, []);

  // Keyboard navigation for Jumbotron & Live Board
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "?" || (e.key.toLowerCase() === "h" && !e.shiftKey)) {
        e.preventDefault();
        setShowKeybinds((v) => !v);
        return;
      }

      if (e.key === "Escape") {
        if (showKeybinds) {
          e.preventDefault();
          setShowKeybinds(false);
        } else if (tvMode) {
          setTvMode(false);
        }
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "t") {
        e.preventDefault();
        toggleTvMode();
        return;
      }
      if (key === "f") {
        e.preventDefault();
        void toggleFullscreen();
        return;
      }
      if (key === "m") {
        e.preventDefault();
        setMetric((prev) => (prev === "tickets" ? "coins" : "tickets"));
        return;
      }

      if (tvMode) {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          setCurrentSlide((prev) => {
            const idx = JUMBOTRON_SLIDES.indexOf(prev);
            return JUMBOTRON_SLIDES[(idx + 1) % JUMBOTRON_SLIDES.length];
          });
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          setCurrentSlide((prev) => {
            const idx = JUMBOTRON_SLIDES.indexOf(prev);
            return JUMBOTRON_SLIDES[(idx - 1 + JUMBOTRON_SLIDES.length) % JUMBOTRON_SLIDES.length];
          });
          return;
        }
        const num = Number(e.key);
        if (num >= 1 && num <= JUMBOTRON_SLIDES.length) {
          e.preventDefault();
          setCurrentSlide(JUMBOTRON_SLIDES[num - 1]);
        }
      } else {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          setTab((prev) => (prev === "leaderboard" ? "games" : "leaderboard"));
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tvMode, showKeybinds, toggleTvMode, toggleFullscreen]);

  const recentHighlights = useMemo(() => {
    const items: { id: string; player: string; label: string; delta: number; type: string; ts: string }[] = [];
    for (const c of cards) {
      if (!c.recentLogs) continue;
      for (const log of c.recentLogs) {
        if (log.type === "win" && log.delta > 0) {
          items.push({
            id: `${c.id}-${log.id}`,
            player: c.name || `#${c.id.slice(0, 6).toUpperCase()}`,
            label: log.label,
            delta: log.delta,
            type: log.type,
            ts: log.timestamp,
          });
        }
      }
    }
    return items.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 6);
  }, [cards]);

  const sortedPlayers = [...cards].sort((a, b) => {
    if (metric === "tickets") {
      return b.tickets - a.tickets || b.coins - a.coins;
    }
    return b.coins - a.coins || b.tickets - a.tickets;
  });

  const top1 = sortedPlayers[0];
  const top2 = sortedPlayers[1];
  const top3 = sortedPlayers[2];
  const restPlayers = sortedPlayers.slice(3);

  const totalTickets = cards.reduce((acc, c) => acc + (c.tickets || 0), 0);
  const totalCoins = cards.reduce((acc, c) => acc + (c.coins || 0), 0);
  const playerTitles = useMemo(() => computePlayerTitles(cards), [cards]);

  const recordToBeat = useMemo(() => {
    let best: { player: string; delta: number; label: string } | null = null;
    for (const c of cards) {
      for (const log of c.recentLogs ?? []) {
        if (log.type === "win" && log.delta > (best?.delta ?? 0)) {
          best = {
            player: c.name || `#${c.id.slice(0, 6).toUpperCase()}`,
            delta: log.delta,
            label: log.label,
          };
        }
      }
    }
    return best;
  }, [cards]);

  // Play arcade sound effects & trigger Jackpot Alert on new wins
  useEffect(() => {
    const topWin = recentHighlights[0];
    if (!topWin) return;
    if (lastWinIdRef.current !== null && topWin.id !== lastWinIdRef.current && tvMode) {
      if (topWin.delta >= 100) {
        setJackpotAlert({ player: topWin.player, delta: topWin.delta, label: topWin.label });
        if (jackpotTimerRef.current) clearTimeout(jackpotTimerRef.current);
        jackpotTimerRef.current = setTimeout(() => setJackpotAlert(null), 5000);
        if (tvSound) playGrandWinSound();
      } else if (tvSound) {
        playMinorWinSound();
      }
    }
    lastWinIdRef.current = topWin.id;
  }, [recentHighlights, tvMode, tvSound]);

  // Flash Event live countdown timer
  useEffect(() => {
    const endsAtIso = eventBanner?.flashEndsAtIso;
    if (!endsAtIso) {
      setFlashRemainingSec(0);
      return;
    }
    const targetMs = new Date(endsAtIso).getTime();
    if (isNaN(targetMs)) {
      setFlashRemainingSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      setFlashRemainingSec(rem);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [eventBanner?.flashEndsAtIso]);

  const rivalryCallout = useMemo(() => {
    const byTix = [...cards].sort((a, b) => b.tickets - a.tickets || b.coins - a.coins);
    const p1 = byTix[0];
    const p2 = byTix[1];
    if (!p1 || !p2 || p1.tickets <= 0) return null;
    const gap = p1.tickets - p2.tickets;
    if (gap === 0) {
      return `⚔️ TIED FOR #1! ${p1.name || "Player"} & ${p2.name || "Player"} both at ${p1.tickets.toLocaleString()} tix!`;
    }
    if (gap <= 100) {
      return `🔥 CLOSE RACE: ${p2.name || "Player"} is only ${gap.toLocaleString()} tix behind ${p1.name || "Player"}!`;
    }
    return null;
  }, [cards]);

  const hotStreakers = useMemo(() => {
    const list: { name: string; streak: number }[] = [];
    for (const c of cards) {
      const logs = c.recentLogs ?? [];
      let streak = 0;
      for (const log of logs) {
        if (log.type === "win") streak++;
        else if (log.type === "loss") break;
      }
      if (streak >= 3) {
        list.push({ name: c.name || `#${c.id.slice(0, 6).toUpperCase()}`, streak });
      }
    }
    return list.sort((a, b) => b.streak - a.streak).slice(0, 3);
  }, [cards]);

  const sectionLeaderboard = useMemo(() => {
    const map = new Map<
      string,
      { section: string; tickets: number; players: number; topName: string; topTickets: number }
    >();
    for (const c of cards) {
      const sec = c.section?.trim();
      if (!sec) continue;
      const cur = map.get(sec) ?? {
        section: sec,
        tickets: 0,
        players: 0,
        topName: "",
        topTickets: -1,
      };
      cur.tickets += c.tickets || 0;
      cur.players += 1;
      if ((c.tickets || 0) > cur.topTickets) {
        cur.topTickets = c.tickets || 0;
        cur.topName = c.name || `#${c.id.slice(0, 6).toUpperCase()}`;
      }
      map.set(sec, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.tickets - a.tickets);
  }, [cards]);

  useEffect(() => {
    if (!luckyDraw?.active) {
      setDrawSpinName(null);
      return;
    }
    const isNewDraw = lastDrawIsoRef.current !== null && luckyDraw.drawnAtIso !== lastDrawIsoRef.current;
    lastDrawIsoRef.current = luckyDraw.drawnAtIso;
    if (!isNewDraw || !tvMode) return;

    const pool = cards.filter((c) => c.name && c.name.trim().length > 0).map((c) => c.name!);
    if (pool.length === 0) {
      if (tvSound) playGrandWinSound();
      return;
    }
    let idx = 0;
    setDrawSpinName(pool[0]);
    const spinId = setInterval(() => {
      idx = (idx + 1) % pool.length;
      setDrawSpinName(pool[idx]);
      if (tvSound) playTickSound();
    }, 80);
    const stopId = setTimeout(() => {
      clearInterval(spinId);
      setDrawSpinName(null);
      if (tvSound) playGrandWinSound();
    }, 2800);
    return () => {
      clearInterval(spinId);
      clearTimeout(stopId);
    };
  }, [luckyDraw, tvMode, tvSound, cards]);

  return (
    <div
      className={tvMode ? "h-dvh overflow-hidden flex flex-col relative" : "min-h-dvh flex flex-col relative"}
      style={{
        backgroundImage:
          "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(245, 158, 11, 0.13), transparent 70%)",
      }}
    >
      {/* Hardware Header — hidden in TV/Jumbotron mode */}
      {!tvMode && (
      <header
        className="sticky top-0 z-30 border-b shrink-0 backdrop-blur-md"
        style={{
          background: "rgba(9, 10, 13, 0.88)",
          borderColor: "rgba(245, 158, 11, 0.28)",
        }}
      >
        <div className="max-w-5xl py-3 mx-auto px-4 sm:px-6 flex items-center justify-between gap-2">
          {!isFullscreen ? (
            <Link
              href="/"
              className="btn btn-secondary text-xs px-3.5 shrink-0"
              style={{ minHeight: "38px" }}
              id="leaderboard-back"
            >
              ← Hub
            </Link>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: "var(--coin)", boxShadow: "0 0 8px var(--coin)" }}
              />
              <span className="font-arcade text-xs sm:text-sm text-white truncate">
                Probability <span style={{ color: "var(--primary)" }}>Arcade</span>
              </span>
            </div>
          )}

          <div className="hidden sm:flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--coin)", boxShadow: "0 0 8px var(--coin)" }}
            />
            <span className="font-arcade text-sm sm:text-base text-white truncate tracking-wide">
              LIVE <span style={{ color: "var(--coin)" }}>LEADERBOARD</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            <div
              className="flex items-center gap-2 label-caps px-3 py-1.5 rounded-lg border"
              style={{
                background: "#090a0d",
                color: "var(--ok)",
                borderColor: "rgba(34, 197, 94, 0.35)",
              }}
            >
              <span
                className="inline-block w-2 h-2 rounded-full animate-pulse"
                style={{ background: "var(--ok)", boxShadow: "0 0 6px var(--ok)" }}
              />
              <span>Live</span>
            </div>

            <button
              type="button"
              onClick={toggleTvMode}
              className="btn btn-secondary text-xs px-3 active:scale-[0.96]"
              style={{ minHeight: "38px" }}
              title="TV / Projector Mode (auto-cycles & hides bars)"
            >
              📺 TV Mode
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="btn btn-secondary text-xs px-3 active:scale-[0.96]"
              style={{ minHeight: "38px" }}
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen / Kiosk Mode"}
            >
              {isFullscreen ? "✕ Exit" : "Fullscreen"}
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Dedicated Jumbotron Broadcast View (TV Mode) */}
      {tvMode ? (
        <main className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto px-4 sm:px-6 py-2 flex flex-col gap-2 overflow-hidden animate-panel-in">

          {/* ── AWARDS MODE — overrides all other Jumbotron content ── */}
          {eventBanner?.awardsMode ? (
            <div className="flex flex-col justify-between gap-3 flex-1 min-h-0 overflow-hidden animate-panel-in">
              <div className="text-center shrink-0">
                <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>🏆 Closing Ceremony</span>
                <h2 className="font-arcade text-2xl sm:text-4xl text-white mt-0.5 tracking-tight">
                  Awards <span style={{ color: "var(--coin)" }}>Presentation</span>
                </h2>
              </div>

              {/* Top 3 Podium — compact */}
              <div className="grid grid-cols-3 gap-3 items-end shrink-0">
                {[
                  { player: top2, rank: "#2", color: "var(--primary)", border: "rgba(0,240,255,0.5)", bg: "rgba(0,240,255,0.1)", py: "py-4" },
                  { player: top1, rank: "#1", color: "var(--coin)", border: "rgba(255,184,0,0.65)", bg: "rgba(255,184,0,0.14)", py: "py-6" },
                  { player: top3, rank: "#3", color: "var(--secondary)", border: "rgba(255,0,127,0.5)", bg: "rgba(255,0,127,0.1)", py: "py-3" },
                ].map(({ player, rank, color, border, bg, py }) => (
                  <div
                    key={rank}
                    className={`rounded-2xl px-4 ${py} flex flex-col items-center text-center gap-1.5 min-w-0 overflow-hidden`}
                    style={{ background: bg, border: `2px solid ${border}` }}
                  >
                    <span className="font-arcade text-2xl sm:text-3xl" style={{ color }}>{rank}</span>
                    <span className="font-arcade text-base sm:text-xl text-white truncate max-w-full">
                      {player ? player.name || "Player" : "—"}
                    </span>
                    <span className="font-mono font-bold text-2xl sm:text-3xl lg:text-4xl leading-none truncate max-w-full" style={{ color }}>
                      {player ? (metric === "tickets" ? player.tickets : player.coins).toLocaleString() : "0"}
                    </span>
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      {metric === "tickets" ? "Tickets" : "Coins"}
                    </span>
                  </div>
                ))}
              </div>

              {/* Hall of Titles — All superlatives */}
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <p className="label-caps mb-2 shrink-0" style={{ color: "var(--primary)", fontSize: "10px" }}>👑 Hall of Titles</p>
                <AutoScrollBox className="flex-1 min-h-0">
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {playerTitles.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl p-2.5 flex flex-col gap-1 min-w-0"
                        style={{
                          background: t.winner ? "rgba(18,19,28,0.92)" : "rgba(10,11,16,0.7)",
                          border: `1px solid ${t.winner ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.05)"}`,
                        }}
                      >
                        <p className="font-arcade text-xs truncate" style={{ color: t.color }}>
                          {t.icon} {t.title}
                        </p>
                        <p className="text-[10px] truncate" style={{ color: "var(--dim)" }}>{t.subtitle}</p>
                        <div className="pt-1 border-t flex items-baseline justify-between gap-2 min-w-0" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                          <span className="font-semibold text-xs text-white truncate min-w-0">{t.winner ?? "—"}</span>
                          <span className="font-mono text-[11px] font-bold shrink-0" style={{ color: t.winner ? t.color : "var(--dim)" }}>{t.stat}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </AutoScrollBox>
              </div>
            </div>
          ) : (<>
          {/* Broadcast Top Hardware Bar */}
          <div
            className="rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 shrink-0 shadow-xl"
            style={{
              background: "linear-gradient(180deg, #161922 0%, #0e1016 100%)",
              border: "1px solid rgba(245, 158, 11, 0.32)",
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0"
                style={{ background: "var(--ok)", boxShadow: "0 0 8px var(--ok)" }}
              />
              <span
                className="label-caps px-2.5 py-0.5 rounded-md border shrink-0"
                style={{
                  fontSize: "9px",
                  background: "#090a0d",
                  color: "var(--coin)",
                  borderColor: "rgba(245, 158, 11, 0.35)",
                }}
              >
                Jumbotron
              </span>
              <h1 className="font-arcade text-lg sm:text-2xl lg:text-3xl text-white tracking-tight truncate">
                Probability Arcade <span style={{ color: "var(--primary)" }}>Live Standings</span>
              </h1>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <EventCountdown compact />
              {clock && (
                <span
                  className="font-mono text-base sm:text-xl font-bold text-white px-3 py-1 rounded-lg border"
                  style={{ background: "#090a0d", borderColor: "rgba(255, 255, 255, 0.1)" }}
                >
                  {clock}
                </span>
              )}
            </div>
          </div>

          {/* ── Jackpot Alert Overlay ── */}
          {jackpotAlert && (
            <div className="fixed inset-x-0 top-20 z-50 flex justify-center px-4 animate-panel-in pointer-events-none">
              <div
                className="rounded-2xl px-8 py-5 max-w-[90vw] flex flex-col items-center gap-2 text-center shadow-2xl overflow-hidden"
                style={{
                  background: "linear-gradient(135deg, rgba(255,184,0,0.3), rgba(57,255,20,0.2))",
                  border: "2px solid var(--coin)",
                }}
              >
                <span className="label-caps" style={{ color: "var(--coin)" }}>🎉 JACKPOT!</span>
                <p className="font-arcade text-3xl text-white truncate max-w-full">{jackpotAlert.player}</p>
                <p className="font-mono text-lg" style={{ color: "var(--ok)" }}>+{jackpotAlert.delta.toLocaleString()} TICKETS</p>
                <p className="text-xs truncate max-w-full" style={{ color: "var(--muted)" }}>{jackpotAlert.label}</p>
              </div>
            </div>
          )}

          {/* ── Grand Event Spotlight (full-width hero; auto-cycles every 6s if 2+ active) ── */}
          {(() => {
            if (activeSpots.length === 0) return null;
            const current = activeSpots[spotlightIdx % activeSpots.length];

            const dots = activeSpots.length > 1 && (
              <div className="flex items-center gap-1.5 ml-3 pl-3 border-l" style={{ borderColor: "rgba(255,255,255,0.14)" }}>
                {activeSpots.map((k, idx) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSpotlightIdx(idx)}
                    className="relative w-2 h-2 rounded-full transition-[transform,background-color,box-shadow] cursor-pointer after:absolute after:inset-[-6px]"
                    style={{
                      background: k === current ? "#ffffff" : "rgba(255,255,255,0.28)",
                      transform: k === current ? "scale(1.3)" : "scale(1)",
                    }}
                    title={k}
                  />
                ))}
              </div>
            );

            if (current === "luckyDraw" && luckyDraw) {
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(255, 184, 0, 0.22), rgba(255, 0, 127, 0.18))",
                    borderColor: "var(--coin)",
                    boxShadow: "0 0 36px -6px rgba(255, 184, 0, 0.55)",
                  }}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span className="text-4xl shrink-0" aria-hidden>{drawSpinName ? "🎰" : "🎲"}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                          {drawSpinName ? "Drawing Lucky Winner…" : "🎉 Lucky Draw Winner!"}
                        </span>
                        {luckyDraw.filterLabel && !drawSpinName && (
                          <span
                            className="label-caps px-2 py-0.5 rounded"
                            style={{ fontSize: "9px", background: "rgba(0,240,255,0.16)", color: "var(--primary)", border: "1px solid rgba(0,240,255,0.4)" }}
                          >
                            {luckyDraw.filterLabel}
                          </span>
                        )}
                      </div>
                      <p className="font-arcade text-2xl sm:text-3xl text-white truncate">
                        {drawSpinName ?? luckyDraw.winnerName}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0 max-w-[45%] min-w-0">
                    <div className="text-right min-w-0">
                      <span className="label-caps block" style={{ color: "var(--secondary)", fontSize: "9px" }}>Reward</span>
                      <p className="font-arcade text-lg sm:text-xl text-white truncate">{luckyDraw.prizeNote}</p>
                    </div>
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "auction" && liveAuction) {
              const secsLeft = Math.max(0, Math.floor((new Date(liveAuction.endsAtIso).getTime() - nowMs) / 1000));
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(255, 184, 0, 0.2), rgba(168, 85, 247, 0.16))",
                    borderColor: "var(--coin)",
                    boxShadow: "0 0 32px -6px rgba(255, 184, 0, 0.5)",
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-4xl shrink-0">{liveAuction.itemIcon}</span>
                    <div className="min-w-0">
                      <span className="label-caps block" style={{ color: "var(--coin)", fontSize: "10px" }}>
                        🔨 LIVE TICKET AUCTION · {liveAuction.bidCount} BIDS
                      </span>
                      <p className="font-arcade text-xl sm:text-2xl text-white truncate">{liveAuction.itemName}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 max-w-[55%] min-w-0">
                    <div className="text-right min-w-0">
                      <span className="label-caps block truncate" style={{ fontSize: "9px", color: "var(--muted)" }}>
                        {liveAuction.highestBidderId
                          ? `Lead: ${liveAuction.highestBidderName}${liveAuction.highestBidderSection ? ` (${liveAuction.highestBidderSection})` : ""}`
                          : "Starting Bid"}
                      </span>
                      <span className="font-mono font-bold text-2xl sm:text-3xl leading-none block truncate" style={{ color: "var(--coin)" }}>
                        {liveAuction.currentBid.toLocaleString()} tix
                      </span>
                    </div>
                    <span
                      className="font-mono font-bold text-xl px-3 py-1.5 rounded-lg"
                      style={{
                        background: "#0a0b10",
                        color: secsLeft <= 15 ? "var(--err)" : "var(--primary)",
                        border: "1px solid rgba(255,255,255,0.16)",
                      }}
                    >
                      {secsLeft}s
                    </span>
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "flashEvent" && eventBanner?.flashLabel) {
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(255, 0, 127, 0.16), rgba(255, 184, 0, 0.1))",
                    borderColor: "var(--secondary)",
                    boxShadow: "0 0 30px -8px rgba(255, 0, 127, 0.55)",
                  }}
                >
                  <div className="min-w-0">
                    <span className="label-caps block" style={{ color: "var(--secondary)", fontSize: "10px" }}>
                      ⚡ Flash Event Active
                    </span>
                    <p className="font-arcade text-xl sm:text-2xl text-white truncate">{eventBanner.flashLabel}</p>
                  </div>
                  <div className="flex items-center shrink-0">
                    <div
                      className="font-mono font-bold text-3xl sm:text-4xl leading-none"
                      style={{ color: flashRemainingSec <= 60 ? "var(--err)" : "var(--secondary)" }}
                    >
                      {Math.floor(flashRemainingSec / 60)}:{String(flashRemainingSec % 60).padStart(2, "0")}
                    </div>
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "flashBounty" && flashBounty) {
              const secsLeft = Math.max(0, Math.floor((new Date(flashBounty.endsAtIso).getTime() - nowMs) / 1000));
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(0, 240, 255, 0.16), rgba(57, 255, 20, 0.08))",
                    borderColor: "var(--primary)",
                    boxShadow: "0 0 28px -8px rgba(0, 240, 255, 0.5)",
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-3xl shrink-0">⚡</span>
                    <div className="min-w-0">
                      <span className="label-caps block" style={{ color: "var(--primary)", fontSize: "10px" }}>
                        FLASH BOUNTY · {flashBounty.remainingClaims} CLAIM{flashBounty.remainingClaims === 1 ? "" : "S"} LEFT
                      </span>
                      <p className="font-arcade text-lg sm:text-xl text-white truncate">
                        Win at <span style={{ color: "var(--primary)" }}>{flashBounty.gameName}</span> for{" "}
                        <span style={{ color: "var(--coin)" }}>
                          +{flashBounty.bonusTickets} tix &amp; +{flashBounty.bonusCoins} coins
                        </span>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0">
                    <span className="font-mono font-bold text-xl" style={{ color: "var(--primary)" }}>
                      {secsLeft}s
                    </span>
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "banner" && eventBanner) {
              const accentColor =
                eventBanner.accent === "coin"
                  ? "var(--coin)"
                  : eventBanner.accent === "secondary"
                  ? "var(--secondary)"
                  : eventBanner.accent === "ok"
                  ? "var(--ok)"
                  : "var(--primary)";
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(56, 189, 248, 0.14), rgba(16, 17, 22, 0.9))",
                    borderColor: accentColor,
                    boxShadow: `0 0 28px -8px ${accentColor}`,
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="w-3 h-3 rounded-full animate-pulse shrink-0" style={{ background: accentColor, boxShadow: `0 0 10px ${accentColor}` }} />
                    <div className="min-w-0">
                      <span className="label-caps block" style={{ color: accentColor, fontSize: "10px" }}>
                        📣 Live Announcement
                      </span>
                      <p className="font-arcade text-xl sm:text-2xl text-white truncate">{eventBanner.title}</p>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0 max-w-[45%] min-w-0">
                    {eventBanner.subtitle && (
                      <span className="font-mono text-sm font-bold truncate" style={{ color: accentColor }}>
                        {eventBanner.subtitle}
                      </span>
                    )}
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "multiplier" && eventBanner) {
              const mult = eventBanner.ticketMultiplier ?? 1;
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(251, 113, 133, 0.22), rgba(245, 158, 11, 0.12))",
                    borderColor: "var(--secondary)",
                    boxShadow: "0 0 32px -6px rgba(251, 113, 133, 0.55)",
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-3xl shrink-0">⚡</span>
                    <div className="min-w-0">
                      <span className="label-caps block" style={{ color: "var(--secondary)", fontSize: "10px" }}>
                        ⚡ Global Ticket Multiplier Active
                      </span>
                      <p className="font-arcade text-xl sm:text-2xl text-white truncate">
                        HAPPY HOUR: {mult}× TICKETS ON ALL BOOTHS!
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0">
                    <span
                      className="font-mono font-bold text-2xl sm:text-3xl px-3.5 py-1 rounded-lg"
                      style={{ background: "#090a0d", color: "var(--secondary)", border: "1px solid rgba(251, 113, 133, 0.45)" }}
                    >
                      {mult}× TIX
                    </span>
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "playDiscount" && eventBanner) {
              const pct = eventBanner.playDiscountPercent ?? 0;
              const isFree = pct >= 100;
              const color = isFree ? "var(--ok)" : "var(--coin)";
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: isFree
                      ? "linear-gradient(135deg, rgba(34, 197, 94, 0.22), rgba(16, 17, 22, 0.9))"
                      : "linear-gradient(135deg, rgba(245, 158, 11, 0.22), rgba(16, 17, 22, 0.9))",
                    borderColor: color,
                    boxShadow: `0 0 32px -6px ${color}`,
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-3xl shrink-0">{isFree ? "🎮" : "🪙"}</span>
                    <div className="min-w-0">
                      <span className="label-caps block" style={{ color, fontSize: "10px" }}>
                        {isFree ? "🎮 Global Free Play Event" : "🪙 Global Booth Play Discount"}
                      </span>
                      <p className="font-arcade text-xl sm:text-2xl text-white truncate">
                        {isFree ? "FREE PLAY ON ALL GAME BOOTHS!" : `${pct}% OFF ENTRY COST AT ALL BOOTHS!`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0">
                    <span
                      className="font-mono font-bold text-xl sm:text-2xl px-3.5 py-1 rounded-lg"
                      style={{ background: "#090a0d", color, border: `1px solid ${color}` }}
                    >
                      {isFree ? "0 COINS" : `-${pct}%`}
                    </span>
                    {dots}
                  </div>
                </div>
              );
            }

            if (current === "prizeDiscount" && eventBanner) {
              const pct = eventBanner.prizeDiscountPercent ?? 0;
              return (
                <div
                  className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                  style={{
                    background: "linear-gradient(135deg, rgba(34, 197, 94, 0.18), rgba(251, 113, 133, 0.16))",
                    borderColor: "var(--ok)",
                    boxShadow: "0 0 32px -6px rgba(34, 197, 94, 0.5)",
                  }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-3xl shrink-0">🎁</span>
                    <div className="min-w-0">
                      <span className="label-caps block" style={{ color: "var(--ok)", fontSize: "10px" }}>
                        🎁 Global Prize Counter Sale
                      </span>
                      <p className="font-arcade text-xl sm:text-2xl text-white truncate">
                        {pct}% OFF ALL PRIZES AT THE PRIZE COUNTER!
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center shrink-0">
                    <span
                      className="font-mono font-bold text-xl sm:text-2xl px-3.5 py-1 rounded-lg"
                      style={{ background: "#090a0d", color: "var(--ok)", border: "1px solid var(--ok)" }}
                    >
                      -{pct}% TIX
                    </span>
                    {dots}
                  </div>
                </div>
              );
            }

            return (
              <div
                className="rounded-xl px-5 py-3 flex items-center justify-between gap-4 border-2 shrink-0 animate-panel-in"
                style={{
                  background: "linear-gradient(135deg, rgba(56, 189, 248, 0.14), rgba(0, 240, 255, 0.06))",
                  borderColor: "var(--primary)",
                  boxShadow: "0 0 28px -8px rgba(0, 240, 255, 0.45)",
                }}
              >
                <div className="min-w-0">
                  <span className="label-caps block" style={{ color: "var(--primary)", fontSize: "10px" }}>
                    🧠 Challenge of the Hour
                  </span>
                  {eventBanner?.triviaQuestion && (
                    <p className="font-arcade text-lg sm:text-xl text-white truncate">{eventBanner.triviaQuestion}</p>
                  )}
                  {eventBanner?.triviaHint && (
                    <p className="font-mono text-xs truncate" style={{ color: "var(--coin)" }}>{eventBanner.triviaHint}</p>
                  )}
                </div>
                <div className="flex items-center shrink-0 max-w-[45%] min-w-0">
                  {eventBanner?.triviaWinnerName && (
                    <div
                      className="rounded-lg px-3 py-1.5 border flex items-center gap-2 min-w-0 max-w-full"
                      style={{ background: "rgba(57,255,20,0.14)", borderColor: "var(--ok)" }}
                    >
                      <span className="font-arcade text-sm text-white truncate min-w-0">🎉 {eventBanner.triviaWinnerName}</span>
                      {eventBanner.triviaWinnerReward && (
                        <span className="font-mono text-xs font-bold shrink-0" style={{ color: "var(--coin)" }}>
                          {eventBanner.triviaWinnerReward}
                        </span>
                      )}
                    </div>
                  )}
                  {dots}
                </div>
              </div>
            );
          })()}

          {/* ── Compact Meta Strip: Community Goal + Record To Beat + Rivalry ── */}
          <div className="flex flex-col gap-2 shrink-0">
            {(() => {
              const goalTarget = eventBanner?.communityGoalTarget ?? 500;
              if (goalTarget <= 0) return null;
              const totalPlays = analytics.totalPlays ?? 0;
              const pct = Math.min(100, Math.round((totalPlays / goalTarget) * 100));
              const reached = totalPlays >= goalTarget;
              const rewardLabel = eventBanner?.communityGoalReward || "Arcade Milestone!";
              return (
                <div
                  className="rounded-lg px-3 py-1.5 flex flex-col justify-center gap-1 min-w-0"
                  style={{
                    background: reached ? "rgba(57, 255, 20, 0.1)" : "rgba(18, 19, 28, 0.9)",
                    border: `1px solid ${reached ? "rgba(57, 255, 20, 0.5)" : "rgba(0, 240, 255, 0.3)"}`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-white truncate">
                      <span className="label-caps mr-1.5" style={{ color: reached ? "var(--ok)" : "var(--primary)", fontSize: "9px" }}>
                        {reached ? "🎉 Goal Reached!" : "🔥 Community Goal"}
                      </span>
                      {rewardLabel}
                    </span>
                    <span className="font-mono font-bold shrink-0" style={{ color: reached ? "var(--ok)" : "var(--primary)" }}>
                      {totalPlays.toLocaleString()}/{goalTarget.toLocaleString()} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg)" }}>
                    <div
                      className="h-full rounded-full transition-[width] duration-700"
                      style={{
                        width: `${pct}%`,
                        background: reached ? "var(--ok)" : "var(--primary)",
                      }}
                    />
                  </div>
                </div>
              );
            })()}

            {(recordToBeat || rivalryCallout) && (
              <div
                className="rounded-lg px-3 py-1.5 flex items-center justify-between gap-2 text-xs min-w-0"
                style={{
                  background: "rgba(18, 19, 28, 0.9)",
                  border: "1px solid rgba(255, 184, 0, 0.35)",
                }}
              >
                {recordToBeat ? (
                  <>
                    <span className="font-arcade text-xs text-white truncate">
                      👾 Record: <span style={{ color: "var(--coin)" }}>{recordToBeat.delta.toLocaleString()} tix</span>
                    </span>
                    <span className="font-mono text-[11px] truncate" style={{ color: "var(--muted)" }}>
                      {recordToBeat.player} · {recordToBeat.label}
                    </span>
                  </>
                ) : (
                  <span className="font-mono text-xs font-bold text-white truncate">{rivalryCallout}</span>
                )}
              </div>
            )}
          </div>

          {/* 2-Column Broadcast Grid */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 lg:gap-4 flex-1 min-h-0 overflow-hidden">
            {/* Left (7 cols): Cycling Jumbotron Slides */}
            <section className="md:col-span-7 flex flex-col gap-2 min-h-0 overflow-hidden">
              {/* Slide indicator dots */}
              <div className="flex items-center justify-between">
                <span className="label-caps text-xs" style={{ color: currentSlide === "leaderboard" ? (metric === "tickets" ? "var(--secondary)" : "var(--coin)") : currentSlide === "booths" ? "var(--primary)" : currentSlide === "titles" ? "var(--coin)" : currentSlide === "facts" ? "var(--primary)" : "var(--secondary)" }}>
                  {currentSlide === "leaderboard"
                    ? (metric === "tickets" ? "🏆 Top Ticket High Rollers" : "🪙 Top Coin Holders")
                    : currentSlide === "booths"
                    ? "🎮 Most Played Booths"
                    : currentSlide === "prizes"
                    ? "🎁 Prize Counter — Live Stock"
                    : currentSlide === "titles"
                    ? "👑 Hall of Titles — Player Superlatives"
                    : "🎓 Probability Fun Facts"}
                </span>
                <div className="flex items-center gap-2">
                  {JUMBOTRON_SLIDES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setCurrentSlide(s)}
                      className="relative w-2 h-2 rounded-full transition-[transform,background-color,box-shadow] cursor-pointer after:absolute after:inset-[-6px]"
                      style={{
                        background: currentSlide === s ? "var(--primary)" : "rgba(255,255,255,0.18)",
                        boxShadow: currentSlide === s ? "0 0 8px rgba(0,240,255,0.7)" : "none",
                        transform: currentSlide === s ? "scale(1.4)" : "scale(1)",
                      }}
                      title={s}
                    />
                  ))}
                  {/* Metric toggles only on leaderboard slide */}
                  {currentSlide === "leaderboard" && (
                    <div className="flex gap-1 ml-2">
                      <button
                        type="button"
                        onClick={() => setMetric("tickets")}
                        className="label-caps px-2.5 py-1 rounded cursor-pointer"
                        style={{
                          fontSize: "9px",
                          background: metric === "tickets" ? "rgba(255,0,127,0.18)" : "rgba(255,255,255,0.04)",
                          color: metric === "tickets" ? "var(--secondary)" : "var(--muted)",
                          border: `1px solid ${metric === "tickets" ? "rgba(255,0,127,0.5)" : "rgba(255,255,255,0.08)"}`,
                        }}
                      >
                        Tickets
                      </button>
                      <button
                        type="button"
                        onClick={() => setMetric("coins")}
                        className="label-caps px-2.5 py-1 rounded cursor-pointer"
                        style={{
                          fontSize: "9px",
                          background: metric === "coins" ? "rgba(255,184,0,0.18)" : "rgba(255,255,255,0.04)",
                          color: metric === "coins" ? "var(--coin)" : "var(--muted)",
                          border: `1px solid ${metric === "coins" ? "rgba(255,184,0,0.5)" : "rgba(255,255,255,0.08)"}`,
                        }}
                      >
                        Coins
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* ── Slide 1: Leaderboard ── */}
              {currentSlide === "leaderboard" && (
                <div className="flex flex-col gap-2 min-h-0 overflow-hidden flex-1">
                  {/* Podium */}
                  <div className="grid grid-cols-3 gap-2.5 items-end shrink-0">
                    {[
                      { player: top2, rank: "#2", color: "var(--primary)", border: "rgba(0,240,255,0.45)", bg: "rgba(0,240,255,0.08)", size: "py-2" },
                      { player: top1, rank: "#1", color: "var(--coin)", border: "rgba(255,184,0,0.6)", bg: "rgba(255,184,0,0.12)", size: "py-3.5" },
                      { player: top3, rank: "#3", color: "var(--secondary)", border: "rgba(255,0,127,0.45)", bg: "rgba(255,0,127,0.08)", size: "py-1.5" },
                    ].map(({ player, rank, color, border, bg, size }) => (
                      <div
                        key={rank}
                        className={`rounded-xl px-3 ${size} flex flex-col items-center text-center gap-0.5 min-w-0 overflow-hidden`}
                        style={{ background: bg, border: `1px solid ${border}` }}
                      >
                        <span className="font-arcade text-sm sm:text-base" style={{ color }}>
                          {rank}
                        </span>
                        <span className="font-arcade text-sm sm:text-base text-white truncate max-w-full">
                          {player ? player.name || "Player" : "—"}
                        </span>
                        <span className="font-mono font-bold text-xl sm:text-2xl leading-tight truncate max-w-full" style={{ color }}>
                          {player ? (metric === "tickets" ? player.tickets : player.coins).toLocaleString() : "0"}
                        </span>
                        <span className="label-caps" style={{ fontSize: "8px", color: "var(--muted)" }}>
                          {metric === "tickets" ? "Tickets" : "Coins"}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Ranks #4+ (Auto-Scrolling) */}
                  {restPlayers.length > 0 && (
                    <div className="card overflow-hidden flex-1 min-h-0 flex flex-col">
                      <AutoScrollBox className="flex-1 min-h-0">
                        <ul>
                          {restPlayers.map((p, i) => (
                            <li
                              key={p.id}
                              className="px-4 py-1.5 flex items-center justify-between gap-3"
                              style={{
                                background: i % 2 === 0 ? "#12131c" : "#161824",
                                borderBottom: "1px solid rgba(255,255,255,0.04)",
                              }}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="font-mono font-bold text-sm min-w-[2.75rem] shrink-0" style={{ color: "var(--dim)" }}>
                                  #{i + 4}
                                </span>
                                <span className="font-semibold text-sm sm:text-base text-white truncate">
                                  {p.name || "Player"}
                                </span>
                              </div>
                              <span
                                className="font-mono font-bold text-base sm:text-lg shrink-0"
                                style={{ color: metric === "tickets" ? "var(--secondary)" : "var(--coin)" }}
                              >
                                {(metric === "tickets" ? p.tickets : p.coins).toLocaleString()}{" "}
                                <span className="text-[11px] font-normal" style={{ color: "var(--muted)" }}>
                                  {metric === "tickets" ? "tix" : "coins"}
                                </span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </AutoScrollBox>
                    </div>
                  )}
                </div>
              )}

              {/* ── Slide 2: Booths (All Booths, Auto-Scrolling) ── */}
              {currentSlide === "booths" && (() => {
                const gameList = gamesData as { id: string; name: string }[];
                const rows = gameList
                  .map((g) => ({ ...g, ...getGameAnalytics(analytics, g) }))
                  .sort((a, b) => b.plays - a.plays);
                const maxP = Math.max(...rows.map((r) => r.plays), 1);

                return (
                  <div className="card overflow-hidden flex-1 min-h-0 flex flex-col">
                    <AutoScrollBox className="flex-1 min-h-0">
                      <ul className="divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
                      {rows.map((g, idx) => (
                        <li key={g.id} className="px-4 py-2 flex flex-col gap-1"
                          style={{ background: idx % 2 === 0 ? "#12131c" : "#161824" }}>
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="font-mono text-sm w-6 shrink-0" style={{ color: "var(--dim)" }}>#{idx + 1}</span>
                              <span className="font-semibold text-base sm:text-lg text-white truncate">{g.name}</span>
                              {(() => {
                                const st = BOOTH_STATUS_META[boothStatuses[g.id] ?? "open"];
                                return (
                                  <span
                                    className="label-caps px-2 py-0.5 rounded shrink-0"
                                    style={{ fontSize: "9px", background: st.bg, color: st.color, border: `1px solid ${st.border}` }}
                                  >
                                    {st.label}
                                  </span>
                                );
                              })()}
                            </div>
                            <div className="flex gap-2.5 sm:gap-4 shrink-0 font-mono text-xs sm:text-sm">
                              <span style={{ color: "var(--primary)" }}>{g.plays.toLocaleString()}<span className="text-[10px] ml-0.5" style={{ color: "var(--dim)" }}>p</span></span>
                              <span style={{ color: "var(--coin)" }}>{g.coinsSpent.toLocaleString()}<span className="text-[10px] ml-0.5" style={{ color: "var(--dim)" }}>c</span></span>
                              <span style={{ color: "var(--secondary)" }}>{g.ticketsAwarded.toLocaleString()}<span className="text-[10px] ml-0.5" style={{ color: "var(--dim)" }}>tix</span></span>
                            </div>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden" style={{ background: "#0a0b10" }}>
                            <div
                              className="h-full rounded-full transition-[width] duration-700"
                              style={{
                                width: `${(g.plays / maxP) * 100}%`,
                                background: "var(--primary)",
                                boxShadow: "0 0 10px rgba(0,240,255,0.5)",
                              }}
                            />
                          </div>
                        </li>
                      ))}
                      </ul>
                    </AutoScrollBox>
                  </div>
                );
              })()}

              {/* ── Slide 3: Prizes (All Prizes, 2-Col Grid + Auto-Scrolling) ── */}
              {currentSlide === "prizes" && (() => {
                const prizeRows = (rewardsData as { id: string; name: string; icon: string; cost: number; stock?: number }[])
                  .map((p) => ({ ...p, remaining: inventory[p.id] ?? p.stock ?? 0 }))
                  .sort((a, b) => a.remaining - b.remaining);

                return (
                  <div className="card overflow-hidden flex-1 min-h-0 flex flex-col p-2.5">
                    {/* Low-stock alert strip */}
                    {prizeRows.some((p) => p.remaining <= 3) && (
                      <div
                        className="mb-2 px-3 py-1.5 rounded-lg flex flex-wrap items-center gap-2"
                        style={{
                          background: "rgba(245, 158, 11, 0.09)",
                          border: "1px solid rgba(245, 158, 11, 0.4)",
                        }}
                      >
                        <span className="label-caps shrink-0" style={{ color: "var(--coin)", fontSize: "9px" }}>
                          ⚠️ Running Low
                        </span>
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                          {prizeRows
                            .filter((p) => p.remaining <= 3)
                            .map((p) => (
                              <span
                                key={p.id}
                                className="px-1.5 py-0.5 rounded"
                                style={{
                                  background: "#090a0d",
                                  color: p.remaining === 0 ? "var(--err)" : "var(--coin)",
                                  border: `1px solid ${p.remaining === 0 ? "var(--err)" : "rgba(245,158,11,0.5)"}`,
                                }}
                              >
                                {p.icon} {p.name}: {p.remaining === 0 ? "SOLD OUT" : `${p.remaining} left`}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}
                    <AutoScrollBox className="flex-1 min-h-0">
                      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {prizeRows.map((p, idx) => {
                          const isSoldOut = p.remaining === 0;
                          const isLow = !isSoldOut && p.remaining <= 3;
                          const statusColor = isSoldOut ? "var(--err)" : isLow ? "var(--coin)" : "var(--ok)";
                          return (
                            <li
                              key={p.id}
                              className="px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-3 border min-w-0"
                              style={{
                                background: idx % 2 === 0 ? "#12131c" : "#161824",
                                borderColor: "rgba(255,255,255,0.06)",
                              }}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span className="text-2xl shrink-0" aria-hidden>{p.icon}</span>
                                <div className="flex flex-col min-w-0">
                                  <span className="font-semibold text-sm sm:text-base text-white truncate">{p.name}</span>
                                  <span className="font-mono text-[11px]" style={{ color: "var(--muted)" }}>
                                    🎟 {p.cost.toLocaleString()} tix
                                  </span>
                                </div>
                              </div>
                              <span
                                className="font-mono font-bold text-sm sm:text-base shrink-0"
                                style={{ color: statusColor }}
                              >
                                {isSoldOut ? "SOLD OUT" : isLow ? `🔥 ${p.remaining} left` : `${p.remaining} left`}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </AutoScrollBox>
                  </div>
                );
              })()}

              {/* ── Slide 4: Player Titles & Superlatives ── */}
              {currentSlide === "titles" && (
                <AutoScrollBox className="flex-1 min-h-0">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {playerTitles.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl p-2.5 flex flex-col justify-between gap-1 min-w-0"
                        style={{
                          background: t.winner ? "rgba(18, 19, 28, 0.92)" : "rgba(10, 11, 16, 0.7)",
                          border: `1px solid ${t.winner ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.05)"}`,
                        }}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="min-w-0">
                            <p className="font-arcade text-xs sm:text-sm truncate" style={{ color: t.color }}>
                              {t.icon} {t.title}
                            </p>
                            <p className="text-[11px] truncate" style={{ color: "var(--dim)" }}>
                              {t.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-baseline justify-between gap-2 pt-1 border-t min-w-0" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                          <span className="font-semibold text-sm sm:text-base text-white truncate min-w-0">
                            {t.winner ?? "—"}
                          </span>
                          <span className="font-mono text-xs font-bold shrink-0" style={{ color: t.winner ? t.color : "var(--dim)" }}>
                            {t.stat}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </AutoScrollBox>
              )}
              {/* ── Slide 5: Probability Fun Facts ── */}
              {currentSlide === "facts" && (
                <AutoScrollBox className="flex-1 min-h-0">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {PROBABILITY_FACTS.map((f) => (
                      <div
                        key={f.title}
                        className="rounded-xl p-2.5 flex flex-col gap-1 min-w-0"
                        style={{ background: "rgba(18,19,28,0.92)", border: "1px solid rgba(255,255,255,0.1)" }}
                      >
                        <div className="min-w-0">
                          <p className="font-arcade text-sm truncate" style={{ color: f.color }}>{f.title}</p>
                          <p className="font-mono font-bold text-lg truncate" style={{ color: f.color }}>{f.stat}</p>
                        </div>
                        <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>{f.fact}</p>
                      </div>
                    ))}
                  </div>
                </AutoScrollBox>
              )}
            </section>

            {/* Right (5 cols): Telemetry + Section Cup + Booths + Wins */}
            <aside className="md:col-span-5 flex flex-col gap-2 min-h-0 overflow-hidden">
              {/* Telemetry Strip (4-in-1 single row) */}
              <div className="grid grid-cols-4 gap-1.5 shrink-0">
                {[
                  { label: "Players", value: sortedPlayers.length.toLocaleString(), color: "var(--text)" },
                  { label: "Plays", value: (analytics.totalPlays ?? 0).toLocaleString(), color: "var(--primary)" },
                  { label: "Tickets", value: totalTickets.toLocaleString(), color: "var(--secondary)" },
                  { label: "Coins", value: totalCoins.toLocaleString(), color: "var(--coin)" },
                ].map((s) => (
                  <div
                    key={s.label}
                    className="p-2 rounded-lg flex flex-col gap-0.5 min-w-0 overflow-hidden"
                    style={{ background: "#0a0b10", border: "1px solid rgba(255,255,255,0.08)" }}
                  >
                    <span className="label-caps truncate" style={{ fontSize: "8px", color: "var(--muted)" }}>
                      {s.label}
                    </span>
                    <span className="font-mono font-bold text-sm lg:text-base xl:text-lg leading-none truncate" style={{ color: s.color }}>
                      {s.value}
                    </span>
                  </div>
                ))}
              </div>

              {/* Section Cup Leaderboard */}
              {sectionLeaderboard.length > 0 && (
                <div className="card overflow-hidden shrink-0 flex flex-col">
                  <div className="px-3 py-1.5 border-b flex items-center justify-between shrink-0" style={{ borderColor: "rgba(255,255,255,0.08)", background: "#0a0b10" }}>
                    <span className="label-caps" style={{ color: "var(--coin)", fontSize: "9px" }}>
                      🏫 Section Cup
                    </span>
                    <span className="text-[9px] font-mono" style={{ color: "var(--dim)" }}>
                      Total Tickets
                    </span>
                  </div>
                  <AutoScrollBox className="max-h-[96px]">
                    <ul className="divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
                      {sectionLeaderboard.map((s, idx) => (
                        <li key={s.section} className="px-3 py-1 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold min-w-[2.25rem] shrink-0" style={{ color: idx === 0 ? "var(--coin)" : "var(--muted)" }}>
                              #{idx + 1}
                            </span>
                            <p className="font-bold text-white truncate">{s.section}</p>
                            <span className="text-[10px] truncate hidden sm:inline" style={{ color: "var(--dim)" }}>
                              ({s.players})
                            </span>
                          </div>
                          <span className="font-mono font-bold shrink-0" style={{ color: idx === 0 ? "var(--coin)" : "var(--secondary)" }}>
                            {s.tickets.toLocaleString()} tix
                          </span>
                        </li>
                      ))}
                    </ul>
                  </AutoScrollBox>
                </div>
              )}

              {/* Top Booths (All Booths, Auto-Scrolling) */}
              {(() => {
                const gameList = gamesData as { id: string; name: string }[];
                const rows = gameList
                  .map((g) => ({ ...g, ...getGameAnalytics(analytics, g) }))
                  .sort((a, b) => b.plays - a.plays);
                const maxP = Math.max(...rows.map((r) => r.plays), 1);

                return (
                  <div className="card overflow-hidden flex-1 min-h-0 flex flex-col">
                    <div className="px-3 py-1.5 border-b shrink-0" style={{ borderColor: "rgba(255,255,255,0.08)", background: "#0a0b10" }}>
                      <span className="label-caps" style={{ color: "var(--primary)", fontSize: "9px" }}>
                        All Booths ({rows.length})
                      </span>
                    </div>
                    <AutoScrollBox className="flex-1 min-h-0">
                      <ul className="divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
                      {rows.map((g) => {
                        const st = BOOTH_STATUS_META[boothStatuses[g.id] ?? "open"];
                        const q = boothQueues[g.id] ?? "empty";
                        const qLabel = q === "long" ? "⏳ Long" : q === "short" ? "👥 Short" : "✨ No Line";
                        const qColor = q === "long" ? "var(--err)" : q === "short" ? "var(--coin)" : "var(--ok)";
                        return (
                        <li key={g.id} className="px-3 py-1.5 flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-semibold text-white truncate">{g.name}</span>
                              <span
                                className="px-1.5 py-0.5 rounded text-[8px] font-bold shrink-0"
                                style={{ background: st.bg, color: st.color, border: `1px solid ${st.border}` }}
                              >
                                {st.label}
                              </span>
                              {(boothStatuses[g.id] ?? "open") !== "break" && (
                                <span
                                  className="px-1.5 py-0.5 rounded text-[8px] font-semibold shrink-0 hidden sm:inline"
                                  style={{ background: "#0a0b10", color: qColor, border: "1px solid rgba(255,255,255,0.08)" }}
                                >
                                  {qLabel}
                                </span>
                              )}
                            </div>
                            <span className="font-mono font-bold shrink-0" style={{ color: "var(--primary)" }}>
                              {g.plays}
                            </span>
                          </div>
                          <div className="h-1 rounded-full overflow-hidden" style={{ background: "#0a0b10" }}>
                            <div
                              className="h-full rounded-full transition-[width] duration-700"
                              style={{
                                width: `${(g.plays / maxP) * 100}%`,
                                background: "var(--primary)",
                              }}
                            />
                          </div>
                        </li>
                        );
                      })}
                      </ul>
                    </AutoScrollBox>
                  </div>
                );
              })()}

              {/* Recent Wins Feed */}
              {recentHighlights.length > 0 && (
                <div className="card overflow-hidden shrink-0">
                  <div className="px-3 py-1.5 border-b" style={{ borderColor: "rgba(255,255,255,0.08)", background: "#0a0b10" }}>
                    <span className="label-caps" style={{ color: "var(--ok)", fontSize: "9px" }}>
                      Live Wins Feed
                    </span>
                  </div>
                  <ul className="divide-y" style={{ borderColor: "rgba(255,255,255,0.04)" }}>
                    {recentHighlights.slice(0, 3).map((h) => (
                      <li key={h.id} className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 truncate">
                          <span className="font-bold text-white">{h.player}</span>
                          <span className="ml-1.5" style={{ color: "var(--dim)" }}>{h.label}</span>
                        </div>
                        <span className="font-mono font-bold shrink-0" style={{ color: "var(--ok)" }}>
                          +{h.delta} tix
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>
          </div>

          {/* Scrolling Arcade News Ticker */}
          {(() => {
            const items: string[] = [];
            if (eventBanner?.tickerText) items.push(`📣 ${eventBanner.tickerText}`);
            if (rivalryCallout) items.push(rivalryCallout);
            if (hotStreakers.length > 0) {
              items.push(`🔥 Hot Streak: ${hotStreakers.map((s) => `${s.name} (${s.streak} wins in a row)`).join(", ")}`);
            }
            if (top1) items.push(`🏆 Current Leader: ${top1.name || "Player"} (${top1.tickets.toLocaleString()} tix)`);
            if (recordToBeat) items.push(`👾 Record to Beat: ${recordToBeat.delta.toLocaleString()} tix by ${recordToBeat.player}`);
            items.push("🎓 Math Passport: Play all booths to unlock +150 bonus tickets!");
            if ((eventBanner?.ticketMultiplier ?? 1) > 1) {
              items.push(`⚡ HAPPY HOUR: ${eventBanner?.ticketMultiplier}× Ticket Payouts Active Now!`);
            }
            const tickerLine = items.join("   ✦   ") + "   ✦   ";
            return (
              <div
                className="rounded-xl overflow-hidden py-2.5 border"
                style={{
                  background: "rgba(10, 11, 16, 0.92)",
                  borderColor: "rgba(0, 240, 255, 0.25)",
                }}
              >
                <div className="animate-marquee font-mono text-xs sm:text-sm font-semibold" style={{ color: "var(--primary)" }}>
                  <span>{tickerLine}</span>
                  <span aria-hidden>{tickerLine}</span>
                </div>
              </div>
            );
          })()}
          </>)}
        </main>
      ) : (
      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
        <LiveBannerStrip />
        {luckyDraw?.active && (
          <div
            className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 animate-panel-in"
            style={{
              background: "linear-gradient(135deg, rgba(255, 184, 0, 0.2), rgba(255, 0, 127, 0.16))",
              border: "2px solid var(--coin)",
            }}
          >
            <div className="flex items-center gap-3">
              <span className="text-3xl" aria-hidden>🎲</span>
              <div>
                <span className="label-caps" style={{ color: "var(--coin)", fontSize: "9px" }}>
                  Lucky Draw Winner!
                </span>
                <p className="font-arcade text-xl text-white">{luckyDraw.winnerName}</p>
              </div>
            </div>
            <span className="font-arcade text-sm" style={{ color: "var(--secondary)" }}>
              {luckyDraw.prizeNote}
            </span>
          </div>
        )}
        {/* Recent Big Wins Ticker (visible when wins exist) */}
        {recentHighlights.length > 0 && (
          <div
            className="rounded-lg px-3.5 py-2 flex items-center gap-3 overflow-x-auto"
            style={{
              background: "rgba(18, 19, 28, 0.85)",
              border: "1px solid rgba(255, 0, 127, 0.3)",
            }}
          >
            <span
              className="label-caps px-2 py-0.5 rounded shrink-0"
              style={{
                fontSize: "9px",
                background: "rgba(255, 0, 127, 0.16)",
                color: "var(--secondary)",
                border: "1px solid rgba(255, 0, 127, 0.45)",
              }}
            >
              Recent Wins
            </span>
            <div className="flex items-center gap-4 text-xs whitespace-nowrap">
              {recentHighlights.map((h) => (
                <span key={h.id} className="flex items-center gap-1.5 font-mono">
                  <span className="font-bold text-white">{h.player}</span>
                  <span style={{ color: "var(--ok)" }}>+{h.delta} tix</span>
                  <span style={{ color: "var(--dim)" }}>({h.label})</span>
                </span>
              ))}
            </div>
          </div>
        )}
        {/* Hero */}
        <section className="flex flex-col items-center text-center gap-2">
          <span className="label-caps" style={{ color: "var(--primary)" }}>
            Real-Time Telemetry
          </span>
          <h1
            className="font-arcade tracking-tight text-white"
            style={{ fontSize: "clamp(26px, 5vw, 40px)" }}
          >
            Arcade <span style={{ color: "var(--primary)" }}>Hall of Fame</span>
          </h1>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Live rankings across all booths and stations
          </p>
          <div className="pt-1">
            <EventCountdown compact />
          </div>
        </section>

        {/* Tab Selector */}
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-lg max-w-xs mx-auto w-full border"
          style={{ background: "var(--surface)", borderColor: "var(--border)" }}
        >
          {(["leaderboard", "games"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className="py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer"
              style={{
                background: tab === t ? "var(--raised)" : "transparent",
                color: tab === t ? "var(--text)" : "var(--muted)",
              }}
            >
              {t === "leaderboard" ? "Leaderboard" : "Game Stats"}
            </button>
          ))}
        </div>

        {/* ── Leaderboard Tab ── */}
        {tab === "leaderboard" && (
          <>
            {/* Metric Selector */}
            <div
              className="grid grid-cols-2 gap-1 p-1 rounded-lg max-w-md mx-auto w-full"
              style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
            >
              <button
                type="button"
                id="leaderboard-metric-tickets"
                onClick={() => setMetric("tickets")}
                className="py-2 px-3 text-xs font-semibold rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] flex items-center justify-center gap-2 cursor-pointer"
                style={{
                  background: metric === "tickets" ? "rgba(255, 0, 127, 0.15)" : "transparent",
                  color: metric === "tickets" ? "var(--secondary)" : "var(--muted)",
                  border: metric === "tickets" ? "1px solid rgba(255, 0, 127, 0.5)" : "1px solid transparent",
                }}
              >
                <span>Tickets (High Rollers)</span>
              </button>
              <button
                type="button"
                id="leaderboard-metric-coins"
                onClick={() => setMetric("coins")}
                className="py-2 px-3 text-xs font-semibold rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] flex items-center justify-center gap-2 cursor-pointer"
                style={{
                  background: metric === "coins" ? "rgba(255, 184, 0, 0.15)" : "transparent",
                  color: metric === "coins" ? "var(--coin)" : "var(--muted)",
                  border: metric === "coins" ? "1px solid rgba(255, 184, 0, 0.5)" : "1px solid transparent",
                }}
              >
                <span>Coins Balance</span>
              </button>
            </div>

            {loading && (
              <div className="py-16 flex flex-col items-center justify-center gap-3">
                <div
                  className="w-10 h-10 rounded-full border-2 border-t-transparent animate-spin"
                  style={{ borderColor: "var(--primary)", borderTopColor: "transparent" }}
                />
                <span className="label-caps" style={{ color: "var(--primary)" }}>
                  Syncing High Scores…
                </span>
              </div>
            )}

            {!loading && sortedPlayers.length === 0 && (
              <section className="card-elevated p-8 text-center flex flex-col items-center gap-4 my-4 max-w-md mx-auto">
                <div className="flex flex-col gap-1.5">
                  <h2 className="font-arcade text-lg text-white">No Scores Recorded Yet</h2>
                  <p className="text-sm" style={{ color: "var(--muted)" }}>
                    Scan a card at Cashier, load coins, and win tickets at the booths.
                  </p>
                </div>
                <Link href="/cashier" className="btn btn-primary text-xs font-bold px-6">
                  Visit Cashier to Play →
                </Link>
              </section>
            )}

            {/* Top 3 Podium */}
            {!loading && sortedPlayers.length > 0 && (
              <section aria-label="Top 3 High Rollers" className="flex flex-col gap-3">
                <div className="grid grid-cols-3 gap-2 sm:gap-4 items-end pt-2 pb-2">
                  {/* Rank 2 — Silver */}
                  {top2 ? (
                    <div
                      className="card-elevated p-3 sm:p-4 flex flex-col items-center text-center gap-1.5 order-1 min-w-0"
                      style={{
                        borderColor: "var(--border)",
                        minHeight: "172px",
                      }}
                    >
                      <span
                        className="label-caps px-2 py-0.5 rounded border"
                        style={{
                          fontSize: "9px",
                          background: "var(--bg)",
                          color: "#e2e8f0",
                          borderColor: "var(--border)",
                        }}
                      >
                        #02 Silver
                      </span>
                      <p className="font-arcade text-xs sm:text-base text-white w-full truncate mt-2">
                        {top2.name}
                      </p>
                      <p className="font-mono text-[10px]" style={{ color: "var(--dim)" }}>
                        #{top2.id.slice(0, 6).toUpperCase()}
                      </p>
                      <div className="mt-auto flex flex-col items-center w-full min-w-0">
                        <span
                          className="font-mono font-bold text-lg sm:text-2xl truncate max-w-full"
                          style={{ color: metric === "tickets" ? "var(--secondary)" : "var(--coin)" }}
                        >
                          {(metric === "tickets" ? top2.tickets : top2.coins).toLocaleString()}
                        </span>
                        <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                          {metric === "tickets" ? "tickets" : "coins"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="order-1" />
                  )}

                  {/* Rank 1 — Gold Champion */}
                  {top1 && (
                    <div
                      className="card-elevated p-3 sm:p-5 flex flex-col items-center text-center gap-1.5 order-2 -translate-y-2 min-w-0"
                      style={{
                        borderColor: "var(--coin)",
                        minHeight: "204px",
                      }}
                    >
                      <span
                        className="label-caps px-2.5 py-0.5 rounded"
                        style={{
                          fontSize: "9px",
                          background: "var(--coin)",
                          color: "#0a0b10",
                          boxShadow: "0 0 12px rgba(255, 184, 0, 0.55)",
                        }}
                      >
                        #01 Champion
                      </span>
                      <p className="font-arcade text-sm sm:text-lg text-white w-full truncate mt-2">
                        {top1.name}
                      </p>
                      <p className="font-mono text-[10px]" style={{ color: "var(--muted)" }}>
                        #{top1.id.slice(0, 6).toUpperCase()}
                      </p>
                      <div className="mt-auto flex flex-col items-center w-full min-w-0">
                        <span
                          className="font-mono font-bold text-2xl sm:text-4xl glow-coin truncate max-w-full"
                          style={{ color: metric === "tickets" ? "var(--secondary)" : "var(--coin)" }}
                        >
                          {(metric === "tickets" ? top1.tickets : top1.coins).toLocaleString()}
                        </span>
                        <span
                          className="label-caps"
                          style={{ fontSize: "9px", color: metric === "tickets" ? "var(--secondary)" : "var(--coin)" }}
                        >
                          {metric === "tickets" ? "tickets" : "coins"}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Rank 3 — Bronze */}
                  {top3 ? (
                    <div
                      className="card-elevated p-3 sm:p-4 flex flex-col items-center text-center gap-1.5 order-3 min-w-0"
                      style={{
                        borderColor: "rgba(205, 127, 50, 0.5)",
                        boxShadow: "0 0 20px -4px rgba(205, 127, 50, 0.25)",
                        minHeight: "160px",
                      }}
                    >
                      <span
                        className="label-caps px-2 py-0.5 rounded"
                        style={{
                          fontSize: "9px",
                          background: "rgba(205, 127, 50, 0.16)",
                          color: "#e69c55",
                          border: "1px solid rgba(205, 127, 50, 0.45)",
                        }}
                      >
                        #03 Bronze
                      </span>
                      <p className="font-arcade text-xs sm:text-base text-white w-full truncate mt-2">
                        {top3.name}
                      </p>
                      <p className="font-mono text-[10px]" style={{ color: "var(--dim)" }}>
                        #{top3.id.slice(0, 6).toUpperCase()}
                      </p>
                      <div className="mt-auto flex flex-col items-center w-full min-w-0">
                        <span
                          className="font-mono font-bold text-lg sm:text-2xl truncate max-w-full"
                          style={{ color: metric === "tickets" ? "var(--secondary)" : "var(--coin)" }}
                        >
                          {(metric === "tickets" ? top3.tickets : top3.coins).toLocaleString()}
                        </span>
                        <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                          {metric === "tickets" ? "tickets" : "coins"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="order-3" />
                  )}
                </div>
              </section>
            )}

            {/* Ranks 4+ */}
            {!loading && restPlayers.length > 0 && (
              <section aria-label="Leaderboard Ranks 4 and Below" className="card overflow-hidden">
                <div
                  className="px-4 py-3 border-b flex items-center justify-between"
                  style={{ borderColor: "rgba(255, 255, 255, 0.08)", background: "#0a0b10" }}
                >
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    Rankings (4 – {sortedPlayers.length})
                  </span>
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    Score
                  </span>
                </div>

                <ul>
                  {restPlayers.map((player, idx) => {
                    const rank = idx + 4;
                    const lastAction = player.recentLogs?.[0];
                    const score = metric === "tickets" ? player.tickets : player.coins;

                    return (
                      <li
                        key={player.id}
                        className="px-4 py-3 flex items-center justify-between gap-3 transition-colors hover:bg-[#25283d]/40"
                        style={{
                          background: idx % 2 === 0 ? "#12131c" : "#161824",
                          borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                        }}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className="font-mono font-bold text-sm w-8 shrink-0 text-center"
                            style={{ color: "var(--muted)" }}
                          >
                            #{rank < 10 ? `0${rank}` : rank}
                          </span>

                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-sm text-white truncate">
                                {player.name}
                              </span>
                              <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--dim)" }}>
                                #{player.id.slice(0, 6).toUpperCase()}
                              </span>
                            </div>

                            {lastAction && (
                              <span className="text-[11px] truncate" style={{ color: "var(--muted)" }}>
                                {lastAction.label}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 flex flex-col items-end">
                          <span
                            className="font-mono font-bold text-base sm:text-lg"
                            style={{ color: "var(--primary)" }}
                          >
                            {score.toLocaleString()}
                          </span>
                          <span className="label-caps" style={{ fontSize: "9px", color: "var(--dim)" }}>
                            {metric === "tickets" ? "tickets" : "coins"}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Arcade Summary Stats */}
            {!loading && sortedPlayers.length > 0 && (
              <footer className="grid grid-cols-3 gap-2.5 sm:gap-4 mt-1">
                <div
                  className="p-3.5 rounded-lg text-center flex flex-col gap-1 min-w-0 overflow-hidden"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
                >
                  <span className="font-mono font-bold text-base sm:text-2xl text-white truncate">
                    {sortedPlayers.length.toLocaleString()}
                  </span>
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Players
                  </span>
                </div>
                <div
                  className="p-3.5 rounded-lg text-center flex flex-col gap-1 min-w-0 overflow-hidden"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255, 0, 127, 0.3)" }}
                >
                  <span className="font-mono font-bold text-base sm:text-2xl truncate" style={{ color: "var(--secondary)" }}>
                    {totalTickets.toLocaleString()}
                  </span>
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Tickets
                  </span>
                </div>
                <div
                  className="p-3.5 rounded-lg text-center flex flex-col gap-1 min-w-0 overflow-hidden"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255, 184, 0, 0.3)" }}
                >
                  <span className="font-mono font-bold text-base sm:text-2xl truncate" style={{ color: "var(--coin)" }}>
                    {totalCoins.toLocaleString()}
                  </span>
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Coins
                  </span>
                </div>
              </footer>
            )}
          </>
        )}

        {/* ── Game Stats Tab ── */}
        {tab === "games" &&
          (() => {
            const gameList = gamesData as { id: string; name: string }[];
            const rows = gameList
              .map((g) => ({ ...g, ...getGameAnalytics(analytics, g) }))
              .sort((a, b) => b.plays - a.plays);

            const maxPlays = Math.max(...rows.map((r) => r.plays), 1);

            return (
              <div className="flex flex-col gap-5">
                <BoothTelemetryHUD analytics={analytics} cards={cards} inventory={inventory} />
                <section className="card overflow-hidden">
                <div
                  className="px-4 py-3 border-b"
                  style={{ borderColor: "rgba(255, 255, 255, 0.08)", background: "#0a0b10" }}
                >
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    Game Popularity (Most Played First)
                  </span>
                </div>
                <ul>
                  {rows.map((game, i) => (
                    <li
                      key={game.id}
                      className="px-4 py-3.5 flex flex-col gap-2"
                      style={{
                        background: i % 2 === 0 ? "#12131c" : "#161824",
                        borderBottom: "1px solid rgba(255, 255, 255, 0.04)",
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono text-xs w-6 shrink-0" style={{ color: "var(--dim)" }}>
                            #{i + 1}
                          </span>
                          <span className="font-semibold text-sm text-white truncate">{game.name}</span>
                        </div>
                        <div className="flex gap-3 shrink-0 text-xs font-mono">
                          <span style={{ color: "var(--primary)" }}>{game.plays}×</span>
                          <span style={{ color: "var(--coin)" }}>{game.coinsSpent}c</span>
                          <span style={{ color: "var(--secondary)" }}>{game.ticketsAwarded}t</span>
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "#0a0b10" }}>
                        <div
                          className="h-full rounded-full transition-[width] duration-700"
                          style={{
                            width: `${(game.plays / maxPlays) * 100}%`,
                            background: "var(--primary)",
                            boxShadow: "0 0 8px rgba(0, 240, 255, 0.6)",
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
              </div>
            );
          })()}

        <p className="label-caps text-center pb-4" style={{ color: "var(--dim)" }}>
          Probability Arcade · Auto-Sync Active
        </p>
      </main>
      )}

      {showKeybinds && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(9, 10, 13, 0.8)" }}
          onClick={() => setShowKeybinds(false)}
        >
          <div
            className="card-elevated p-5 w-full max-w-sm flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: "var(--border)" }}>
              <span className="label-caps" style={{ color: "var(--primary)" }}>
                Keyboard Navigation
              </span>
              <button
                type="button"
                onClick={() => setShowKeybinds(false)}
                className="label-caps px-2 py-0.5 rounded border cursor-pointer"
                style={{ borderColor: "var(--border)", color: "var(--muted)" }}
              >
                ESC
              </button>
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-xs">
              <dt className="font-mono text-white">← / →</dt>
              <dd style={{ color: "var(--muted)" }}>
                {tvMode ? "Previous / Next slide" : "Switch Leaderboard / Games tab"}
              </dd>
              <dt className="font-mono text-white">1 – 5</dt>
              <dd style={{ color: "var(--muted)" }}>Jump to slide (TV mode)</dd>
              <dt className="font-mono text-white">M</dt>
              <dd style={{ color: "var(--muted)" }}>Toggle Tickets / Coins metric</dd>
              <dt className="font-mono text-white">T</dt>
              <dd style={{ color: "var(--muted)" }}>Toggle TV / Jumbotron mode</dd>
              <dt className="font-mono text-white">F</dt>
              <dd style={{ color: "var(--muted)" }}>Toggle browser fullscreen</dd>
              <dt className="font-mono text-white">? / H</dt>
              <dd style={{ color: "var(--muted)" }}>Toggle this shortcut guide</dd>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
