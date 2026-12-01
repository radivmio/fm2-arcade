"use client";

import { useEffect, useState, useMemo, useRef } from "react";
import Link from "next/link";
import HostLock from "@/components/HostLock";
import {
  subscribeAllCards,
  subscribeAnalytics,
  getGameAnalytics,
  subscribeInventory,
  subscribePromos,
  createPromoCode,
  togglePromoActive,
  deletePromoCode,
  subscribeBulkDrops,
  selectBulkDropRecipients,
  executeBulkDrop,
  freezeCard,
  unfreezeCard,
  renameCard,
  setCardStealth,
  redeemPromoCode,
  subscribeEventBanner,
  setEventBanner,
  subscribeLuckyDraw,
  triggerLuckyDraw,
  clearLuckyDraw,
  adjustCoins,
  adjustTickets,
  grantCardReward,
  formatRewardSummary,
  RewardSpec,
  subscribeLiveAuction,
  startLiveAuction,
  settleLiveAuction,
  cancelLiveAuction,
  LiveAuctionState,
  subscribeFlashBounty,
  startFlashBounty,
  clearFlashBounty,
  FlashBounty,
  ArcadeCard,
  ArcadeAnalytics,
  PromoCode,
  BulkDropRecord,
  BulkDropTarget,
  EventBanner,
  BannerAccent,
  LuckyDrawState,
} from "@/lib/cards";
import gamesData from "@/data/games.json";
import rewardsData from "@/data/rewards.json";
import BoothTelemetryHUD from "@/components/BoothTelemetryHUD";
import { RewardSelector } from "@/components/RewardSelector";
import CatalogEditor from "@/components/CatalogEditor";
import { useCatalog } from "@/lib/useCatalog";

type SortOption = "name" | "coins" | "tickets" | "status" | "recent";
type AdminTab = "cards" | "analytics" | "promos" | "drops" | "events" | "catalog" | "export";

const ADMIN_TABS: { id: AdminTab; label: string; bg: string; color: string; border: string }[] = [
  { id: "cards", label: "Cards & Players", bg: "rgba(139, 69, 19, 0.16)", color: "var(--cocoa)", border: "rgba(139, 69, 19, 0.45)" },
  { id: "analytics", label: "Analytics", bg: "rgba(245, 166, 35, 0.14)", color: "var(--primary-text)", border: "rgba(245, 166, 35, 0.45)" },
  { id: "promos", label: "Promo Codes", bg: "rgba(46, 125, 50, 0.14)", color: "var(--ok)", border: "rgba(46, 125, 50, 0.45)" },
  { id: "drops", label: "Bulk Drops", bg: "rgba(245, 166, 35, 0.16)", color: "var(--coin-text)", border: "rgba(245, 166, 35, 0.45)" },
  { id: "events", label: "Events & Live", bg: "rgba(245, 166, 35, 0.16)", color: "var(--primary-text)", border: "rgba(245, 166, 35, 0.45)" },
  { id: "catalog", label: "Games & Prizes", bg: "rgba(245, 166, 35, 0.16)", color: "var(--coin-text)", border: "rgba(245, 166, 35, 0.45)" },
  { id: "export", label: "CSV Export", bg: "rgba(192, 57, 43, 0.14)", color: "var(--secondary-text)", border: "rgba(192, 57, 43, 0.45)" },
];

export default function AdminPage() {
  const [cards, setCards] = useState<ArcadeCard[]>([]);
  const [analytics, setAnalytics] = useState<Partial<ArcadeAnalytics>>({});
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [activeTab, setActiveTab] = useState<AdminTab>("cards");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [renamingCardId, setRenamingCardId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);

  // Silent Admin Actions state
  const [silentPanelOpen, setSilentPanelOpen] = useState(false);
  const [silentCardId, setSilentCardId] = useState("");
  const [silentCoinsInput, setSilentCoinsInput] = useState("250");
  const [silentTicketsInput, setSilentTicketsInput] = useState("500");
  const [silentPromoInput, setSilentPromoInput] = useState("");
  const [silentRewardSpec, setSilentRewardSpec] = useState<RewardSpec>({
    type: "free_play",
    amount: 1,
  });
  const [silentBusy, setSilentBusy] = useState(false);

  // Dynamic Promos & Bulk Drops state
  const [promos, setPromos] = useState<PromoCode[]>([]);
  const [drops, setDrops] = useState<BulkDropRecord[]>([]);
  const [newPromoCode, setNewPromoCode] = useState("");
  const [newPromoLabel, setNewPromoLabel] = useState("");
  const [promoReward, setPromoReward] = useState<RewardSpec>({ type: "coins", amount: 50 });
  const [promoBundle, setPromoBundle] = useState<RewardSpec[]>([]);
  const [newPromoMaxUses, setNewPromoMaxUses] = useState("");
  const [promoCreating, setPromoCreating] = useState(false);

  const [dropTarget, setDropTarget] = useState<BulkDropTarget>("all");
  const [dropTopN, setDropTopN] = useState("5");
  const [dropReward, setDropReward] = useState<RewardSpec>({ type: "coins", amount: 50 });
  const [dropLabel, setDropLabel] = useState("");
  const [dropExecuting, setDropExecuting] = useState(false);

  // Live Event Banner & Lucky Draw state
  const [eventBannerState, setEventBannerState] = useState<EventBanner | null>(null);
  const [bannerTitle, setBannerTitle] = useState("⚡ HAPPY HOUR: Bonus Coins Active!");
  const [bannerSubtitle, setBannerSubtitle] = useState("Ask Cashier or claim a promo code now");
  const [bannerAccent, setBannerAccent] = useState<BannerAccent>("coin");
  const [bannerSaving, setBannerSaving] = useState(false);
  const [goalTarget, setGoalTarget] = useState("500");
  const [goalReward, setGoalReward] = useState("Unlocks 2× Tickets Happy Hour!");
  const [tickerText, setTickerText] = useState("");
  const [triviaQuestion, setTriviaQuestion] = useState("");
  const [triviaHint, setTriviaHint] = useState("");
  const [triviaWinnerId, setTriviaWinnerId] = useState("");
  const [triviaRewardSpec, setTriviaRewardSpec] = useState<RewardSpec>({ type: "coins", amount: 50 });
  const [triviaAwarding, setTriviaAwarding] = useState(false);
  const [flashLabel, setFlashLabel] = useState("⚡ Flash Double Tickets Sprint!");
  const [flashMinutes, setFlashMinutes] = useState("10");

  const [luckyDrawState, setLuckyDrawState] = useState<LuckyDrawState | null>(null);
  const [drawPrizeNote, setDrawPrizeNote] = useState("Free Mystery Prize!");
  const [drawFilter, setDrawFilter] = useState<"all" | "booths3" | "recent30m">("all");
  const [drawAttachReward, setDrawAttachReward] = useState(false);
  const [drawRewardSpec, setDrawRewardSpec] = useState<RewardSpec>({ type: "free_play", amount: 1, unit: "uses" });
  const [drawSpinning, setDrawSpinning] = useState(false);

  // v2.0: Live Auction & Flash Bounty state
  const [auctionState, setAuctionState] = useState<LiveAuctionState | null>(null);
  const [auctionPrizeId, setAuctionPrizeId] = useState<string>(rewardsData[rewardsData.length - 1]?.id ?? "");
  const [auctionCustomName, setAuctionCustomName] = useState("");
  const [auctionStartBid, setAuctionStartBid] = useState("200");
  const [auctionDuration, setAuctionDuration] = useState("90");
  const [auctionBusy, setAuctionBusy] = useState(false);

  const [flashBountyState, setFlashBountyState] = useState<FlashBounty | null>(null);
  const [bountyGameId, setBountyGameId] = useState("any");
  const [cardPage, setCardPage] = useState(1);
  const CARDS_PER_PAGE = 50;
  const [bountyTickets, setBountyTickets] = useState("75");
  const [bountyCoins, setBountyCoins] = useState("20");
  const [bountyAttachVoucher, setBountyAttachVoucher] = useState(false);
  const [bountyVoucherSpec, setBountyVoucherSpec] = useState<RewardSpec>({ type: "free_play", amount: 1, unit: "uses" });
  const [bountyClaims, setBountyClaims] = useState("5");
  const [bountyMinutes, setBountyMinutes] = useState("10");
  const [bountyBusy, setBountyBusy] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showToast(msg: string, ok: boolean, duration?: number) {
    setToast({ msg, ok });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration ?? (ok ? 3500 : 5000));
  }

  useEffect(() => {
    const unsub = subscribeAllCards((all) => {
      setCards(all);
      setLoading(false);
    });
    const unsubAnalytics = subscribeAnalytics(setAnalytics);
    const unsubInv = subscribeInventory(setInventory);
    const unsubPromos = subscribePromos(setPromos);
    const unsubDrops = subscribeBulkDrops(setDrops);
    const unsubBanner = subscribeEventBanner((b) => {
      setEventBannerState(b);
      if (b && b.title) {
        setBannerTitle(b.title);
        setBannerSubtitle(b.subtitle);
        setBannerAccent(b.accent);
      }
      if (b?.communityGoalTarget !== undefined) setGoalTarget(String(b.communityGoalTarget));
      if (b?.communityGoalReward !== undefined) setGoalReward(b.communityGoalReward);
      if (b?.tickerText !== undefined) setTickerText(b.tickerText);
      if (b?.triviaQuestion !== undefined) setTriviaQuestion(b.triviaQuestion);
      if (b?.triviaHint !== undefined) setTriviaHint(b.triviaHint);
      if (b?.flashLabel !== undefined && b.flashLabel) setFlashLabel(b.flashLabel);
    });
    const unsubDraw = subscribeLuckyDraw(setLuckyDrawState);
    const unsubAuction = subscribeLiveAuction(setAuctionState);
    const unsubBounty = subscribeFlashBounty(setFlashBountyState);
    return () => {
      unsub();
      unsubAnalytics();
      unsubInv();
      unsubPromos();
      unsubDrops();
      unsubBanner();
      unsubDraw();
      unsubAuction();
      unsubBounty();
    };
  }, []);

  // Keyboard tab navigation (1-6, Left/Right arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        (t instanceof HTMLElement && t.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const num = Number(e.key);
      if (num >= 1 && num <= ADMIN_TABS.length) {
        e.preventDefault();
        setActiveTab(ADMIN_TABS[num - 1].id);
        return;
      }

      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveTab((prev) => {
          const idx = ADMIN_TABS.findIndex((tab) => tab.id === prev);
          const nextIdx =
            e.key === "ArrowRight"
              ? (idx + 1) % ADMIN_TABS.length
              : (idx - 1 + ADMIN_TABS.length) % ADMIN_TABS.length;
          return ADMIN_TABS[nextIdx].id;
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const dropPreviewRecipients = useMemo(
    () => selectBulkDropRecipients(cards, dropTarget, Number(dropTopN) || 5),
    [cards, dropTarget, dropTopN]
  );

  async function handleCreatePromo() {
    setPromoCreating(true);
    try {
      const rewards = promoBundle.length > 0 ? promoBundle : [promoReward];
      const primary = rewards[0];
      await createPromoCode({
        code: newPromoCode,
        label: newPromoLabel,
        rewardType: primary.type,
        amount: primary.amount,
        unit: primary.unit,
        gameId: primary.gameId,
        gameName: primary.gameName,
        rewards,
        maxUses: newPromoMaxUses.trim() ? Number(newPromoMaxUses) : null,
      });
      showToast(
        rewards.length > 1
          ? `Combo promo ${newPromoCode.trim().toUpperCase()} (${rewards.length} rewards) created!`
          : `Promo code ${newPromoCode.trim().toUpperCase()} created!`,
        true
      );
      setNewPromoCode("");
      setNewPromoLabel("");
      setNewPromoMaxUses("");
      setPromoBundle([]);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to create promo code", false);
    } finally {
      setPromoCreating(false);
    }
  }

  async function handleExecuteDrop() {
    if (dropPreviewRecipients.length === 0) {
      showToast("No eligible players match this drop target.", false);
      return;
    }
    setDropExecuting(true);
    try {
      const { recipientCount } = await executeBulkDrop(dropPreviewRecipients, {
        label: dropLabel || "Arcade Bonus Drop",
        target: dropTarget,
        rewardType: dropReward.type,
        amount: dropReward.amount,
        unit: dropReward.unit,
        gameId: dropReward.gameId,
        gameName: dropReward.gameName,
      });
      showToast(`🚀 Dropped ${formatRewardSummary(dropReward)} to ${recipientCount} players!`, true);
      setDropLabel("");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Bulk drop failed", false);
    } finally {
      setDropExecuting(false);
    }
  }

  async function handleQuickCreateDailyCodes() {
    const targets = [
      { code: "DAY1", label: "Day 1 Dec 1 Check-In Bonus", currency: "coins" as const, amount: 50 },
      { code: "DAY2", label: "Day 2 Dec 2 Check-In Bonus", currency: "coins" as const, amount: 50 },
    ];
    let created = 0;
    for (const t of targets) {
      if (promos.some((p) => p.code === t.code)) continue;
      try {
        await createPromoCode(t);
        created++;
      } catch (err) {
        created = -1;
        console.warn("Failed to create promo code", t.code, err);
        break;
      }
    }
    if (created < 0) {
      showToast("Failed to create daily codes. Check console for details.", false);
    } else {
      showToast(
        created > 0
          ? `Created ${created} daily starter code${created > 1 ? "s" : ""} (DAY1 / DAY2)!`
          : "DAY1 and DAY2 codes already exist.",
        true
      );
    }
  }

  async function saveBannerPatch(patch: Partial<EventBanner>, successMsg: string) {
    setBannerSaving(true);
    try {
      await setEventBanner({
        active: eventBannerState?.active ?? false,
        title: eventBannerState?.title ?? (bannerTitle.trim() || "⚡ Arcade Live Bonus!"),
        subtitle: eventBannerState?.subtitle ?? bannerSubtitle.trim(),
        accent: eventBannerState?.accent ?? bannerAccent,
        ticketMultiplier: eventBannerState?.ticketMultiplier ?? 1,
        playDiscountPercent: eventBannerState?.playDiscountPercent ?? 0,
        prizeDiscountPercent: eventBannerState?.prizeDiscountPercent ?? 0,
        communityGoalTarget: Math.max(0, Number(goalTarget) || 0),
        communityGoalReward: goalReward.trim(),
        tickerText: tickerText.trim(),
        triviaQuestion: eventBannerState?.triviaQuestion ?? "",
        triviaHint: eventBannerState?.triviaHint ?? "",
        triviaWinnerName: eventBannerState?.triviaWinnerName ?? "",
        triviaWinnerReward: eventBannerState?.triviaWinnerReward ?? "",
        triviaWonAtIso: eventBannerState?.triviaWonAtIso ?? "",
        flashLabel: eventBannerState?.flashLabel ?? "",
        flashEndsAtIso: eventBannerState?.flashEndsAtIso ?? "",
        awardsMode: eventBannerState?.awardsMode ?? false,
        tvSound: eventBannerState?.tvSound ?? false,
        autoCycle: eventBannerState?.autoCycle ?? true,
        ...patch,
      });
      showToast(successMsg, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to update event settings", false);
    } finally {
      setBannerSaving(false);
    }
  }

  async function handleSaveBanner(active: boolean) {
    await saveBannerPatch(
      {
        active,
        title: bannerTitle.trim() || "⚡ Arcade Live Bonus!",
        subtitle: bannerSubtitle.trim(),
        accent: bannerAccent,
      },
      active ? "Live Event Banner is now ON!" : "Event Banner paused."
    );
  }

  async function handleSetMultiplier(mult: number) {
    await saveBannerPatch(
      { ticketMultiplier: mult },
      mult > 1
        ? `Happy Hour ${mult}× Tickets is now LIVE across all booths!`
        : "Ticket multiplier reset to 1× normal."
    );
  }

  async function handleSetPlayDiscount(pct: number) {
    await saveBannerPatch(
      { playDiscountPercent: pct },
      pct === 100
        ? "🎉 FREE PLAY EVENT is now LIVE across all booths!"
        : pct > 0
        ? `🏷️ ${pct}% OFF Play Discount is now LIVE across all booths!`
        : "Play discount reset to normal pricing."
    );
  }

  async function handleSetPrizeDiscount(pct: number) {
    await saveBannerPatch(
      { prizeDiscountPercent: pct },
      pct > 0
        ? `🎁 ${pct}% OFF Prize Counter Sale is now LIVE!`
        : "Prize counter pricing reset to normal."
    );
  }

  async function handleSaveJumbotronExtras() {
    await saveBannerPatch(
      {
        communityGoalTarget: Math.max(0, Number(goalTarget) || 0),
        communityGoalReward: goalReward.trim(),
        tickerText: tickerText.trim(),
      },
      "Jumbotron Community Goal & Ticker updated!"
    );
  }

  async function handleStartFlashEvent(minutes: number) {
    const mins = Math.max(1, Math.min(120, minutes));
    const endsAt = new Date(Date.now() + mins * 60 * 1000).toISOString();
    await saveBannerPatch(
      {
        flashLabel: flashLabel.trim() || "Flash Event Active!",
        flashEndsAtIso: endsAt,
      },
      `Flash Event started for ${mins} minutes!`
    );
  }

  async function handleClearFlashEvent() {
    await saveBannerPatch({ flashLabel: "", flashEndsAtIso: "" }, "Flash Event timer cleared.");
  }

  async function handleSaveTrivia(clear = false) {
    if (!clear && !triviaQuestion.trim()) {
      showToast("Enter a trivia question first.", false);
      return;
    }
    if (clear) {
      setTriviaQuestion("");
      setTriviaHint("");
    }
    await saveBannerPatch(
      {
        triviaQuestion: clear ? "" : triviaQuestion.trim(),
        triviaHint: clear ? "" : triviaHint.trim(),
        ...(clear ? { triviaWinnerName: "", triviaWinnerReward: "", triviaWonAtIso: "" } : {}),
      },
      clear ? "Trivia question cleared from Jumbotron." : "Trivia Challenge posted to Jumbotron!"
    );
  }

  async function handleAwardTriviaWinner() {
    const player = cards.find((c) => c.id === triviaWinnerId);
    if (!player) {
      showToast("Select a player to award the Trivia bonus.", false);
      return;
    }
    if (triviaRewardSpec.amount <= 0) {
      showToast("Enter a valid reward amount.", false);
      return;
    }
    setTriviaAwarding(true);
    try {
      const winnerName = player.name || `#${player.id.slice(0, 6).toUpperCase()}`;
      const rewardLabel = formatRewardSummary(triviaRewardSpec);
      await grantCardReward(player.id, triviaRewardSpec, "Trivia Winner Bonus");
      await saveBannerPatch(
        {
          triviaWinnerName: winnerName,
          triviaWinnerReward: rewardLabel,
          triviaWonAtIso: new Date().toISOString(),
        },
        `Awarded ${rewardLabel} to ${winnerName} & spotlighted on Jumbotron!`
      );
      setTriviaWinnerId("");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to award trivia winner", false);
    } finally {
      setTriviaAwarding(false);
    }
  }

  async function handleToggleAwardsMode() {
    const next = !(eventBannerState?.awardsMode ?? false);
    await saveBannerPatch(
      { awardsMode: next },
      next ? "Closing Ceremony Awards Mode is LIVE on Jumbotron!" : "Returned Jumbotron to normal rotation."
    );
  }

  async function handleToggleTvSound() {
    const next = !(eventBannerState?.tvSound ?? false);
    await saveBannerPatch(
      { tvSound: next },
      next ? "Jumbotron sound effects ON." : "Jumbotron sound effects OFF."
    );
  }

  async function handleToggleAutoCycle() {
    const next = !(eventBannerState?.autoCycle ?? true);
    await saveBannerPatch(
      { autoCycle: next },
      next ? "Jumbotron auto-cycle RESUMED." : "Jumbotron auto-cycle PAUSED."
    );
  }

  function getEligibleDrawCards(filter: "all" | "booths3" | "recent30m") {
    const base = cards.filter((c) => c.name && c.name.trim().length > 0 && !c.frozen && !c.stealth);
    if (filter === "booths3") {
      return base.filter((c) => (c.playedGames?.length ?? 0) >= 3);
    }
    if (filter === "recent30m") {
      const cutoff = Date.now() - 30 * 60 * 1000;
      return base.filter((c) =>
        (c.recentLogs ?? []).some((log) => new Date(log.timestamp).getTime() >= cutoff)
      );
    }
    return base;
  }

  async function handleSpinLuckyDraw() {
    const eligible = getEligibleDrawCards(drawFilter);
    if (eligible.length === 0) {
      showToast("No eligible players match the selected Lucky Draw filter.", false);
      return;
    }
    const filterLabel =
      drawFilter === "booths3" ? "Played ≥3 Booths" : drawFilter === "recent30m" ? "Active Last 30m" : "All Active Players";
    setDrawSpinning(true);
    try {
      const winner = eligible[Math.floor(Math.random() * eligible.length)];
      const effectiveNote = drawAttachReward
        ? `${drawPrizeNote.trim() ? drawPrizeNote.trim() + " · " : ""}${formatRewardSummary(drawRewardSpec)}`
        : drawPrizeNote;
      const res = await triggerLuckyDraw(winner, effectiveNote, filterLabel);
      if (drawAttachReward && drawRewardSpec.amount > 0) {
        await grantCardReward(winner.id, drawRewardSpec, "Lucky Draw Winner");
      }
      showToast(
        `🎲 Lucky Draw Winner: ${res.winnerName}${drawAttachReward ? ` (${formatRewardSummary(drawRewardSpec)} sent!)` : "!"}`,
        true
      );
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Lucky Draw failed", false);
    } finally {
      setDrawSpinning(false);
    }
  }

  async function handleClearLuckyDraw() {
    try {
      await clearLuckyDraw();
      showToast("Cleared Lucky Draw spotlight from TV.", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to clear Lucky Draw", false);
    }
  }

  async function handleStartAuction() {
    const selectedPrize = rewardsData.find((r) => r.id === auctionPrizeId);
    const itemName = auctionCustomName.trim() || selectedPrize?.name || "Mystery Grand Item";
    const itemIcon = selectedPrize?.icon || "🔨";
    const startBid = Math.max(10, Number(auctionStartBid) || 200);
    const duration = Math.max(15, Number(auctionDuration) || 90);
    setAuctionBusy(true);
    try {
      await startLiveAuction({
        itemName,
        itemIcon,
        prizeId: auctionCustomName.trim() ? undefined : selectedPrize?.id,
        startingBid: startBid,
        durationSeconds: duration,
      });
      showToast(`🔨 Live Auction started for ${itemName} (${duration}s)!`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to start auction", false);
    } finally {
      setAuctionBusy(false);
    }
  }

  async function handleSettleAuction() {
    setAuctionBusy(true);
    try {
      const res = await settleLiveAuction();
      showToast(
        res.amount > 0
          ? `🔨 Auction settled! ${res.winnerName} won for ${res.amount} tickets.`
          : "Auction closed with no bids.",
        true
      );
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to settle auction", false);
    } finally {
      setAuctionBusy(false);
    }
  }

  async function handleCancelAuction() {
    setAuctionBusy(true);
    try {
      await cancelLiveAuction();
      showToast("Auction cancelled.", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to cancel auction", false);
    } finally {
      setAuctionBusy(false);
    }
  }

  async function handleStartBounty() {
    const game = gamesData.find((g) => g.id === bountyGameId);
    const gameName = bountyGameId === "any" ? "Any Booth" : game?.name || bountyGameId;
    setBountyBusy(true);
    try {
      await startFlashBounty({
        gameId: bountyGameId,
        gameName,
        bonusTickets: Math.max(0, Number(bountyTickets) || 0),
        bonusCoins: Math.max(0, Number(bountyCoins) || 0),
        bonusVoucher: bountyAttachVoucher ? bountyVoucherSpec : undefined,
        totalClaims: Math.max(1, Number(bountyClaims) || 5),
        durationMinutes: Math.max(1, Number(bountyMinutes) || 10),
      });
      showToast(`⚡ Flash Bounty launched on ${gameName}!`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to start bounty", false);
    } finally {
      setBountyBusy(false);
    }
  }

  async function handleClearBounty() {
    setBountyBusy(true);
    try {
      await clearFlashBounty();
      showToast("Flash Bounty cleared.", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to clear bounty", false);
    } finally {
      setBountyBusy(false);
    }
  }

  const stats = useMemo(() => {
    let registered = 0;
    let frozen = 0;
    let totalCoins = 0;
    let totalTickets = 0;

    cards.forEach((c) => {
      if (c.name && c.name.trim().length > 0) registered++;
      if (c.frozen) frozen++;
      totalCoins += c.coins || 0;
      totalTickets += c.tickets || 0;
    });

    return {
      total: cards.length,
      registered,
      unregistered: cards.length - registered,
      frozen,
      totalCoins,
      totalTickets,
    };
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    let res = cards.filter((c) => {
      if (!q) return true;
      const matchName = c.name?.toLowerCase().includes(q) ?? false;
      const matchId = c.id.toLowerCase().includes(q);
      const matchSection = c.section?.toLowerCase().includes(q) ?? false;
      return matchName || matchId || matchSection;
    });

    res = [...res].sort((a, b) => {
      if (sortBy === "coins") return (b.coins || 0) - (a.coins || 0);
      if (sortBy === "tickets") return (b.tickets || 0) - (a.tickets || 0);
      if (sortBy === "name") {
        const nameA = a.name || "zzzz";
        const nameB = b.name || "zzzz";
        return nameA.localeCompare(nameB);
      }
      if (sortBy === "status") {
        const getStatusRank = (c: ArcadeCard) => (c.frozen ? 0 : c.name ? 1 : 2);
        return getStatusRank(a) - getStatusRank(b);
      }
      const ta = a.registeredAt?.seconds ?? a.createdAt?.seconds ?? 0;
      const tb = b.registeredAt?.seconds ?? b.createdAt?.seconds ?? 0;
      return tb - ta;
    });

    return res;
  }, [cards, search, sortBy]);

  const totalCardPages = Math.max(1, Math.ceil(filteredCards.length / CARDS_PER_PAGE));
  const safeCardPage = Math.min(cardPage, totalCardPages);
  const paginatedCards = useMemo(() => {
    const start = (safeCardPage - 1) * CARDS_PER_PAGE;
    return filteredCards.slice(start, start + CARDS_PER_PAGE);
  }, [filteredCards, safeCardPage]);

  async function handleToggleFreeze(c: ArcadeCard) {
    const isFreezing = !c.frozen;
    const displayName = c.name
      ? `${c.name} (#${c.id.slice(0, 8).toUpperCase()})`
      : `#${c.id.slice(0, 8).toUpperCase()}`;

    const ok = window.confirm(
      isFreezing
        ? `Freeze card for ${displayName}? This blocks play at all booths until unfrozen.`
        : `Unfreeze card for ${displayName}?`
    );
    if (!ok) return;

    setActionLoadingId(c.id);
    try {
      if (isFreezing) {
        await freezeCard(c.id);
        showToast(`Card for ${displayName} has been FROZEN.`, true);
      } else {
        await unfreezeCard(c.id);
        showToast(`Card for ${displayName} is now active.`, true);
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Action failed", false);
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleRenameCard(id: string) {
    const val = renameValue.trim();
    if (!val) return;
    setRenameSaving(true);
    try {
      await renameCard(id, val);
      showToast(`Player renamed to "${val}".`, true);
      setRenamingCardId(null);
      setRenameValue("");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Rename failed", false);
    } finally {
      setRenameSaving(false);
    }
  }

  async function handleToggleStealth(c: ArcadeCard) {
    const next = !c.stealth;
    const displayName = c.name ? `${c.name} (#${c.id.slice(0, 8).toUpperCase()})` : `#${c.id.slice(0, 8).toUpperCase()}`;
    setActionLoadingId(c.id);
    try {
      await setCardStealth(c.id, next);
      showToast(
        next
          ? `🕶️ ${displayName} is now in Stealth Mode (hidden from leaderboards & unlogged).`
          : `${displayName} exited Stealth Mode.`,
        true
      );
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to toggle Stealth Mode", false);
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleSilentCoins(delta: number) {
    if (!silentCardId) {
      showToast("Select a target card first.", false);
      return;
    }
    if (!Number.isFinite(delta) || delta === 0) return;
    setSilentBusy(true);
    try {
      const { newBalance } = await adjustCoins(silentCardId, Math.round(delta), undefined, { silent: true });
      showToast(`🕶️ Silently ${delta > 0 ? "added" : "deducted"} ${Math.abs(Math.round(delta))} coins (Balance: ${newBalance}).`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Silent coin action failed", false);
    } finally {
      setSilentBusy(false);
    }
  }

  async function handleSilentTickets(delta: number) {
    if (!silentCardId) {
      showToast("Select a target card first.", false);
      return;
    }
    if (!Number.isFinite(delta) || delta === 0) return;
    setSilentBusy(true);
    try {
      const { newBalance } = await adjustTickets(silentCardId, Math.round(delta), undefined, { silent: true });
      showToast(`🕶️ Silently ${delta > 0 ? "added" : "deducted"} ${Math.abs(Math.round(delta))} tickets (Balance: ${newBalance}).`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Silent ticket action failed", false);
    } finally {
      setSilentBusy(false);
    }
  }

  async function handleSilentPromo() {
    if (!silentCardId || !silentPromoInput.trim()) {
      showToast("Select a card and enter a promo code.", false);
      return;
    }
    setSilentBusy(true);
    try {
      const res = await redeemPromoCode(silentCardId, silentPromoInput, { silent: true });
      showToast(`🕶️ Silently redeemed ${res.code}: ${res.summary}`, true);
      setSilentPromoInput("");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Silent promo failed", false);
    } finally {
      setSilentBusy(false);
    }
  }

  async function handleSilentReward() {
    if (!silentCardId) {
      showToast("Select a target card first.", false);
      return;
    }
    setSilentBusy(true);
    try {
      await grantCardReward(silentCardId, silentRewardSpec, "Admin Silent Grant", { silent: true });
      showToast(`🕶️ Silently granted ${formatRewardSummary(silentRewardSpec)}.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Silent grant failed", false);
    } finally {
      setSilentBusy(false);
    }
  }

  const boothRows = useMemo(() => {
    return gamesData
      .map((g) => {
        const s = getGameAnalytics(analytics, g);
        return {
          id: g.id,
          name: g.name,
          mathConcept: g.mathConcept,
          cost: g.cost,
          plays: s.plays,
          coinsSpent: s.coinsSpent,
          ticketsAwarded: s.ticketsAwarded,
        };
      })
      .sort((a, b) => b.plays - a.plays);
  }, [analytics]);

  const prizeRows = useMemo(() => {
    return rewardsData.map((p) => {
      const initial = p.stock ?? 0;
      const remaining = inventory[p.id] ?? initial;
      const claimed = Math.max(0, initial - remaining);
      return {
        id: p.id,
        name: p.name,
        icon: p.icon,
        cost: p.cost,
        initial,
        remaining,
        claimed,
      };
    });
  }, [inventory]);

  function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
    const escapeCell = (val: string | number) => {
      const str = String(val ?? "");
      return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
    };
    const csv = [headers.map(escapeCell).join(","), ...rows.map((r) => r.map(escapeCell).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 100);
    showToast(`Exported ${filename}`, true);
  }

  function handleExportCardsCsv() {
    const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    downloadCsv(
      `arcade-cards-${date}.csv`,
      ["Card ID", "Player Name", "Status", "Coins", "Tickets", "Games Played", "Last Activity"],
      cards.map((c) => [
        c.id,
        c.name || "",
        c.frozen ? "Frozen" : c.name ? "Active" : "Blank",
        c.coins ?? 0,
        c.tickets ?? 0,
        c.playedGames?.length ?? 0,
        c.recentLogs?.[0]?.label ?? "",
      ])
    );
  }

  function handleExportBoothsCsv() {
    const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    downloadCsv(
      `arcade-booths-${date}.csv`,
      ["Game ID", "Game Name", "Math Concept", "Entry Cost", "Total Plays", "Coins Collected", "Tickets Awarded"],
      boothRows.map((b) => [b.id, b.name, b.mathConcept ?? "", b.cost, b.plays, b.coinsSpent, b.ticketsAwarded])
    );
  }

  function handleExportLogsCsv() {
    const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
    const rows: (string | number)[][] = [];
    for (const c of cards) {
      for (const log of c.recentLogs ?? []) {
        rows.push([
          log.timestamp,
          c.id,
          c.name || "",
          log.type,
          log.currency,
          log.delta,
          log.balanceAfter,
          log.label,
        ]);
      }
    }
    rows.sort((a, b) => String(b[0]).localeCompare(String(a[0])));
    downloadCsv(
      `arcade-activity-logs-${date}.csv`,
      ["Timestamp", "Card ID", "Player Name", "Type", "Currency", "Delta", "Balance After", "Label"],
      rows
    );
  }

  return (
    <HostLock screenTitle="Admin Console" screenKey="admin">
      <div
        className="min-h-dvh flex flex-col relative"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(139, 69, 19, 0.14), transparent 70%)",
        }}
      >
      {toast && (
        <div
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-panel-in flex items-center gap-2 pointer-events-none"
          style={{
            background: toast.ok ? "rgba(46, 125, 50, 0.16)" : "rgba(183, 28, 28, 0.2)",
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
        className="page-header sticky page-header-offset z-30 border-b backdrop-blur-md"
        style={{
          background: "rgba(253, 244, 227, 0.95)",
          borderColor: "rgba(122, 59, 15, 0.35)",
          minHeight: "var(--crew-h)",
        }}
      >
        <div className="header-row max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          <Link
            href="/"
            className="btn btn-secondary header-back text-xs px-3.5 py-1.5"
            id="admin-back"
          >
            ← Hub
          </Link>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: "var(--cocoa)", boxShadow: "0 0 8px var(--cocoa)" }}
            />
            <span className="font-arcade text-base sm:text-lg text-text truncate tracking-wide">
              ADMIN <span style={{ color: "var(--cocoa)" }}>CONSOLE</span>
            </span>
          </div>
          <span
            className="label-caps px-2.5 py-1 rounded-lg font-mono shrink-0 hidden sm:inline-block"
            style={{
              fontSize: "11px",
              background: "var(--bg)",
              color: "var(--cocoa)",
              border: "1px solid rgba(139, 69, 19, 0.4)",
            }}
          >
            Host Control
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-6xl w-full mx-auto gap-6 animate-panel-in">
        {/* Global Stats Overview */}
        <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: "Total Cards", value: stats.total, color: "var(--text)" },
            { label: "Registered", value: stats.registered, color: "var(--ok)" },
            { label: "Blank", value: stats.unregistered, color: "var(--muted)" },
            { label: "Frozen", value: stats.frozen, color: stats.frozen > 0 ? "var(--err)" : "var(--dim-text)" },
            { label: "Total Coins", value: stats.totalCoins.toLocaleString(), color: "var(--coin-text)" },
            { label: "Total Tickets", value: stats.totalTickets.toLocaleString(), color: "var(--secondary-text)" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="p-3.5 rounded-xl flex flex-col gap-1"
              style={{
                background: "var(--bg)",
                border: "1px solid rgba(200, 150, 62, 0.1)",
              }}
            >
              <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                {stat.label}
              </span>
              <span className="font-mono font-bold text-xl sm:text-2xl" style={{ color: stat.color }}>
                {stat.value}
              </span>
            </div>
          ))}
        </section>

        {/* Admin Tab Switcher */}
        <div
          className="flex flex-wrap gap-1.5 p-1.5 rounded-xl w-fit max-w-full"
          style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.1)" }}
        >
          {ADMIN_TABS.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className="py-2 px-3.5 rounded-lg text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
                style={{
                  background: active ? t.bg : "transparent",
                  color: active ? t.color : "var(--muted)",
                  border: active ? `1px solid ${t.border}` : "1px solid transparent",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {activeTab === "promos" && (
          <div className="flex flex-col gap-6 animate-panel-in">
            {/* 1. Dynamic Promo / Voucher Codes */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div>
                <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                  Dynamic Promo &amp; Voucher Codes
                </span>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                  Create custom voucher codes anytime. Players or Cashiers can redeem them once per card.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Code
                    </label>
                    <input
                      type="text"
                      value={newPromoCode}
                      onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                      placeholder="e.g. FREEPLAY1 / HALF50"
                      className="px-3 py-2 text-xs font-mono uppercase"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Label / Note (opt)
                    </label>
                    <input
                      type="text"
                      value={newPromoLabel}
                      onChange={(e) => setNewPromoLabel(e.target.value)}
                      placeholder="Auto-filled if blank"
                      className="px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Max Uses (opt)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={newPromoMaxUses}
                      onChange={(e) => setNewPromoMaxUses(e.target.value)}
                      placeholder="Unlimited"
                      className="px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>

                <RewardSelector value={promoReward} onChange={setPromoReward} />

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 border" style={{ background: "rgba(253, 244, 227, 0.65)", borderColor: "rgba(200, 150, 62, 0.08)" }}>
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="label-caps text-[10px]" style={{ color: "var(--muted)" }}>
                      {promoBundle.length > 0 ? `Combo Bundle (${promoBundle.length}):` : "Single reward — or build a combo:"}
                    </span>
                    {promoBundle.map((item, idx) => (
                      <span
                        key={`${item.type}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-mono border"
                        style={{
                          background: "rgba(245, 166, 35, 0.12)",
                          borderColor: "rgba(245, 166, 35, 0.35)",
                          color: "var(--primary-text)",
                        }}
                      >
                        {formatRewardSummary(item)}
                        <button
                          type="button"
                          onClick={() => setPromoBundle((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-[11px] hover:text-text cursor-pointer"
                          title="Remove from bundle"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {promoBundle.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPromoBundle([])}
                        className="btn btn-secondary text-xs px-2.5"
                        style={{ minHeight: "30px" }}
                      >
                        Clear Bundle
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPromoBundle((prev) => [...prev, { ...promoReward }])}
                      className="btn btn-secondary text-xs px-3"
                      style={{ minHeight: "30px", borderColor: "rgba(245, 166, 35, 0.4)", color: "var(--primary-text)" }}
                    >
                      + Add to Bundle
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleQuickCreateDailyCodes}
                  className="btn btn-secondary text-xs px-4"
                  style={{ minHeight: "38px" }}
                >
                  ⚡ Quick-Create DAY1 &amp; DAY2 Codes (+50c)
                </button>
                <button
                  type="button"
                  onClick={handleCreatePromo}
                  disabled={promoCreating || !newPromoCode.trim()}
                  className="btn btn-primary text-xs px-5"
                  style={{ minHeight: "40px" }}
                >
                  {promoCreating
                    ? "Creating…"
                    : promoBundle.length > 1
                    ? `+ Create Combo Code (${promoBundle.length})`
                    : "+ Create Promo Code"}
                </button>
              </div>

              {/* Active Promo Codes List */}
              {promos.length === 0 ? (
                <p className="text-xs py-4 text-center" style={{ color: "var(--dim-text)" }}>
                  No promo codes created yet. Create one above whenever you need it.
                </p>
              ) : (
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-left text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="border-b" style={{ borderColor: "rgba(200, 150, 62, 0.08)", color: "var(--muted)" }}>
                        <th className="py-2 pr-4 label-caps">Code</th>
                        <th className="py-2 pr-4 label-caps">Label</th>
                        <th className="py-2 pr-4 label-caps">Reward</th>
                        <th className="py-2 pr-4 label-caps">Uses</th>
                        <th className="py-2 pr-4 label-caps">Status</th>
                        <th className="py-2 label-caps text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {promos.map((p) => (
                        <tr key={p.code} className="border-b" style={{ borderColor: "rgba(200, 150, 62, 0.05)" }}>
                          <td className="py-2.5 pr-4 font-mono font-bold text-text whitespace-nowrap">
                            {p.code}
                            {(p.rewards?.length ?? 0) > 1 && (
                              <span
                                className="ml-1.5 label-caps px-1.5 py-0.5 rounded"
                                style={{ fontSize: "9px", background: "rgba(245, 166, 35, 0.16)", color: "var(--primary-text)" }}
                              >
                                COMBO ×{p.rewards!.length}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-4 max-w-[180px] truncate" style={{ color: "var(--muted)" }} title={p.label}>{p.label}</td>
                          <td className="py-2.5 pr-4 font-mono font-bold max-w-[220px] truncate" title={formatRewardSummary(p)} style={{ color: (p.rewardType ?? p.currency) === "coins" ? "var(--coin)" : (p.rewardType ?? p.currency) === "tickets" ? "var(--secondary)" : "var(--primary)" }}>
                            {formatRewardSummary(p)}
                          </td>
                          <td className="py-2.5 pr-4 font-mono whitespace-nowrap">
                            {p.uses} / {p.maxUses ?? "∞"}
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <span
                              className="label-caps px-2 py-0.5 rounded"
                              style={{
                                background: p.active ? "rgba(46, 125, 50, 0.12)" : "rgba(245, 166, 35, 0.12)",
                                color: p.active ? "var(--ok)" : "var(--coin)",
                              }}
                            >
                              {p.active ? "Active" : "Paused"}
                            </span>
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 flex-nowrap">
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await togglePromoActive(p.code, !p.active);
                                    showToast(`Promo ${p.code} ${!p.active ? "resumed" : "paused"}.`, true);
                                  } catch (e: unknown) {
                                    showToast(e instanceof Error ? e.message : "Failed to update promo", false);
                                  }
                                }}
                                className="btn btn-secondary text-xs px-2.5"
                                style={{ minHeight: "30px" }}
                              >
                                {p.active ? "Pause" : "Resume"}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  if (!window.confirm(`Delete promo code "${p.code}" permanently?`)) return;
                                  try {
                                    await deletePromoCode(p.code);
                                    showToast(`Deleted promo ${p.code}.`, true);
                                  } catch (e: unknown) {
                                    showToast(e instanceof Error ? e.message : "Failed to delete promo", false);
                                  }
                                }}
                                className="btn btn-danger text-xs px-2.5"
                                style={{ minHeight: "30px" }}
                              >
                                Delete
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "drops" && (
          <div className="flex flex-col gap-6 animate-panel-in">
            {/* Dynamic Bulk Drops */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div>
                <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                  Bulk Reward &amp; Voucher Drops
                </span>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                  Send coins, tickets, free plays, or discount vouchers to all players or a specific segment.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Target Audience
                    </label>
                    <select
                      value={dropTarget}
                      onChange={(e) => setDropTarget(e.target.value as BulkDropTarget)}
                      className="px-3 py-2 text-xs"
                    >
                      <option value="all">All Registered Players</option>
                      <option value="low_coins">Low Coins (&lt; 50)</option>
                      <option value="zero_tickets">Zero Tickets (0)</option>
                      <option value="top_n">Top N by Tickets</option>
                    </select>
                  </div>
                  {dropTarget === "top_n" && (
                    <div className="flex flex-col gap-1">
                      <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                        Top N Count
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={dropTopN}
                        onChange={(e) => setDropTopN(e.target.value)}
                        className="px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  )}
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Drop Label
                    </label>
                    <input
                      type="text"
                      value={dropLabel}
                      onChange={(e) => setDropLabel(e.target.value)}
                      placeholder="e.g. Happy Hour Free Play"
                      className="px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <RewardSelector value={dropReward} onChange={setDropReward} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs font-mono" style={{ color: "var(--primary-text)" }}>
                  Preview: Will award {formatRewardSummary(dropReward)} to {dropPreviewRecipients.length} active players
                </span>
                <button
                  type="button"
                  onClick={handleExecuteDrop}
                  disabled={dropExecuting || dropPreviewRecipients.length === 0 || dropReward.amount <= 0}
                  className="btn btn-coin text-xs px-5"
                  style={{ minHeight: "40px" }}
                >
                  {dropExecuting ? "Dropping…" : `🚀 Send Bulk Drop (${dropPreviewRecipients.length})`}
                </button>
              </div>

              {drops.length > 0 && (
                <div className="pt-3 border-t flex flex-col gap-2" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    Recent Drop History
                  </span>
                  <ul className="flex flex-col gap-1.5 max-h-44 overflow-y-auto text-xs">
                    {drops.map((d) => (
                      <li key={d.id} className="flex items-center justify-between py-1 border-b" style={{ borderColor: "rgba(200, 150, 62, 0.05)" }}>
                        <span className="text-text font-semibold truncate">{d.label}</span>
                        <span className="font-mono shrink-0 ml-3" style={{ color: (d.rewardType ?? d.currency) === "coins" ? "var(--coin)" : (d.rewardType ?? d.currency) === "tickets" ? "var(--secondary)" : "var(--primary)" }}>
                          {formatRewardSummary(d)} × {d.recipientCount} players
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "events" && (
          <div className="flex flex-col gap-6 animate-panel-in">
            {/* 1. Live Event Banner */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                    📣 Live Event Promo Banner
                  </span>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    Broadcast a live banner across Hub, Jumbotron TV, and Booths (great for Happy Hour or Last Call!).
                  </p>
                </div>
                <span
                  className="label-caps px-2.5 py-1 rounded"
                  style={{
                    background: eventBannerState?.active ? "rgba(46, 125, 50, 0.14)" : "rgba(200, 150, 62, 0.06)",
                    color: eventBannerState?.active ? "var(--ok)" : "var(--muted)",
                    border: `1px solid ${eventBannerState?.active ? "rgba(46, 125, 50, 0.4)" : "rgba(200, 150, 62, 0.1)"}`,
                  }}
                >
                  {eventBannerState?.active ? "LIVE ON SCREENS" : "PAUSED"}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {[
                  {
                    label: "Happy Hour Coins",
                    title: "⚡ HAPPY HOUR: +25% Bonus Coins on All Top-Ups!",
                    sub: "Visit Cashier now",
                    accent: "coin" as BannerAccent,
                  },
                  {
                    label: "2× Tickets Spotlight",
                    title: "🎟️ SPOTLIGHT BOOTH: Double Tickets Active!",
                    sub: "Limited time only",
                    accent: "secondary" as BannerAccent,
                  },
                  {
                    label: "Closing Last Call",
                    title: "🔥 LAST CALL: Redeem Tickets at Prize Counter Before 5:00 PM!",
                    sub: "Check your balance at Kiosk TV",
                    accent: "ok" as BannerAccent,
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBannerTitle(preset.title);
                      setBannerSubtitle(preset.sub);
                      setBannerAccent(preset.accent);
                    }}
                    className="btn btn-secondary text-xs px-3"
                    style={{ minHeight: "34px" }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Banner Headline
                  </label>
                  <input
                    type="text"
                    value={bannerTitle}
                    onChange={(e) => setBannerTitle(e.target.value)}
                    className="px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Subtitle / Callout
                  </label>
                  <input
                    type="text"
                    value={bannerSubtitle}
                    onChange={(e) => setBannerSubtitle(e.target.value)}
                    className="px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Accent Color
                  </label>
                  <select
                    value={bannerAccent}
                    onChange={(e) => setBannerAccent(e.target.value as BannerAccent)}
                    className="px-3 py-2 text-xs"
                  >
                    <option value="coin">Amber / Gold</option>
                    <option value="primary">Crimson</option>
                    <option value="secondary">Warm Orange</option>
                    <option value="ok">Forest Green</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                {eventBannerState?.active && (
                  <button
                    type="button"
                    onClick={() => handleSaveBanner(false)}
                    disabled={bannerSaving}
                    className="btn btn-danger text-xs px-4"
                    style={{ minHeight: "40px" }}
                  >
                    Pause Banner
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveBanner(true)}
                  disabled={bannerSaving}
                  className="btn btn-primary text-xs px-5"
                  style={{ minHeight: "40px" }}
                >
                  {bannerSaving ? "Saving…" : eventBannerState?.active ? "Update Live Banner" : "📣 Go Live with Banner"}
                </button>
              </div>

              {/* Happy Hour Ticket Multiplier */}
              <div className="pt-4 border-t flex flex-wrap items-center justify-between gap-3" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                <div>
                  <span className="label-caps" style={{ color: "var(--secondary-text)" }}>
                    ⚡ Happy Hour Ticket Multiplier
                  </span>
                  <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                    Automatically boosts ticket payouts at all Booths and flashes a live alert on the Jumbotron.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {[1, 1.5, 2].map((mult) => {
                    const isCurrent = (eventBannerState?.ticketMultiplier ?? 1) === mult;
                    return (
                      <button
                        key={mult}
                        type="button"
                        disabled={bannerSaving}
                        onClick={() => handleSetMultiplier(mult)}
                        className={`btn text-xs px-3.5 ${isCurrent ? "btn-primary" : "btn-secondary"}`}
                        style={{ minHeight: "36px" }}
                      >
                        {mult === 1 ? "1× Normal" : `${mult}× Tickets`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Global Event Play & Prize Discounts */}
              <div className="pt-4 border-t grid grid-cols-1 md:grid-cols-2 gap-4" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                <div className="flex flex-col gap-2">
                  <div>
                    <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                      🏷️ Global Booth Play Discount
                    </span>
                    <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      Makes all booths cheaper (or 100% Free Play!) while active.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[0, 25, 50, 100].map((pct) => {
                      const isCurrent = (eventBannerState?.playDiscountPercent ?? 0) === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          disabled={bannerSaving}
                          onClick={() => handleSetPlayDiscount(pct)}
                          className={`btn text-xs px-3 ${isCurrent ? "btn-coin" : "btn-secondary"}`}
                          style={{ minHeight: "34px" }}
                        >
                          {pct === 0 ? "Normal" : pct === 100 ? "FREE PLAY" : `${pct}% Off`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div>
                    <span className="label-caps" style={{ color: "var(--ok)" }}>
                      🎁 Global Prize Counter Sale
                    </span>
                    <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      Discounts ticket costs at the Prize Counter for all players.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[0, 25, 50].map((pct) => {
                      const isCurrent = (eventBannerState?.prizeDiscountPercent ?? 0) === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          disabled={bannerSaving}
                          onClick={() => handleSetPrizeDiscount(pct)}
                          className={`btn text-xs px-3 ${isCurrent ? "btn-ok" : "btn-secondary"}`}
                          style={{
                            minHeight: "34px",
                            ...(isCurrent
                              ? { background: "var(--ok)", color: "var(--bg)", borderColor: "var(--ok)" }
                              : {}),
                          }}
                        >
                          {pct === 0 ? "Normal" : `${pct}% Off Prizes`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Community Goal & Scrolling Ticker */}
              <div className="pt-4 border-t flex flex-col gap-3" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="label-caps" style={{ color: "var(--ok)" }}>
                      🔥 Community Goal & Jumbotron Ticker
                    </span>
                    <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      Shows a shared plays thermometer and a scrolling news ticker on the Jumbotron TV.
                    </p>
                  </div>
                  {(eventBannerState?.communityGoalTarget ?? 500) > 0 ? (
                    <button
                      type="button"
                      disabled={bannerSaving}
                      onClick={async () => {
                        setGoalTarget("0");
                        await saveBannerPatch({ communityGoalTarget: 0 }, "Community Goal removed from Jumbotron TV.");
                      }}
                      className="btn btn-ghost text-xs px-3 py-1.5 shrink-0"
                      style={{ minHeight: "32px", borderColor: "rgba(183, 28, 28, 0.4)", color: "var(--err)" }}
                    >
                      Remove Goal
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={bannerSaving}
                      onClick={async () => {
                        const target = Math.max(1, Number(goalTarget) || 500);
                        setGoalTarget(String(target));
                        await saveBannerPatch(
                          { communityGoalTarget: target, communityGoalReward: goalReward.trim() || "Unlocks 2× Tickets!" },
                          `Community Goal (${target} plays) added to Jumbotron TV!`
                        );
                      }}
                      className="btn btn-ok text-xs px-3 py-1.5 shrink-0"
                      style={{ minHeight: "32px" }}
                    >
                      + Put Goal on TV
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Goal Plays (0 = hide)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={goalTarget}
                      onChange={(e) => setGoalTarget(e.target.value)}
                      className="px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Goal Reward Text
                    </label>
                    <input
                      type="text"
                      value={goalReward}
                      onChange={(e) => setGoalReward(e.target.value)}
                      placeholder="Unlocks 2× Tickets!"
                      className="px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Custom Ticker Shoutout (Optional)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={tickerText}
                        onChange={(e) => setTickerText(e.target.value)}
                        placeholder="e.g. No line at Plinko! · Raffle at 4:30 PM!"
                        className="flex-1 min-w-0 px-3 py-2 text-xs"
                      />
                      <button
                        type="button"
                        disabled={bannerSaving}
                        onClick={handleSaveJumbotronExtras}
                        className="btn btn-primary text-xs px-4 shrink-0"
                        style={{ minHeight: "36px" }}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* 2. Live Lucky Draw / Raffle */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div>
                <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                  🎲 Jumbotron Lucky Draw (Raffle)
                </span>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                  Randomly pick an active registered student and spotlight them on the Jumbotron TV (/live?tv=1).
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {([
                    { id: "all", label: "Everyone" },
                    { id: "booths3", label: "Played ≥3 Booths" },
                    { id: "recent30m", label: "Active Last 30m" },
                  ] as const).map((opt) => {
                    const active = drawFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDrawFilter(opt.id)}
                        className="px-2.5 py-1 rounded text-[11px] font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
                        style={{
                          background: active ? "rgba(245, 166, 35, 0.18)" : "var(--surface)",
                          color: active ? "var(--coin)" : "var(--muted)",
                          border: `1px solid ${active ? "var(--coin)" : "var(--border)"}`,
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                  {getEligibleDrawCards(drawFilter).length} eligible
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-end">
                <div className="flex-1 flex flex-col gap-1 w-full">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Prize / Announcement Note
                  </label>
                  <input
                    type="text"
                    value={drawPrizeNote}
                    onChange={(e) => setDrawPrizeNote(e.target.value)}
                    placeholder="e.g. Free Mystery Prize! Claim at Prize Counter"
                    className="px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSpinLuckyDraw}
                  disabled={drawSpinning}
                  className="btn btn-coin text-xs px-5 shrink-0"
                  style={{ minHeight: "40px" }}
                >
                  {drawSpinning ? "Spinning…" : "🎲 Spin Lucky Draw"}
                </button>
                {luckyDrawState?.active && (
                  <button
                    type="button"
                    onClick={handleClearLuckyDraw}
                    className="btn btn-secondary text-xs px-4 shrink-0"
                    style={{ minHeight: "40px" }}
                  >
                    Clear from TV
                  </button>
                )}
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none" style={{ color: "var(--muted)" }}>
                <input
                  type="checkbox"
                  checked={drawAttachReward}
                  onChange={(e) => setDrawAttachReward(e.target.checked)}
                />
                <span>Also auto-send a card reward/voucher to the Lucky Draw winner</span>
              </label>

              {drawAttachReward && (
                <RewardSelector value={drawRewardSpec} onChange={setDrawRewardSpec} compact />
              )}

              {luckyDrawState?.active && (
                <div
                  className="p-4 rounded-lg flex flex-wrap items-center justify-between gap-3 border"
                  style={{ background: "var(--bg)", borderColor: "var(--coin-text)" }}
                >
                  <div className="min-w-0">
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--coin-text)" }}>
                      Current TV Spotlight Winner
                    </span>
                    <p className="font-arcade text-xl text-text truncate">{luckyDrawState.winnerName}</p>
                    <p className="font-mono text-xs truncate" style={{ color: "var(--muted)" }}>
                      #{luckyDrawState.winnerId.slice(0, 8).toUpperCase()} · {luckyDrawState.prizeNote}
                    </p>
                  </div>
                </div>
              )}
            </section>

            {/* 3. Timed Flash Event Countdown */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="label-caps" style={{ color: "var(--secondary-text)" }}>
                    Timed Flash Event
                  </span>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    Launch a live countdown timer on the Jumbotron TV (/live?tv=1) for timed sprints or bonus rounds.
                  </p>
                </div>
                {eventBannerState?.flashEndsAtIso && (
                  <button
                    type="button"
                    disabled={bannerSaving}
                    onClick={handleClearFlashEvent}
                    className="btn btn-danger text-xs px-3"
                    style={{ minHeight: "34px" }}
                  >
                    Clear Timer
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Flash Event Title
                  </label>
                  <input
                    type="text"
                    value={flashLabel}
                    onChange={(e) => setFlashLabel(e.target.value)}
                    placeholder="e.g. Flash Double Tickets Sprint!"
                    className="px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex gap-2">
                  {[5, 10, 15].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      disabled={bannerSaving}
                      onClick={() => handleStartFlashEvent(mins)}
                      className="btn btn-secondary flex-1 text-xs px-2"
                      style={{ minHeight: "36px" }}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={flashMinutes}
                  onChange={(e) => setFlashMinutes(e.target.value)}
                  className="w-20 px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={bannerSaving}
                  onClick={() => handleStartFlashEvent(Number(flashMinutes) || 10)}
                  className="btn btn-primary text-xs px-4"
                  style={{ minHeight: "36px" }}
                >
                  Start Custom Timer (mins)
                </button>
              </div>
            </section>

            {/* 4. Trivia / Challenge of the Hour */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                    Trivia / Challenge of the Hour
                  </span>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    Display a live probability question &amp; promo code hint on the Jumbotron TV.
                  </p>
                </div>
                {eventBannerState?.triviaQuestion && (
                  <button
                    type="button"
                    disabled={bannerSaving}
                    onClick={() => handleSaveTrivia(true)}
                    className="btn btn-danger text-xs px-3"
                    style={{ minHeight: "34px" }}
                  >
                    Clear Trivia
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Question / Prompt
                  </label>
                  <input
                    type="text"
                    value={triviaQuestion}
                    onChange={(e) => setTriviaQuestion(e.target.value)}
                    placeholder="e.g. What is the probability of rolling a sum of 7 on two dice?"
                    className="px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Reward / Claim Instruction
                  </label>
                  <input
                    type="text"
                    value={triviaHint}
                    onChange={(e) => setTriviaHint(e.target.value)}
                    placeholder="e.g. Tell Cashier the answer for +50 coins (Code: TRIVIA50)"
                    className="px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={bannerSaving || !triviaQuestion.trim()}
                  onClick={() => handleSaveTrivia(false)}
                  className="btn btn-primary text-xs px-5"
                  style={{ minHeight: "38px" }}
                >
                  Post Trivia to Jumbotron
                </button>
              </div>

              {/* Quick-Reward Trivia Winner */}
              <div className="pt-4 border-t flex flex-col gap-3" style={{ borderColor: "var(--border)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="label-caps" style={{ fontSize: "10px", color: "var(--ok)" }}>
                    🎉 Award Trivia Winner (Instant Drop + Jumbotron Spotlight)
                  </span>
                  {eventBannerState?.triviaWinnerName && (
                    <span className="font-mono text-xs truncate max-w-full" style={{ color: "var(--coin-text)" }}>
                      Last Winner: {eventBannerState.triviaWinnerName} ({eventBannerState.triviaWinnerReward})
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                    <div className="sm:col-span-2 flex flex-col gap-1 min-w-0">
                      <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                        Select Player
                      </label>
                      <select
                        value={triviaWinnerId}
                        onChange={(e) => setTriviaWinnerId(e.target.value)}
                        className="w-full min-w-0 px-3 py-2 text-xs rounded-lg border"
                        style={{ background: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                      >
                        <option value="">Choose registered player…</option>
                        {cards
                          .filter((c) => c.name && !c.frozen)
                          .sort((a, b) => (a.name || "").localeCompare(b.name || ""))
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} (#{c.id.slice(0, 6).toUpperCase()})
                            </option>
                          ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={triviaAwarding || !triviaWinnerId}
                      onClick={handleAwardTriviaWinner}
                      className="btn btn-ok text-xs px-4"
                      style={{ minHeight: "36px" }}
                    >
                      {triviaAwarding ? "Awarding…" : "🎉 Award Winner"}
                    </button>
                  </div>
                  <RewardSelector value={triviaRewardSpec} onChange={setTriviaRewardSpec} compact />
                </div>
              </div>
            </section>

            {/* 5. Live Ticket Auction */}
            <section className="card-elevated p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                    🔨 Live Ticket Auction
                  </span>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    Put an item up for live bidding on /prizes and /live Jumbotron. Settle deducts tickets automatically.
                  </p>
                </div>
                {auctionState?.active && !auctionState.settled && (
                  <span
                    className="px-2.5 py-1 rounded text-xs font-mono font-bold max-w-full truncate"
                    style={{ background: "rgba(46, 125, 50, 0.14)", color: "var(--ok)", border: "1px solid rgba(46, 125, 50, 0.4)" }}
                  >
                    LIVE · {auctionState.currentBid} tix {auctionState.highestBidderName ? `(${auctionState.highestBidderName})` : "(no bids)"}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Prize Item
                  </label>
                  <select
                    value={auctionPrizeId}
                    onChange={(e) => setAuctionPrizeId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded"
                    style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}
                  >
                    {rewardsData.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.icon} {r.name} (Stock: {inventory[r.id] ?? r.stock ?? 0})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Start Bid (tix)
                  </label>
                  <input
                    type="number"
                    min={10}
                    value={auctionStartBid}
                    onChange={(e) => setAuctionStartBid(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Duration (sec)
                  </label>
                  <input
                    type="number"
                    min={15}
                    value={auctionDuration}
                    onChange={(e) => setAuctionDuration(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <input
                type="text"
                value={auctionCustomName}
                onChange={(e) => setAuctionCustomName(e.target.value)}
                placeholder="Optional custom item name (overrides dropdown)"
                className="w-full px-3 py-2 text-xs"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={auctionBusy}
                  onClick={handleStartAuction}
                  className="btn btn-coin px-4 text-xs"
                >
                  🔨 Start Live Auction
                </button>
                {auctionState?.active && !auctionState.settled && (
                  <>
                    <button
                      type="button"
                      disabled={auctionBusy}
                      onClick={handleSettleAuction}
                      className="btn btn-primary px-4 text-xs"
                    >
                      ✅ Settle &amp; Deduct Winner
                    </button>
                    <button
                      type="button"
                      disabled={auctionBusy}
                      onClick={handleCancelAuction}
                      className="btn btn-danger px-4 text-xs"
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
            </section>

            {/* 6. Timed Flash Bounty */}
            <section className="card-elevated p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                    ⚡ Timed Flash Bounty
                  </span>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    Reward the next N winners at a booth (or any booth) with bonus tickets &amp; coins automatically on /booth.
                  </p>
                </div>
                {flashBountyState?.active && flashBountyState.remainingClaims > 0 && (
                  <span
                    className="px-2.5 py-1 rounded text-xs font-mono font-bold"
                    style={{ background: "rgba(245, 166, 35, 0.14)", color: "var(--primary-text)", border: "1px solid rgba(245, 166, 35, 0.4)" }}
                  >
                    ACTIVE · {flashBountyState.remainingClaims}/{flashBountyState.totalClaims} left
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="flex flex-col gap-1 col-span-2 sm:col-span-2">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Target Booth
                  </label>
                  <select
                    value={bountyGameId}
                    onChange={(e) => setBountyGameId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded"
                    style={{ background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text)" }}
                  >
                    <option value="any">🌟 Any Booth</option>
                    {gamesData.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    +Tickets
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bountyTickets}
                    onChange={(e) => setBountyTickets(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    +Coins
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={bountyCoins}
                    onChange={(e) => setBountyCoins(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Winners / Mins
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min={1}
                      value={bountyClaims}
                      onChange={(e) => setBountyClaims(e.target.value)}
                      className="w-1/2 px-2 py-2 text-xs font-mono"
                      title="Max winners"
                    />
                    <input
                      type="number"
                      min={1}
                      value={bountyMinutes}
                      onChange={(e) => setBountyMinutes(e.target.value)}
                      className="w-1/2 px-2 py-2 text-xs font-mono"
                      title="Duration in minutes"
                    />
                  </div>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none" style={{ color: "var(--muted)" }}>
                <input
                  type="checkbox"
                  checked={bountyAttachVoucher}
                  onChange={(e) => setBountyAttachVoucher(e.target.checked)}
                />
                <span>Also award a bonus voucher/perk to Flash Bounty winners</span>
              </label>

              {bountyAttachVoucher && (
                <RewardSelector value={bountyVoucherSpec} onChange={setBountyVoucherSpec} vouchersOnly compact />
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={bountyBusy}
                  onClick={handleStartBounty}
                  className="btn btn-primary px-4 text-xs"
                >
                  ⚡ Launch Flash Bounty
                </button>
                {flashBountyState?.active && (
                  <button
                    type="button"
                    disabled={bountyBusy}
                    onClick={handleClearBounty}
                    className="btn btn-danger px-4 text-xs"
                  >
                    Clear Bounty
                  </button>
                )}
              </div>
            </section>

            {/* 6b. Jumbotron Playback Controls */}
            <section className="card-elevated p-5 flex flex-col gap-4">
              <div>
                <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                  📺 Jumbotron Playback Controls
                </span>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                  Controls sent to the live TV screen in real-time via Firestore. No need to touch the jumbotron browser.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={bannerSaving}
                  onClick={handleToggleTvSound}
                  className={`btn text-xs px-4 shrink-0 ${eventBannerState?.tvSound ? "btn-primary" : "btn-secondary"}`}
                  style={{ minHeight: "40px" }}
                  title="Toggle arcade sound effects on the Jumbotron TV"
                >
                  {eventBannerState?.tvSound ? "🔊 Sound ON" : "🔇 Sound OFF"}
                </button>
                <button
                  type="button"
                  disabled={bannerSaving}
                  onClick={handleToggleAutoCycle}
                  className={`btn text-xs px-4 shrink-0 ${(eventBannerState?.autoCycle ?? true) ? "btn-secondary" : "btn-danger"}`}
                  style={{ minHeight: "40px" }}
                  title="Pause or resume automatic view cycling on the Jumbotron TV"
                >
                  {(eventBannerState?.autoCycle ?? true) ? "⏸ Pause Auto-Cycle" : "▶ Resume Auto-Cycle"}
                </button>
              </div>
            </section>

            {/* 7. Closing Ceremony Awards Mode */}
            <section className="card-elevated p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                  Closing Ceremony — Awards Mode
                </span>
                <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                  Switch the Jumbotron TV (/live?tv=1) into a 5:00 PM Awards Presentation showcasing Top 3 Champions &amp; all Hall of Titles winners.
                </p>
              </div>
              <button
                type="button"
                disabled={bannerSaving}
                onClick={handleToggleAwardsMode}
                className={`btn text-xs px-5 shrink-0 ${eventBannerState?.awardsMode ? "btn-danger" : "btn-coin"}`}
                style={{ minHeight: "42px" }}
              >
                {eventBannerState?.awardsMode ? "Exit Awards Mode on TV" : "Launch Awards Mode on TV"}
              </button>
            </section>
          </div>
        )}

        {activeTab === "catalog" && <CatalogEditor onToast={showToast} />}

        {activeTab === "export" && (
          <div className="flex flex-col gap-6 animate-panel-in">
            <section className="card-elevated p-5 sm:p-6 flex flex-col gap-5">
              <div>
                <span className="label-caps" style={{ color: "var(--secondary-text)" }}>
                  End-of-Event Reports
                </span>
                <p className="text-xs sm:text-sm mt-1" style={{ color: "var(--muted)" }}>
                  Download live CSV snapshots of player cards, booth payouts, and recent activity logs.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={handleExportCardsCsv}
                  className="btn btn-secondary text-xs px-4 py-3 justify-between"
                  style={{ minHeight: "48px" }}
                >
                  <span>Cards &amp; Balances</span>
                  <span className="font-mono">⬇ CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportBoothsCsv}
                  className="btn btn-secondary text-xs px-4 py-3 justify-between"
                  style={{ minHeight: "48px" }}
                >
                  <span>Booth Payouts</span>
                  <span className="font-mono">⬇ CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportLogsCsv}
                  className="btn btn-primary text-xs px-4 py-3 justify-between"
                  style={{ minHeight: "48px" }}
                >
                  <span>Activity Logs</span>
                  <span className="font-mono">⬇ CSV</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {activeTab === "analytics" && (
          <div className="flex flex-col gap-6 animate-panel-in">
            {/* Economy Summary */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {[
                { label: "Cash Recharged", value: `₱${(analytics.totalRechargedPesos ?? 0).toLocaleString()}`, color: "var(--ok)" },
                { label: "Coins Issued", value: (analytics.totalRechargedCoins ?? 0).toLocaleString(), color: "var(--coin-text)" },
                { label: "Total Plays", value: (analytics.totalPlays ?? 0).toLocaleString(), color: "var(--primary-text)" },
                { label: "Coins Spent", value: (analytics.totalCoinsSpent ?? 0).toLocaleString(), color: "var(--coin-text)" },
                { label: "Tix Awarded", value: (analytics.totalTicketsAwarded ?? 0).toLocaleString(), color: "var(--secondary-text)" },
                { label: "Tix Redeemed", value: (analytics.totalTicketsRedeemed ?? 0).toLocaleString(), color: "var(--cocoa)" },
              ].map((m) => (
                <div
                  key={m.label}
                  className="p-3.5 rounded-lg flex flex-col gap-1"
                  style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                >
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    {m.label}
                  </span>
                  <span className="font-mono font-bold text-lg sm:text-xl" style={{ color: m.color }}>
                    {m.value}
                  </span>
                </div>
              ))}
            </section>

            <BoothTelemetryHUD analytics={analytics} cards={cards} inventory={inventory} />

            {/* Booth Revenue & Payout Breakdown */}
            <section className="card overflow-hidden">
              <div
                className="px-4 py-3 border-b flex items-center justify-between"
                style={{ borderColor: "rgba(200, 150, 62, 0.08)", background: "var(--surface)" }}
              >
                <span className="label-caps" style={{ color: "var(--muted)" }}>
                  Booth Revenue &amp; Payout Breakdown
                </span>
                <span className="font-mono text-xs" style={{ color: "var(--dim-text)" }}>
                  {boothRows.length} booths
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr
                      className="border-b label-caps"
                      style={{ borderColor: "rgba(200, 150, 62, 0.08)", background: "var(--surface)", color: "var(--muted)" }}
                    >
                      <th className="px-4 py-2.5">Booth</th>
                      <th className="px-4 py-2.5 text-right">Plays</th>
                      <th className="px-4 py-2.5 text-right">Coins In</th>
                      <th className="px-4 py-2.5 text-right">Tickets Out</th>
                      <th className="px-4 py-2.5 text-right">Avg Tix/Play</th>
                    </tr>
                  </thead>
                  <tbody>
                    {boothRows.map((b, idx) => (
                      <tr
                        key={b.id}
                        style={{
                          background: idx % 2 === 0 ? "var(--surface)" : "var(--surface)",
                          borderBottom: "1px solid rgba(200, 150, 62, 0.04)",
                        }}
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-text">{b.name}</div>
                          <div className="text-[11px]" style={{ color: "var(--dim-text)" }}>{b.mathConcept}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold" style={{ color: "var(--primary-text)" }}>
                          {b.plays}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold" style={{ color: "var(--coin-text)" }}>
                          {b.coinsSpent.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold" style={{ color: "var(--secondary-text)" }}>
                          {b.ticketsAwarded.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-xs" style={{ color: "var(--muted)" }}>
                          {b.plays > 0 ? (b.ticketsAwarded / b.plays).toFixed(1) : "0.0"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Prize Inventory & Claimed Breakdown */}
            <section className="card overflow-hidden">
              <div
                className="px-4 py-3 border-b flex items-center justify-between"
                style={{ borderColor: "rgba(200, 150, 62, 0.08)", background: "var(--surface)" }}
              >
                <span className="label-caps" style={{ color: "var(--muted)" }}>
                  Prize Redemption Breakdown
                </span>
                <span className="font-mono text-xs" style={{ color: "var(--dim-text)" }}>
                  {prizeRows.reduce((s, p) => s + p.claimed, 0)} claimed
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr
                      className="border-b label-caps"
                      style={{ borderColor: "rgba(200, 150, 62, 0.08)", background: "var(--surface)", color: "var(--muted)" }}
                    >
                      <th className="px-4 py-2.5">Prize</th>
                      <th className="px-4 py-2.5 text-right">Cost</th>
                      <th className="px-4 py-2.5 text-right">Initial</th>
                      <th className="px-4 py-2.5 text-right">Claimed</th>
                      <th className="px-4 py-2.5 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prizeRows.map((p, idx) => (
                      <tr
                        key={p.id}
                        style={{
                          background: idx % 2 === 0 ? "var(--surface)" : "var(--surface)",
                          borderBottom: "1px solid rgba(200, 150, 62, 0.04)",
                        }}
                      >
                        <td className="px-4 py-2.5 font-semibold text-text">
                          <span className="mr-2">{p.icon}</span>
                          {p.name}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono" style={{ color: "var(--secondary-text)" }}>
                          {p.cost} tix
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono" style={{ color: "var(--muted)" }}>
                          {p.initial}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold" style={{ color: "var(--ok)" }}>
                          {p.claimed}
                        </td>
                        <td
                          className="px-4 py-2.5 text-right font-mono font-bold"
                          style={{ color: p.remaining === 0 ? "var(--err)" : "var(--text)" }}
                        >
                          {p.remaining}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {activeTab === "cards" && (
          <>
        {/* Silent Admin Actions Panel */}
        <section
          className="card p-4 flex flex-col gap-3"
          style={{
            background: silentPanelOpen ? "rgba(139, 69, 19, 0.08)" : "rgba(253, 244, 227, 0.9)",
            border: silentPanelOpen ? "1px solid rgba(139, 69, 19, 0.45)" : "1px solid rgba(200, 150, 62, 0.08)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-arcade text-sm text-text">🕶️ Silent Admin Actions</span>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Recharge coins, add tickets, redeem promo codes, or grant vouchers with zero logs, zero analytics impact, and zero promo usage count.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSilentPanelOpen((v) => !v)}
              className="btn btn-secondary text-xs px-3 py-1.5 shrink-0"
              style={{ minHeight: "34px" }}
            >
              {silentPanelOpen ? "Hide Panel" : "Open Silent Actions"}
            </button>
          </div>

          {silentPanelOpen && (
            <div className="flex flex-col gap-3 pt-2 border-t" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
              <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                <label className="label-caps shrink-0" style={{ color: "var(--cocoa)", fontSize: "10px" }}>
                  Target Card
                </label>
                <select
                  value={silentCardId}
                  onChange={(e) => setSilentCardId(e.target.value)}
                  className="px-3 py-2 text-sm flex-1"
                >
                  <option value="">Select a card…</option>
                  {cards.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.stealth ? "🕶️ " : ""}
                      {c.name || "(Unregistered)"} — #{c.id.slice(0, 8).toUpperCase()} ({c.coins}c / {c.tickets}t)
                    </option>
                  ))}
                </select>
                {silentCardId && (() => {
                  const selected = cards.find((c) => c.id === silentCardId);
                  if (!selected) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => handleToggleStealth(selected)}
                      disabled={actionLoadingId === selected.id}
                      className="btn text-xs px-3 py-2 shrink-0"
                      style={{
                        minHeight: "36px",
                        background: selected.stealth ? "rgba(139, 69, 19, 0.2)" : "rgba(200, 150, 62, 0.06)",
                        color: selected.stealth ? "var(--cocoa)" : "var(--muted)",
                        border: selected.stealth ? "1px solid rgba(139, 69, 19, 0.5)" : "1px solid rgba(200, 150, 62, 0.12)",
                      }}
                    >
                      {selected.stealth ? "🕶️ Card is Stealth (Click to Disable)" : "Mark Card as Stealth"}
                    </button>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Silent Coins */}
                <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.06)" }}>
                  <span className="label-caps" style={{ color: "var(--coin-text)", fontSize: "10px" }}>
                    Silent Coins (No Money / No Log)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[50, 250, 500, 1000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        disabled={silentBusy || !silentCardId}
                        onClick={() => handleSilentCoins(amt)}
                        className="btn btn-secondary text-xs px-2.5 py-1 font-mono"
                        style={{ minHeight: "30px" }}
                      >
                        +{amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      value={silentCoinsInput}
                      onChange={(e) => setSilentCoinsInput(e.target.value)}
                      placeholder="Custom coins (+/-)"
                      className="px-2.5 py-1.5 text-xs flex-1 font-mono"
                    />
                    <button
                      type="button"
                      disabled={silentBusy || !silentCardId}
                      onClick={() => handleSilentCoins(Number(silentCoinsInput))}
                      className="btn text-xs px-3 py-1.5 shrink-0"
                      style={{ minHeight: "32px", background: "rgba(245, 166, 35, 0.16)", color: "var(--coin-text)", border: "1px solid rgba(245, 166, 35, 0.4)" }}
                    >
                      Apply Coins
                    </button>
                  </div>
                </div>

                {/* Silent Tickets */}
                <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.06)" }}>
                  <span className="label-caps" style={{ color: "var(--secondary-text)", fontSize: "10px" }}>
                    Silent Tickets (Unlogged)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {[100, 500, 1000, 5000].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        disabled={silentBusy || !silentCardId}
                        onClick={() => handleSilentTickets(amt)}
                        className="btn btn-secondary text-xs px-2.5 py-1 font-mono"
                        style={{ minHeight: "30px" }}
                      >
                        +{amt}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="number"
                      value={silentTicketsInput}
                      onChange={(e) => setSilentTicketsInput(e.target.value)}
                      placeholder="Custom tickets (+/-)"
                      className="px-2.5 py-1.5 text-xs flex-1 font-mono"
                    />
                    <button
                      type="button"
                      disabled={silentBusy || !silentCardId}
                      onClick={() => handleSilentTickets(Number(silentTicketsInput))}
                      className="btn text-xs px-3 py-1.5 shrink-0"
                      style={{ minHeight: "32px", background: "rgba(192, 57, 43, 0.16)", color: "var(--secondary-text)", border: "1px solid rgba(192, 57, 43, 0.4)" }}
                    >
                      Apply Tickets
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Silent Promo Redeem */}
                <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.06)" }}>
                  <span className="label-caps" style={{ color: "var(--primary-text)", fontSize: "10px" }}>
                    Silent Promo Code Redeem (No Uses Consumed)
                  </span>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={silentPromoInput}
                      onChange={(e) => setSilentPromoInput(e.target.value.toUpperCase())}
                      placeholder="PROMO CODE…"
                      className="px-2.5 py-1.5 text-xs flex-1 font-mono uppercase"
                    />
                    <button
                      type="button"
                      disabled={silentBusy || !silentCardId || !silentPromoInput.trim()}
                      onClick={handleSilentPromo}
                      className="btn btn-primary text-xs px-3 py-1.5 shrink-0"
                      style={{ minHeight: "32px" }}
                    >
                      Redeem Silently
                    </button>
                  </div>
                </div>

                {/* Silent Voucher / Reward */}
                <div className="rounded-xl p-3 flex flex-col gap-2" style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.06)" }}>
                  <span className="label-caps" style={{ color: "var(--ok)", fontSize: "10px" }}>
                    Silent Voucher / Reward
                  </span>
                  <RewardSelector value={silentRewardSpec} onChange={setSilentRewardSpec} />
                  <button
                    type="button"
                    disabled={silentBusy || !silentCardId}
                    onClick={handleSilentReward}
                    className="btn text-xs px-3 py-1.5 self-start"
                    style={{ minHeight: "32px", background: "rgba(46, 125, 50, 0.14)", color: "var(--ok)", border: "1px solid rgba(46, 125, 50, 0.35)" }}
                  >
                    Grant Silently
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Search & Sort Bar */}
        <section className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by player name or card ID…"
              className="w-full px-4 py-2.5 text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold px-1.5 py-0.5 rounded cursor-pointer hover:text-text"
                style={{ color: "var(--muted)" }}
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="label-caps shrink-0" style={{ color: "var(--muted)" }}>
              Sort
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-3 py-2.5 text-sm font-semibold w-full sm:w-auto"
            >
              <option value="recent">Recent</option>
              <option value="coins">Coins (Highest)</option>
              <option value="tickets">Tickets (Highest)</option>
              <option value="name">Name (A-Z)</option>
              <option value="status">Status (Frozen first)</option>
            </select>
          </div>
        </section>

        {/* Results Counter */}
        <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
          <span className="font-mono">
            Showing {filteredCards.length} of {cards.length} cards
          </span>
          {search && <span className="font-mono">Filter: &ldquo;{search}&rdquo;</span>}
        </div>

        {/* Loading */}
        {loading && (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <div
              className="w-9 h-9 rounded-full border-2 border-t-transparent animate-spin"
              style={{ borderColor: "var(--primary-text)", borderTopColor: "transparent" }}
            />
            <span className="label-caps" style={{ color: "var(--muted)" }}>
              Loading Player Database…
            </span>
          </div>
        )}

        {/* Desktop Table View (md+) */}
        {!loading && filteredCards.length > 0 && (
          <div className="hidden md:block card overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr
                  className="border-b label-caps"
                  style={{ borderColor: "rgba(200, 150, 62, 0.08)", background: "var(--surface)", color: "var(--muted)" }}
                >
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Player Name</th>
                  <th className="px-4 py-3">Card ID</th>
                  <th className="px-4 py-3 text-right">Coins</th>
                  <th className="px-4 py-3 text-right">Tickets</th>
                  <th className="px-4 py-3">Last Activity</th>
                  <th className="px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedCards.map((c, idx) => {
                  const lastLog = c.recentLogs?.[0];
                  return (
                    <tr
                      key={c.id}
                      className="hover:bg-[var(--raised)]/45 transition-colors"
                      style={{
                        background: c.frozen
                          ? "rgba(192, 57, 43, 0.07)"
                          : idx % 2 === 0
                          ? "var(--surface)"
                          : "var(--surface)",
                        borderBottom: "1px solid rgba(200, 150, 62, 0.04)",
                      }}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          {c.frozen ? (
                            <span
                              className="label-caps px-2 py-0.5 rounded"
                              style={{
                                fontSize: "9px",
                                background: "rgba(192, 57, 43, 0.18)",
                                color: "var(--err)",
                                border: "1px solid rgba(192, 57, 43, 0.45)",
                              }}
                            >
                              Frozen
                            </span>
                          ) : c.name ? (
                            <span
                              className="label-caps px-2 py-0.5 rounded"
                              style={{
                                fontSize: "9px",
                                background: "rgba(46, 125, 50, 0.14)",
                                color: "var(--ok)",
                                border: "1px solid rgba(46, 125, 50, 0.35)",
                              }}
                            >
                              Active
                            </span>
                          ) : (
                            <span
                              className="label-caps px-2 py-0.5 rounded"
                              style={{
                                fontSize: "9px",
                                background: "rgba(200, 150, 62, 0.05)",
                                color: "var(--dim-text)",
                                border: "1px solid rgba(200, 150, 62, 0.1)",
                              }}
                            >
                              Blank
                            </span>
                          )}
                          {c.stealth && (
                            <span
                              className="label-caps px-1.5 py-0.5 rounded"
                              title="Stealth Admin Card: unlogged, excluded from leaderboards & analytics"
                              style={{
                                fontSize: "9px",
                                background: "rgba(139, 69, 19, 0.18)",
                                color: "var(--cocoa)",
                                border: "1px solid rgba(139, 69, 19, 0.45)",
                              }}
                            >
                              🕶️ Stealth
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold max-w-[220px]">
                        {renamingCardId === c.id ? (
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleRenameCard(c.id);
                                if (e.key === "Escape") { setRenamingCardId(null); setRenameValue(""); }
                              }}
                              autoFocus
                              placeholder="New name…"
                              className="px-2 py-1 text-xs rounded flex-1 min-w-0"
                              style={{ background: "var(--bg)", border: "1px solid var(--primary)", color: "var(--text)" }}
                            />
                            <button
                              type="button"
                              onClick={() => handleRenameCard(c.id)}
                              disabled={renameSaving || !renameValue.trim()}
                              className="btn text-[11px] px-2 py-1 shrink-0"
                              style={{ minHeight: "28px", background: "rgba(46, 125, 50, 0.14)", color: "var(--ok)", border: "1px solid rgba(46, 125, 50, 0.35)" }}
                            >
                              {renameSaving ? "…" : "Save"}
                            </button>
                            <button
                              type="button"
                              onClick={() => { setRenamingCardId(null); setRenameValue(""); }}
                              className="text-[11px] px-1.5 py-1 rounded cursor-pointer"
                              style={{ color: "var(--muted)" }}
                            >
                              ✕
                            </button>
                          </div>
                        ) : c.name ? (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-text truncate" title={c.name}>{c.name}</span>
                            {c.section && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0"
                                style={{ background: "rgba(245, 166, 35, 0.1)", color: "var(--primary-text)" }}
                              >
                                {c.section}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: "var(--dim-text)" }} className="italic font-normal">
                            (Unregistered)
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold" style={{ color: "var(--primary-text)" }}>
                        #{c.id.slice(0, 8).toUpperCase()}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold" style={{ color: "var(--coin-text)" }}>
                        {c.coins}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold" style={{ color: "var(--secondary-text)" }}>
                        {c.tickets}
                      </td>
                      <td className="px-4 py-3 text-xs" style={{ color: "var(--muted)", maxWidth: "220px" }}>
                        {lastLog ? (
                          <div className="truncate" title={lastLog.label}>
                            {lastLog.label}
                          </div>
                        ) : (
                          <span style={{ color: "var(--dim-text)" }}>No activity</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleStealth(c)}
                            disabled={actionLoadingId === c.id}
                            title={c.stealth ? "Disable Stealth Mode" : "Enable Stealth Mode (unlogged & hidden from leaderboards)"}
                            className="btn text-xs px-2.5 py-1"
                            style={{
                              minHeight: "32px",
                              background: c.stealth ? "rgba(139, 69, 19, 0.2)" : "rgba(200, 150, 62, 0.06)",
                              color: c.stealth ? "var(--cocoa)" : "var(--muted)",
                              border: c.stealth ? "1px solid rgba(139, 69, 19, 0.5)" : "1px solid rgba(200, 150, 62, 0.12)",
                            }}
                          >
                            {c.stealth ? "🕶️ On" : "🕶️"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSilentCardId(c.id);
                              setSilentPanelOpen(true);
                            }}
                            title="Open Silent Admin Actions for this card"
                            className="btn btn-secondary text-xs px-2.5 py-1"
                            style={{ minHeight: "32px" }}
                          >
                            ⚡
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingCardId(c.id);
                              setRenameValue(c.name || "");
                            }}
                            className="btn btn-secondary text-xs px-3.5 py-1.5"
                            style={{ minHeight: "32px" }}
                          >
                            ✏️ Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleFreeze(c)}
                            disabled={actionLoadingId === c.id}
                            className={`btn text-xs px-3 py-1 ${
                              c.frozen ? "btn-secondary" : "btn-danger"
                            }`}
                            style={{ minHeight: "32px" }}
                          >
                            {actionLoadingId === c.id ? "…" : c.frozen ? "Unfreeze" : "Freeze"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile Stacked Card View (<md) */}
        {!loading && filteredCards.length > 0 && (
          <div className="md:hidden flex flex-col gap-3">
            {paginatedCards.map((c) => {
              const lastLog = c.recentLogs?.[0];
              return (
                <div
                  key={c.id}
                  className="card-elevated p-4 flex flex-col gap-3"
                  style={{
                    borderLeft: c.frozen
                      ? "3px solid var(--err)"
                      : c.name
                      ? "3px solid var(--ok)"
                      : "3px solid var(--dim-text)",
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-arcade text-base text-text truncate">
                          {c.name || "Unregistered"}
                        </span>
                        {c.frozen && (
                          <span
                            className="label-caps px-1.5 py-0.5 rounded shrink-0"
                            style={{ fontSize: "9px", background: "rgba(192, 57, 43, 0.2)", color: "var(--err)" }}
                          >
                            FROZEN
                          </span>
                        )}
                        {c.stealth && (
                          <span
                            className="label-caps px-1.5 py-0.5 rounded shrink-0"
                            style={{ fontSize: "9px", background: "rgba(139, 69, 19, 0.2)", color: "var(--cocoa)" }}
                          >
                            🕶️ STEALTH
                          </span>
                        )}
                      </div>
                      <p className="font-mono text-xs mt-0.5" style={{ color: "var(--primary-text)" }}>
                        #{c.id.slice(0, 8).toUpperCase()}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleStealth(c)}
                        disabled={actionLoadingId === c.id}
                        className="btn text-xs px-2.5 py-1"
                        style={{
                          minHeight: "34px",
                          background: c.stealth ? "rgba(139, 69, 19, 0.2)" : "rgba(200, 150, 62, 0.06)",
                          color: c.stealth ? "var(--cocoa)" : "var(--muted)",
                          border: c.stealth ? "1px solid rgba(139, 69, 19, 0.5)" : "1px solid rgba(200, 150, 62, 0.12)",
                        }}
                      >
                        🕶️
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingCardId(renamingCardId === c.id ? null : c.id);
                          setRenameValue(c.name || "");
                        }}
                        className="btn btn-secondary text-xs px-2.5 py-1"
                        style={{ minHeight: "34px" }}
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFreeze(c)}
                        disabled={actionLoadingId === c.id}
                        className={`btn text-xs px-3 py-1 shrink-0 ${
                          c.frozen ? "btn-secondary" : "btn-danger"
                        }`}
                        style={{ minHeight: "34px" }}
                      >
                        {actionLoadingId === c.id ? "…" : c.frozen ? "Unfreeze" : "Freeze"}
                      </button>
                    </div>
                  </div>

                  {renamingCardId === c.id && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameCard(c.id);
                          if (e.key === "Escape") { setRenamingCardId(null); setRenameValue(""); }
                        }}
                        autoFocus
                        placeholder="New name…"
                        className="px-2 py-1 text-xs rounded flex-1 min-w-0"
                        style={{ background: "var(--bg)", border: "1px solid var(--primary)", color: "var(--text)" }}
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameCard(c.id)}
                        disabled={renameSaving || !renameValue.trim()}
                        className="btn text-[11px] px-2 py-1 shrink-0"
                        style={{ minHeight: "28px", background: "rgba(46, 125, 50, 0.14)", color: "var(--ok)", border: "1px solid rgba(46, 125, 50, 0.35)" }}
                      >
                        {renameSaving ? "…" : "Save"}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setRenamingCardId(null); setRenameValue(""); }}
                        className="text-[11px] px-1.5 py-1 rounded cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  <div
                    className="flex items-center justify-between gap-2 flex-wrap border-t pt-2.5"
                    style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}
                  >
                    <div className="flex gap-4">
                      <div className="font-mono text-sm font-bold" style={{ color: "var(--coin-text)" }}>
                        {c.coins} <span className="text-[10px] font-normal">coins</span>
                      </div>
                      <div className="font-mono text-sm font-bold" style={{ color: "var(--secondary-text)" }}>
                        {c.tickets} <span className="text-[10px] font-normal">tix</span>
                      </div>
                    </div>

                    {lastLog && (
                      <span className="text-[11px] truncate max-w-[140px]" style={{ color: "var(--muted)" }}>
                        {lastLog.label}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Controls */}
        {!loading && filteredCards.length > CARDS_PER_PAGE && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
              Showing {((safeCardPage - 1) * CARDS_PER_PAGE + 1).toLocaleString()}–
              {Math.min(safeCardPage * CARDS_PER_PAGE, filteredCards.length).toLocaleString()} of{" "}
              {filteredCards.length.toLocaleString()} cards
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCardPage((p) => Math.max(1, p - 1))}
                disabled={safeCardPage <= 1}
                className="btn btn-secondary text-xs px-3.5 py-1.5"
                style={{ minHeight: "34px" }}
              >
                ← Prev
              </button>
              <span className="font-mono text-xs text-text">
                Page {safeCardPage} / {totalCardPages}
              </span>
              <button
                type="button"
                onClick={() => setCardPage((p) => Math.min(totalCardPages, p + 1))}
                disabled={safeCardPage >= totalCardPages}
                className="btn btn-secondary text-xs px-3.5 py-1.5"
                style={{ minHeight: "34px" }}
              >
                Next →
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!loading && filteredCards.length === 0 && (
          <div className="card p-8 text-center flex flex-col items-center gap-2">
            <p className="font-arcade text-base text-text">No matching cards found</p>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Try searching for a different name or ID, or generate cards at the Card Generator.
            </p>
          </div>
        )}
          </>
        )}
      </main>
      </div>
    </HostLock>
  );
}



