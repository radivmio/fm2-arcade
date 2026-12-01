"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  getCard,
  chargePlay,
  adjustTickets,
  adjustCoins,
  subscribeEventBanner,
  subscribeBoothStatuses,
  setBoothStatus,
  BoothStatus,
  subscribeBoothQueues,
  setBoothQueue,
  BoothQueue,
  subscribeFlashBounty,
  tryClaimFlashBounty,
  consumeCardVoucher,
  computeDiscountedCost,
  CardVoucher,
  FlashBounty,
  ArcadeCard,
} from "@/lib/cards";
import { cardLookupFailureMessage, newRequestId } from "@/lib/cards";
import QrCameraScanner from "@/components/QrCameraScanner";
import HostLock from "@/components/HostLock";
import LiveBannerStrip from "@/components/LiveBannerStrip";
import gamesData from "@/data/games.json";
import { useCatalog } from "@/lib/useCatalog";
import {
  playTapSound,
  playTabSound,
  playScanSound,
  playChargeSound,
  playMinorWinSound,
  playGrandWinSound,
  playLossSound,
  isSoundEnabled,
  setSoundEnabled,
  hapticTap,
  hapticSuccess,
  hapticGrandWin,
  hapticError,
} from "@/lib/audio";

const DEFAULT_GAMES = gamesData.map((g) => ({
  id: g.id,
  label: g.name,
  color: g.color,
  cost: g.cost,
  description: g.description,
  rewards: g.rewards,
  multipliers: (g as { multipliers?: number[] }).multipliers ?? [1.5, 2, 3, 5, 10],
  oncePerCard: (g as { oncePerCard?: boolean }).oncePerCard ?? false,
}));

type OutcomeMode = "tiers" | "multiplier" | "custom";
type PlayStep = "game-select" | "scan" | "bet" | "outcome" | "done";
type PlayMode = "solo" | "group";

interface GroupPlayer {
  card: ArcadeCard;
  charged: boolean;
  wager?: number;
  chargedAmount?: number;
  awardedTickets?: number;
  awardedLabel?: string;
}

const BOOTH_STEPS: { key: PlayStep; label: string }[] = [
  { key: "game-select", label: "Cabinet" },
  { key: "scan", label: "Player" },
  { key: "bet", label: "Coin In" },
  { key: "outcome", label: "Score" },
  { key: "done", label: "Result" },
];

export default function BoothPage() {
  const { games: catalogGames } = useCatalog();
  const games = useMemo(
    () =>
      catalogGames.map((g) => ({
        id: g.id,
        label: g.name,
        color: g.color,
        cost: g.cost,
        description: g.description,
        rewards: g.rewards,
        multipliers: (g as { multipliers?: number[] }).multipliers ?? [1.5, 2, 3, 5, 10],
        oncePerCard: (g as { oncePerCard?: boolean }).oncePerCard ?? false,
      })),
    [catalogGames]
  );
  const [selectedGame, setSelectedGame] = useState(0);
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [bet, setBet] = useState(String(DEFAULT_GAMES[0]?.cost ?? "50"));
  const [loading, setLoading] = useState(false);
  // Synchronous in-flight guards. `loading` only becomes true on the next
  // render, so a fast double tap could otherwise start two money actions.
  const actionLockRef = useRef(false);
  const pendingChargeRef = useRef<{
    id: string;
    cardId: string;
    cost: number;
    gameId: string;
  } | null>(null);
  const pendingRefundRef = useRef<{ id: string; cardId: string; kind: string } | null>(null);
  const pendingRefundBatchRef = useRef<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [lastAction, setLastAction] = useState<{
    type: "charge" | "win";
    amount: number;
    prevCoins: number;
    prevTickets: number;
  } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isCustomBet, setIsCustomBet] = useState(false);

  const [playStep, setPlayStep] = useState<PlayStep>("game-select");
  const [chargedBet, setChargedBet] = useState<number | null>(null);
  const [outcomeResult, setOutcomeResult] = useState<{ tickets: number; label: string } | null>(null);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [outcomeMode, setOutcomeMode] = useState<OutcomeMode>("tiers");
  const [selectedMultiplier, setSelectedMultiplier] = useState<number | null>(2);
  const [isCustomMultiplier, setIsCustomMultiplier] = useState(false);
  const [customMultiplier, setCustomMultiplier] = useState("2.5");
  const [selectedTicketAmount, setSelectedTicketAmount] = useState<number | null>(30);
  const [isCustomTicket, setIsCustomTicket] = useState(false);
  const [customTicket, setCustomTicket] = useState("");
  const [soundOn, setSoundOn] = useState(true);
  const [boothLocked, setBoothLocked] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);
  const [happyHourMult, setHappyHourMult] = useState(1);
  const [eventPlayDiscount, setEventPlayDiscount] = useState(0);
  const [selectedPlayVoucherId, setSelectedPlayVoucherId] = useState<string | null>(null);
  const [selectedBoostVoucherId, setSelectedBoostVoucherId] = useState<string | null>(null);
  const [boothStatuses, setBoothStatuses] = useState<Record<string, BoothStatus>>({});
  const [boothQueues, setBoothQueues] = useState<Record<string, BoothQueue>>({});
  const [flashBounty, setFlashBounty] = useState<FlashBounty | null>(null);
  const [timerPreset, setTimerPreset] = useState(180);
  const [timerSeconds, setTimerSeconds] = useState(180);
  const [timerRunning, setTimerRunning] = useState(false);
  const [stationHistory, setStationHistory] = useState<{
    id: string;
    cardId: string;
    playerName: string;
    type: "charge" | "win";
    amount: number;
    label: string;
    time: string;
    undone?: boolean;
  }[]>([]);

  const [playMode, setPlayMode] = useState<PlayMode>("solo");
  const [groupPlayers, setGroupPlayers] = useState<GroupPlayer[]>([]);
  const scannedGroupIdsRef = useRef<Set<string>>(new Set());

  function pushStationHistory(
    targetCard: ArcadeCard,
    type: "charge" | "win",
    amount: number,
    label: string
  ) {
    setStationHistory((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        cardId: targetCard.id,
        playerName: targetCard.name || `#${targetCard.id.slice(0, 6).toUpperCase()}`,
        type,
        amount,
        label,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      },
      ...prev.slice(0, 4),
    ]);
  }

  async function handleUndoStationEntry(entryId: string) {
    const entry = stationHistory.find((e) => e.id === entryId);
    if (!entry || entry.undone) return;
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setLoading(true);
    const kind = `station-undo:${entry.id}`;
    const previous = pendingRefundRef.current;
    const requestId =
      previous && previous.cardId === entry.cardId && previous.kind === kind
        ? previous.id
        : newRequestId();
    pendingRefundRef.current = { id: requestId, cardId: entry.cardId, kind };
    try {
      if (entry.type === "charge") {
        const { newBalance } = await adjustCoins(entry.cardId, entry.amount, `Undo charge: ${entry.label}`, { requestId });
        if (card?.id === entry.cardId) {
          setCard((prev) => (prev ? { ...prev, coins: newBalance } : prev));
        }
        showToast(`Refunded +${entry.amount} coins to ${entry.playerName}.`, true);
      } else {
        const { newBalance } = await adjustTickets(entry.cardId, -entry.amount, `Undo outcome: ${entry.label}`, { requestId });
        if (card?.id === entry.cardId) {
          setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
        }
        showToast(`Reversed ${entry.amount} tickets from ${entry.playerName}.`, true);
      }
      pendingRefundRef.current = null;
      setStationHistory((prev) => prev.map((e) => (e.id === entryId ? { ...e, undone: true } : e)));
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Undo failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  useEffect(() => {
    const unsub = subscribeEventBanner((b) => {
      const m = b?.ticketMultiplier ?? 1;
      setHappyHourMult(m > 1 ? m : 1);
      setEventPlayDiscount(Math.max(0, Math.min(100, b?.playDiscountPercent ?? 0)));
    });
    const unsubBooths = subscribeBoothStatuses(setBoothStatuses);
    const unsubQueues = subscribeBoothQueues(setBoothQueues);
    const unsubBounty = subscribeFlashBounty(setFlashBounty);
    return () => {
      unsub();
      unsubBooths();
      unsubQueues();
      unsubBounty();
    };
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          playGrandWinSound();
          hapticGrandWin();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    setSoundOn(isSoundEnabled());
    try {
      const params = new URLSearchParams(window.location.search);
      const paramGame = params.get("game");
      const savedGame = localStorage.getItem("arcade_booth_selected_game");
      const savedLock = localStorage.getItem("arcade_booth_locked") === "true";
      const targetId = paramGame || savedGame;
      if (targetId) {
        const idx = games.findIndex((g) => g.id === targetId || g.label === targetId);
        if (idx >= 0) {
          const g = games[idx];
          setSelectedGame(idx);
          const savedBet = localStorage.getItem(`arcade_booth_last_bet_${g.id}`);
          setBet(savedBet && parseInt(savedBet, 10) > 0 ? savedBet : String(g.cost));
          setSelectedMultiplier(g.multipliers[1] ?? g.multipliers[0] ?? 2);
          setSelectedTicketAmount(g.rewards.grand || 30);
          if (paramGame) {
            localStorage.setItem("arcade_booth_selected_game", g.id);
          }
        }
      }
      const locked = paramGame ? true : savedLock;
      setBoothLocked(locked);
      if (locked) {
        setPlayStep("scan");
      }
    } catch {
      // Storage / URL unavailable
    }
  }, []);

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    if (!ok) hapticError();
    setTimeout(() => setToast(null), ok ? 3500 : 5000);
  }

  function handlePlayAgain() {
    playTapSound();
    hapticTap();
    setPlayStep("bet");
    setChargedBet(null);
    setOutcomeResult(null);
  }

  async function handleExpressRepeat() {
    if (!card || game.oncePerCard) return;
    if (actionLockRef.current) return;
    const cost = chargedBet && chargedBet > 0 ? chargedBet : parseInt(bet, 10) || game.cost;
    if (card.coins < cost) {
      const deficit = cost - card.coins;
      const pesosNeeded = Math.ceil(deficit / 50);
      showToast(`Short ${deficit} coins for repeat (₱${pesosNeeded} at Cashier).`, false);
      return;
    }
    actionLockRef.current = true;
    setLoading(true);
    const previous = pendingChargeRef.current;
    const requestId =
      previous &&
      previous.cardId === card.id &&
      previous.cost === cost &&
      previous.gameId === game.id
        ? previous.id
        : newRequestId();
    pendingChargeRef.current = { id: requestId, cardId: card.id, cost, gameId: game.id };
    try {
      const prevCoins = card.coins;
      const prevTickets = card.tickets;
      const { newBalance, passportBonus } = await chargePlay(
        card.id,
        cost,
        game.label,
        game.id,
        { requestId }
      );
      pendingChargeRef.current = null;
      try {
        localStorage.setItem(`arcade_booth_last_bet_${game.id}`, String(cost));
      } catch {}
      setCard((prev) =>
        prev
          ? {
              ...prev,
              coins: newBalance,
              tickets: prev.tickets + (passportBonus?.tickets ?? 0),
              playedGames: [...(prev.playedGames || []), game.id],
            }
          : prev
      );
      setLastAction({ type: "charge", amount: cost, prevCoins, prevTickets });
      pushStationHistory(card, "charge", cost, game.label);
      setChargedBet(cost);
      setOutcomeResult(null);
      setPlayStep("outcome");
      playChargeSound();
      hapticSuccess();
      showToast(`⚡ Repeat play! ${cost} coins charged.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Express charge failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  function handleNextPlayer(openScanner = false) {
    playTapSound();
    hapticTap();
    setCard(null);
    setCardId("");
    setPlayStep("scan");
    setChargedBet(null);
    setOutcomeResult(null);
    setLastAction(null);
    if (openScanner && !keepCameraOpen) {
      setIsCameraOpen(true);
    }
  }

  async function handleLookup(idToLookup?: string) {
    const target = (idToLookup || cardId).trim();
    if (!target) return;
    if (idToLookup) setCardId(idToLookup);
    setLoading(true);
    try {
      const found = await getCard(target);
      if (!found) {
        showToast(await cardLookupFailureMessage(target), false);
        if (playMode !== "group") setCard(null);
        return;
      }
      if (!found.name) {
        showToast("Unregistered card — send player to Cashier first.", false);
        if (playMode !== "group") setCard(null);
        return;
      }
      if (found.frozen) {
        showToast("This card has been FROZEN/LOST. Send to Host Admin.", false);
        if (playMode !== "group") setCard(null);
        return;
      }
      if (playMode === "group") {
        if (game.oncePerCard && found.playedGames?.includes(game.id)) {
          showToast(`⛔ ${found.name || "Player"} has already played ${game.label}! (One play limit)`, false);
          return;
        }
        if (scannedGroupIdsRef.current.has(found.id) || groupPlayers.some((p) => p.card.id === found.id)) {
          showToast(`${found.name || "Player"} is already in the group roster!`, false);
          return;
        }
        scannedGroupIdsRef.current.add(found.id);
        setGroupPlayers((prev) => {
          if (prev.some((p) => p.card.id === found.id)) return prev;
          return [
            ...prev,
            { card: found, charged: false, wager: parseInt(bet, 10) || game.cost },
          ];
        });
        setCardId("");
        playScanSound();
        hapticSuccess();
        showToast(`Added ${found.name || "Player"} to group roster! (${groupPlayers.length + 1} players)`, true);
        return;
      }

      if (game.oncePerCard && found.playedGames?.includes(game.id)) {
        showToast(`⛔ ${found.name || "Player"} has already played ${game.label}! (One play limit)`, false);
        setCard(null);
        return;
      }

      playScanSound();
      hapticSuccess();
      setCard(found);
      setCardId(found.id);
      setPlayStep("bet");
      setChargedBet(null);
      setOutcomeResult(null);
      setSelectedPlayVoucherId(null);
      setSelectedBoostVoucherId(null);
      showToast(`Card loaded for ${found.name || "Player"}.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Lookup failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleCharge() {
    if (!card) return;
    if (actionLockRef.current) return;
    const rawCost = parseInt(bet, 10);
    if (!rawCost || rawCost <= 0) return;

    if (game.oncePerCard && card.playedGames?.includes(game.id)) {
      showToast(`⛔ ${card.name || "Player"} has already played ${game.label}! (One play limit)`, false);
      return;
    }

    const cost = effectiveBet;
    actionLockRef.current = true;
    setLoading(true);
    // Reuse the previous request id when the last attempt for this exact play
    // failed, so a retry after a time-out can never charge the same play twice.
    const previous = pendingChargeRef.current;
    const requestId =
      previous &&
      previous.cardId === card.id &&
      previous.cost === cost &&
      previous.gameId === game.id
        ? previous.id
        : newRequestId();
    pendingChargeRef.current = { id: requestId, cardId: card.id, cost, gameId: game.id };
    try {
      const prevCoins = card.coins;
      const prevTickets = card.tickets;

      if (cost <= 0) {
        pendingChargeRef.current = null;
        let updatedVouchers = card.vouchers;
        if (activePlayVoucher) {
          updatedVouchers = await consumeCardVoucher(
            card.id,
            activePlayVoucher.id,
            `Used ${activePlayVoucher.label} at ${game.label}`
          );
        }
        setCard((prev) =>
          prev
            ? {
                ...prev,
                ...(updatedVouchers ? { vouchers: updatedVouchers } : {}),
              }
            : prev
        );
        setSelectedPlayVoucherId(null);
        setChargedBet(0);
        setPlayStep("outcome");
        playChargeSound();
        hapticSuccess();
        showToast(
          activePlayVoucher
            ? `🎟️ ${activePlayVoucher.label} applied! 0 coins charged.`
            : "🎉 Free Play Event active! 0 coins charged.",
          true
        );
        return;
      }

      const { newBalance, passportBonus, duplicate } = await chargePlay(
        card.id,
        cost,
        game.label,
        game.id,
        { requestId }
      );
      pendingChargeRef.current = null;
      let updatedVouchers = card.vouchers;
      if (activePlayVoucher) {
        updatedVouchers = await consumeCardVoucher(
          card.id,
          activePlayVoucher.id,
          `Used ${activePlayVoucher.label} at ${game.label}`
        );
      }
      try {
        localStorage.setItem(`arcade_booth_last_bet_${game.id}`, String(rawCost));
      } catch {}
      setCard((prev) =>
        prev
          ? {
              ...prev,
              coins: newBalance,
              tickets: prev.tickets + (passportBonus?.tickets ?? 0),
              playedGames: [...(prev.playedGames || []), game.id],
              ...(updatedVouchers ? { vouchers: updatedVouchers } : {}),
            }
          : prev
      );
      setSelectedPlayVoucherId(null);
      setLastAction({ type: "charge", amount: cost, prevCoins, prevTickets });
      pushStationHistory(card, "charge", cost, game.label);
      setChargedBet(cost);
      setPlayStep("outcome");
      playChargeSound();
      if (passportBonus) {
        hapticGrandWin();
        showToast(
          `🎓 ${passportBonus.label}! +${passportBonus.tickets} bonus tickets (${passportBonus.stamps}/${passportBonus.totalStamps} stamps)!`,
          true
        );
      } else if (duplicate) {
        hapticTap();
        showToast("Already charged — no second charge applied.", true);
      } else {
        hapticSuccess();
        showToast(`${cost} coins charged. Good luck!`, true);
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Charge failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleRefundAndBack() {
    if (!card || chargedBet === null || chargedBet <= 0) {
      setPlayStep("bet");
      setChargedBet(null);
      return;
    }
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setLoading(true);
    const previous = pendingRefundRef.current;
    const requestId =
      previous && previous.cardId === card.id && previous.kind === "refund-back"
        ? previous.id
        : newRequestId();
    pendingRefundRef.current = { id: requestId, cardId: card.id, kind: "refund-back" };
    try {
      const { newBalance } = await adjustCoins(card.id, chargedBet, `Cancelled play: ${game.label}`, { requestId });
      pendingRefundRef.current = null;
      setCard((prev) => (prev ? { ...prev, coins: newBalance } : prev));
      setPlayStep("bet");
      setChargedBet(null);
      setLastAction(null);
      showToast(`Play cancelled: Refunded ${chargedBet} coins.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Refund failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleOutcome(tickets: number, label: string) {
    if (!card) return;
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setLoading(true);
    try {
      const prevCoins = card.coins;
      const prevTickets = card.tickets;
      let boostedTickets = tickets > 0 && happyHourMult > 1 ? Math.round(tickets * happyHourMult) : tickets;
      const labelParts = [label];
      if (tickets > 0 && happyHourMult > 1) labelParts.push(`${happyHourMult}× Happy Hour`);

      let updatedVouchers = card.vouchers;
      if (tickets > 0 && activeBoostVoucher) {
        boostedTickets = Math.round(boostedTickets * activeBoostVoucher.value);
        labelParts.push(`${activeBoostVoucher.value}× Boost Voucher`);
        updatedVouchers = await consumeCardVoucher(
          card.id,
          activeBoostVoucher.id,
          `Used ${activeBoostVoucher.label} at ${game.label}`
        );
        setSelectedBoostVoucherId(null);
      }
      const finalLabel = labelParts.join(" · ");
      const { newBalance } = await adjustTickets(card.id, boostedTickets, `${game.label}: ${finalLabel}`);
      let finalTickets = newBalance;
      let bountyMsg = "";
      if (boostedTickets > 0) {
        try {
          const bRes = await tryClaimFlashBounty(card.id, game.id);
          if (bRes?.claimed) {
            finalTickets += bRes.bonusTickets;
            bountyMsg = ` ⚡ +${bRes.bonusTickets} tix / +${bRes.bonusCoins} coins${bRes.bonusVoucherLabel ? ` + ${bRes.bonusVoucherLabel}` : ""} BOUNTY!`;
          }
        } catch {
          // non-fatal
        }
      }
      setCard((prev) => (prev ? { ...prev, tickets: finalTickets, ...(updatedVouchers ? { vouchers: updatedVouchers } : {}) } : prev));
      setLastAction({ type: "win", amount: boostedTickets, prevCoins, prevTickets });
      if (boostedTickets > 0) {
        pushStationHistory(card, "win", boostedTickets, finalLabel);
      }
      setOutcomeResult({ tickets: boostedTickets, label: `${finalLabel}${bountyMsg}` });
      setPlayStep("done");

      if (boostedTickets >= (game.rewards.grand || 100)) {
        playGrandWinSound();
        hapticGrandWin();
      } else if (boostedTickets > 0) {
        playMinorWinSound();
        hapticSuccess();
      } else {
        playLossSound();
        hapticTap();
      }

      showToast(boostedTickets > 0 ? `Won ${boostedTickets} tickets! (${finalLabel})` : "No luck this time.", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Outcome update failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleUndo() {
    if (!card || !lastAction) return;
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setLoading(true);
    const kind = `undo:${lastAction.type}`;
    const previous = pendingRefundRef.current;
    const requestId =
      previous && previous.cardId === card.id && previous.kind === kind ? previous.id : newRequestId();
    pendingRefundRef.current = { id: requestId, cardId: card.id, kind };
    try {
      if (lastAction.type === "charge") {
        const { newBalance } = await adjustCoins(card.id, lastAction.amount, `Undo charge: ${game.label}`, { requestId });
        setCard((prev) => (prev ? { ...prev, coins: newBalance } : prev));
        setChargedBet(null);
        setPlayStep("bet");
        showToast(`Play refunded: +${lastAction.amount} coins. Balance: ${newBalance}.`, true);
      } else if (lastAction.type === "win") {
        const { newBalance } = await adjustTickets(card.id, -lastAction.amount, `Undo outcome: ${game.label}`, { requestId });
        setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
        setOutcomeResult(null);
        setPlayStep("outcome");
        showToast(`Outcome undone: -${lastAction.amount} tickets. Returned to outcome selection.`, true);
      }
      pendingRefundRef.current = null;
      setLastAction(null);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Undo failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  function handleRemoveGroupPlayer(id: string) {
    playTapSound();
    scannedGroupIdsRef.current.delete(id);
    setGroupPlayers((prev) => prev.filter((p) => p.card.id !== id));
  }

  function handleResetGroup() {
    playTapSound();
    scannedGroupIdsRef.current.clear();
    setGroupPlayers([]);
    setPlayStep("scan");
  }

  function handleGroupWagerChange(id: string, value: string) {
    const amount = parseInt(value, 10);
    setGroupPlayers((prev) =>
      prev.map((p) =>
        p.card.id === id ? { ...p, wager: Number.isFinite(amount) ? Math.max(0, amount) : 0 } : p
      )
    );
  }

  async function handleGroupCharge() {
    if (groupPlayers.length === 0) return;
    if (actionLockRef.current) return;
    const invalidPlayers = groupPlayers.filter((p) => !p.wager || p.wager <= 0);
    if (invalidPlayers.length > 0) {
      showToast(
        `Set a charge above 0 for ${invalidPlayers
          .map((p) => p.card.name || p.card.id.slice(0, 6))
          .join(", ")}.`,
        false
      );
      return;
    }

    const brokePlayers = groupPlayers.filter((p) => p.card.coins < (p.wager ?? 0));
    if (brokePlayers.length > 0) {
      const details = brokePlayers
        .map((p) => {
          const deficit = (p.wager ?? 0) - p.card.coins;
          const pesos = Math.ceil(deficit / 50);
          return `${p.card.name || p.card.id.slice(0, 6)} (-${deficit}c / ₱${pesos})`;
        })
        .join(", ");
      showToast(`Short on coins: ${details}. Send to Cashier.`, false);
      return;
    }

    actionLockRef.current = true;
    setLoading(true);
    let successCount = 0;
    let totalCharged = 0;
    let passportUnlockCount = 0;
    const updatedRoster: GroupPlayer[] = [];

    for (const player of groupPlayers) {
      const cost = player.wager ?? 0;
      try {
        const { newBalance, passportBonus } = await chargePlay(player.card.id, cost, game.label, game.id);
        if (passportBonus) passportUnlockCount++;
        updatedRoster.push({
          card: {
            ...player.card,
            coins: newBalance,
            tickets: player.card.tickets + (passportBonus?.tickets ?? 0),
            playedGames: [...(player.card.playedGames || []), game.id],
          },
          charged: true,
          wager: cost,
          chargedAmount: cost,
        });
        successCount++;
        totalCharged += cost;
      } catch (err) {
        console.error("Group charge error for", player.card.id, err);
        updatedRoster.push(player);
      }
    }

    setGroupPlayers(updatedRoster);
    setPlayStep("outcome");
    actionLockRef.current = false;
    setLoading(false);
    playChargeSound();
    if (passportUnlockCount > 0) {
      hapticGrandWin();
      showToast(
        `Charged ${totalCharged} coins to ${successCount} players · 🎓 ${passportUnlockCount} unlocked a Math Passport bonus!`,
        true
      );
    } else {
      hapticSuccess();
      showToast(`Charged ${totalCharged} coins to ${successCount} players. Game on!`, true);
    }
  }

  async function handleGroupRefundAll() {
    const refundable = groupPlayers.filter((p) => p.charged && (p.chargedAmount ?? 0) > 0);
    if (refundable.length === 0) return;
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setLoading(true);
    // One stable batch ID: a retried refund reuses each player's request ID, so
    // nobody can be refunded twice while the roster is being reconciled.
    const batch = pendingRefundBatchRef.current ?? newRequestId();
    pendingRefundBatchRef.current = batch;
    let totalRefunded = 0;
    const updatedRoster: GroupPlayer[] = [];

    for (const player of groupPlayers) {
      if (player.charged && (player.chargedAmount ?? 0) > 0) {
        const amount = player.chargedAmount ?? 0;
        try {
          const { newBalance } = await adjustCoins(
            player.card.id,
            amount,
            `Cancelled group play: ${game.label}`,
            { requestId: `${batch}:${player.card.id}` }
          );
          totalRefunded += amount;
          updatedRoster.push({
            card: { ...player.card, coins: newBalance },
            charged: false,
            wager: player.wager,
          });
        } catch {
          updatedRoster.push(player);
        }
      } else {
        updatedRoster.push(player);
      }
    }

    setGroupPlayers(updatedRoster);
    setPlayStep("bet");
    pendingRefundBatchRef.current = null;
    actionLockRef.current = false;
    setLoading(false);
    showToast(
      `Group play cancelled: Refunded ${totalRefunded} coins across ${refundable.length} players.`,
      true
    );
  }

  async function handleAwardGroupPlayer(playerId: string, tickets: number, label: string) {
    const player = groupPlayers.find((p) => p.card.id === playerId);
    if (!player) return;

    setLoading(true);
    try {
      const boostedTickets = tickets > 0 && happyHourMult > 1 ? Math.round(tickets * happyHourMult) : tickets;
      const finalLabel = tickets > 0 && happyHourMult > 1 ? `${label} (${happyHourMult}× Happy Hour)` : label;
      const { newBalance } = await adjustTickets(player.card.id, boostedTickets, `${game.label}: ${finalLabel}`);
      let finalTickets = newBalance;
      let bountyMsg = "";
      if (boostedTickets > 0) {
        try {
          const bRes = await tryClaimFlashBounty(player.card.id, game.id);
          if (bRes?.claimed) {
            finalTickets += bRes.bonusTickets;
            bountyMsg = ` ⚡ +${bRes.bonusTickets}t/+${bRes.bonusCoins}c BOUNTY!`;
          }
        } catch {
          // non-fatal
        }
      }
      setGroupPlayers((prev) =>
        prev.map((p) =>
          p.card.id === playerId
            ? {
                ...p,
                card: { ...p.card, tickets: finalTickets },
                awardedTickets: boostedTickets,
                awardedLabel: `${finalLabel}${bountyMsg}`,
              }
            : p
        )
      );

      if (boostedTickets >= (game.rewards.grand || 100)) {
        playGrandWinSound();
        hapticGrandWin();
      } else if (boostedTickets > 0) {
        playMinorWinSound();
        hapticSuccess();
      } else {
        playLossSound();
        hapticTap();
      }

      showToast(`Awarded ${boostedTickets} tickets to ${player.card.name || "Player"}! (${finalLabel})`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Awarding tickets failed", false);
    } finally {
      setLoading(false);
    }
  }

  const game = games[selectedGame];

  const matchingPlayVouchers: CardVoucher[] = (card?.vouchers ?? []).filter(
    (v) =>
      (v.type === "free_play" || v.type === "play_discount") &&
      (!v.gameId || v.gameId === "any" || v.gameId === game.id)
  );
  const matchingBoostVouchers: CardVoucher[] = (card?.vouchers ?? []).filter(
    (v) =>
      v.type === "ticket_boost" &&
      (!v.gameId || v.gameId === "any" || v.gameId === game.id)
  );
  const activePlayVoucher =
    matchingPlayVouchers.find((v) => v.id === selectedPlayVoucherId) ?? null;
  const activeBoostVoucher =
    matchingBoostVouchers.find((v) => v.id === selectedBoostVoucherId) ?? null;

  const rawBetNum = parseInt(bet, 10) || 0;
  const eventDiscountedBet =
    eventPlayDiscount > 0
      ? computeDiscountedCost(rawBetNum, { percent: eventPlayDiscount })
      : rawBetNum;
  const effectiveBet =
    activePlayVoucher?.type === "free_play"
      ? 0
      : activePlayVoucher?.type === "play_discount"
      ? computeDiscountedCost(
          eventDiscountedBet,
          activePlayVoucher.unit === "flat"
            ? { flat: activePlayVoucher.value }
            : { percent: activePlayVoucher.value }
        )
      : eventDiscountedBet;
  const currentBet =
    chargedBet !== null && chargedBet > 0
      ? chargedBet
      : parseInt(bet, 10) > 0
      ? parseInt(bet, 10)
      : game.cost;

  const activeMultiplier = isCustomMultiplier
    ? parseFloat(customMultiplier) || 0
    : selectedMultiplier || 0;
  const multiplierTickets = Math.max(0, Math.round(currentBet * activeMultiplier));

  const activeCustomTickets = isCustomTicket
    ? parseInt(customTicket, 10) || 0
    : selectedTicketAmount || 0;

  const stepIndex = BOOTH_STEPS.findIndex((s) => s.key === playStep);
  const currentStatus = boothStatuses[game.id] ?? "open";
  const hasFlashBounty =
    flashBounty?.active &&
    flashBounty.remainingClaims > 0 &&
    new Date(flashBounty.endsAtIso).getTime() > Date.now() &&
    (flashBounty.gameId === "any" || flashBounty.gameId === game.id);

  return (
    <HostLock screenTitle="Game Booth" screenKey="booth">
      <div
        className="min-h-dvh flex flex-col relative"
        style={{
          backgroundImage: `radial-gradient(ellipse 80% 40% at 50% 0%, ${game.color}22, transparent 70%)`,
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

        {/* Cabinet Header */}
        <header
          className="page-header sticky page-header-offset z-30 border-b backdrop-blur-md"
          style={{
            background: "rgba(253, 244, 227, 0.95)",
            borderColor: `${game.color}44`,
            minHeight: "var(--crew-h)",
          }}
        >
          <div className="header-row max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="btn btn-secondary header-back text-xs px-3.5 py-1.5"
              id="booth-back"
            >
              ← Hub
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: game.color, boxShadow: `0 0 10px ${game.color}` }}
              />
              <span className="font-arcade text-base sm:text-lg text-text truncate tracking-wide">
                ARCADE <span style={{ color: "var(--primary-text)" }}>CABINET</span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  setSoundEnabled(next);
                }}
                className="header-action label-caps px-3 py-1.5 rounded-lg transition-[transform,background-color,border-color,color,opacity] hover:opacity-90 active:scale-[0.96] flex items-center gap-1.5 cursor-pointer"
                style={{
                  background: soundOn ? "rgba(46, 125, 50, 0.14)" : "rgba(200, 150, 62, 0.04)",
                  border: `1px solid ${soundOn ? "rgba(46, 125, 50, 0.4)" : "rgba(200, 150, 62, 0.1)"}`,
                  color: soundOn ? "var(--ok)" : "var(--muted)",
                }}
                title={soundOn ? "Mute arcade sound effects" : "Enable arcade sound effects"}
              >
                <span>{soundOn ? "🔊" : "🔇"}</span>
                <span className="hidden sm:inline">{soundOn ? "On" : "Muted"}</span>
              </button>
              <span
                className="label-caps px-3 py-1.5 rounded-lg hidden sm:inline-block"
                style={{
                  fontSize: "11px",
                  background: "var(--surface)",
                  color: "var(--muted)",
                  border: "1px solid rgba(200, 150, 62, 0.1)",
                }}
              >
                #{selectedGame + 1}/{games.length}
              </span>
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-5 max-w-4xl w-full mx-auto gap-5 animate-panel-in">
          <LiveBannerStrip />

          {/* Cabinet LED Sequence Rail */}
          <div className="max-w-xl w-full mx-auto flex items-center justify-between gap-1.5 px-1">
            {BOOTH_STEPS.map((s, idx) => {
              const isComplete = idx < stepIndex;
              const isActive = idx === stepIndex;
              return (
                <div key={s.key} className="flex items-center flex-1 last:flex-none gap-1.5">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      className="w-6 h-6 sm:w-7 sm:h-7 rounded-md flex items-center justify-center font-mono text-[11px] font-bold transition-[background-color,border-color,color,box-shadow]"
                      style={{
                        background: isActive
                          ? game.color
                          : isComplete
                          ? "rgba(46, 125, 50, 0.18)"
                          : "var(--surface)",
                        border: `1px solid ${
                          isActive
                            ? game.color
                            : isComplete
                            ? "var(--ok)"
                            : "rgba(200, 150, 62, 0.12)"
                        }`,
                        color: isActive ? "var(--bg)" : isComplete ? "var(--ok)" : "var(--dim-text)",
                        boxShadow: isActive ? `0 0 14px -2px ${game.color}` : "none",
                      }}
                    >
                      {isComplete ? "✓" : idx + 1}
                    </div>
                    <span
                      className="label-caps hidden sm:inline"
                      style={{
                        fontSize: "9px",
                        color: isActive ? "var(--text)" : isComplete ? "var(--ok)" : "var(--dim-text)",
                      }}
                    >
                      {s.label}
                    </span>
                  </div>
                  {idx < BOOTH_STEPS.length - 1 && (
                    <div
                      className="h-0.5 flex-1 rounded-full"
                      style={{
                        background: isComplete ? "var(--ok)" : "rgba(200, 150, 62, 0.08)",
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Cabinet Marquee Bar (Steps 1–4) */}
          {playStep !== "game-select" && (
            <section
              className="rounded-2xl overflow-hidden shadow-xl"
              style={{
                background: "var(--surface)",
                border: `2px solid ${game.color}55`,
                boxShadow: `0 12px 30px -16px ${game.color}66`,
              }}
            >
              <div
                className="h-1.5 w-full"
                style={{ background: `linear-gradient(90deg, ${game.color}, var(--primary), ${game.color})` }}
                aria-hidden
              />
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-arcade text-sm sm:text-base text-text truncate">
                    {game.label}
                  </span>
                  <span
                    className="font-mono text-[11px] font-bold px-2 py-0.5 rounded shrink-0"
                    style={{
                      background: "var(--bg)",
                      color: "var(--coin-text)",
                      border: "1px solid rgba(245, 166, 35, 0.4)",
                    }}
                  >
                    {game.cost}c
                  </span>
                  {!boothLocked && playStep === "scan" && (
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setPlayStep("game-select");
                      }}
                      className="text-[11px] font-semibold px-2 py-0.5 rounded cursor-pointer active:scale-[0.96]"
                      style={{
                        background: "rgba(200, 150, 62, 0.06)",
                        color: "var(--muted)",
                        border: "1px solid rgba(200, 150, 62, 0.12)",
                      }}
                    >
                      Switch
                    </button>
                  )}
                  {boothLocked && (
                    <span className="text-[10px] font-mono" style={{ color: "var(--coin-text)" }}>
                      🔒
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {playMode === "solo" && card && (
                    <span
                      className="text-xs font-mono px-2.5 py-1 rounded-lg flex items-center gap-1.5"
                      style={{
                        background: "var(--bg)",
                        border: "1px solid rgba(200, 150, 62, 0.12)",
                        color: "var(--text)",
                      }}
                    >
                      <span>👤 {card.name || "Player"}</span>
                      <span style={{ color: "var(--coin-text)" }}>· {card.coins}c</span>
                    </span>
                  )}
                  {playMode === "group" && groupPlayers.length > 0 && (
                    <span
                      className="text-xs font-mono px-2.5 py-1 rounded-lg"
                      style={{
                        background: "rgba(46, 125, 50, 0.12)",
                        border: "1px solid rgba(46, 125, 50, 0.35)",
                        color: "var(--ok)",
                      }}
                    >
                      👥 {groupPlayers.length} Players
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setControlsOpen((o) => !o);
                    }}
                    className="text-xs font-mono px-2.5 py-1 rounded-lg cursor-pointer active:scale-[0.96] flex items-center gap-1.5"
                    style={{
                      background: controlsOpen ? "rgba(245, 166, 35, 0.15)" : "var(--bg)",
                      border: `1px solid ${controlsOpen ? "var(--primary)" : "rgba(200, 150, 62, 0.14)"}`,
                      color: timerRunning ? "var(--ok)" : "var(--primary)",
                    }}
                  >
                    <span>⏱️</span>
                    <span>
                      {String(Math.floor(timerSeconds / 60)).padStart(2, "0")}:
                      {String(timerSeconds % 60).padStart(2, "0")}
                    </span>
                    <span style={{ color: "var(--dim-text)" }}>·</span>
                    <span>
                      {currentStatus === "open" ? "🟢" : currentStatus === "busy" ? "🔥" : "⏸"}
                    </span>
                  </button>
                </div>
              </div>

              {controlsOpen && (
                <div
                  className="px-4 py-3 border-t flex flex-col gap-3 animate-panel-in"
                  style={{ borderColor: "rgba(200, 150, 62, 0.08)", background: "var(--bg)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Line Status
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "open" as BoothStatus, label: "🟢 Open", color: "var(--ok)", bg: "rgba(46, 125, 50, 0.16)", border: "rgba(46, 125, 50, 0.45)" },
                          { id: "busy" as BoothStatus, label: "🔥 Busy", color: "var(--coin-text)", bg: "rgba(245, 166, 35, 0.16)", border: "rgba(245, 166, 35, 0.45)" },
                          { id: "break" as BoothStatus, label: "⏸ Break", color: "var(--err)", bg: "rgba(183, 28, 28, 0.16)", border: "rgba(183, 28, 28, 0.45)" },
                        ]
                      ).map((opt) => {
                        const active = currentStatus === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void setBoothStatus(game.id, opt.id)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer active:scale-[0.96]"
                            style={{
                              background: active ? opt.bg : "var(--surface)",
                              color: active ? opt.color : "var(--dim-text)",
                              border: `1px solid ${active ? opt.border : "rgba(200, 150, 62, 0.08)"}`,
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      Queue Wait
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: "empty" as BoothQueue, label: "✨ No Line", color: "var(--ok)", bg: "rgba(46, 125, 50, 0.14)", border: "rgba(46, 125, 50, 0.4)" },
                          { id: "short" as BoothQueue, label: "👥 Short", color: "var(--coin-text)", bg: "rgba(245, 166, 35, 0.14)", border: "rgba(245, 166, 35, 0.4)" },
                          { id: "long" as BoothQueue, label: "⏳ Long", color: "var(--err)", bg: "rgba(183, 28, 28, 0.14)", border: "rgba(183, 28, 28, 0.4)" },
                        ]
                      ).map((opt) => {
                        const active = (boothQueues[game.id] ?? "empty") === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void setBoothQueue(game.id, opt.id)}
                            className="px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer active:scale-[0.96]"
                            style={{
                              background: active ? opt.bg : "var(--surface)",
                              color: active ? opt.color : "var(--dim-text)",
                              border: `1px solid ${active ? opt.border : "rgba(200, 150, 62, 0.08)"}`,
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--primary-text)" }}>
                      Round Timer
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[60, 120, 180].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => {
                            setTimerRunning(false);
                            setTimerPreset(sec);
                            setTimerSeconds(sec);
                          }}
                          className="px-2 py-0.5 rounded text-[11px] font-mono cursor-pointer active:scale-[0.96]"
                          style={{
                            background: timerPreset === sec ? "rgba(245, 166, 35, 0.14)" : "transparent",
                            border: `1px solid ${timerPreset === sec ? "rgba(245, 166, 35, 0.4)" : "rgba(200, 150, 62, 0.1)"}`,
                            color: timerPreset === sec ? "var(--primary)" : "var(--dim-text)",
                          }}
                        >
                          {sec / 60}m
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          if (timerSeconds === 0) setTimerSeconds(timerPreset);
                          setTimerRunning((r) => !r);
                        }}
                        className="px-2.5 py-0.5 rounded text-[11px] font-bold cursor-pointer active:scale-[0.96]"
                        style={{
                          background: timerRunning ? "rgba(245, 166, 35, 0.18)" : "rgba(46, 125, 50, 0.18)",
                          color: timerRunning ? "var(--coin)" : "var(--ok)",
                          border: `1px solid ${timerRunning ? "rgba(245, 166, 35, 0.45)" : "rgba(46, 125, 50, 0.45)"}`,
                        }}
                      >
                        {timerRunning ? "Pause" : "Start"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setTimerSeconds(timerPreset);
                        }}
                        className="px-2 py-0.5 rounded text-[11px] cursor-pointer active:scale-[0.96]"
                        style={{
                          background: "rgba(200, 150, 62, 0.05)",
                          color: "var(--muted)",
                          border: "1px solid rgba(200, 150, 62, 0.1)",
                        }}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {hasFlashBounty && flashBounty && (
            <div
              className="px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2"
              style={{
                background: "rgba(245, 166, 35, 0.14)",
                border: "1px solid rgba(245, 166, 35, 0.45)",
                color: "var(--coin-text)",
              }}
            >
              <span>
                ⚡ Flash Bounty Active: +{flashBounty.bonusTickets} tix / +{flashBounty.bonusCoins} coins
              </span>
              <span className="font-mono text-[11px]">{flashBounty.remainingClaims} left</span>
            </div>
          )}

          {/* STEP 0: CABINET SELECT */}
          {playStep === "game-select" && (
            <section
              className="rounded-2xl overflow-hidden shadow-2xl animate-panel-in"
              style={{
                background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                border: `2px solid ${game.color}55`,
              }}
            >
              <div
                className="px-5 py-3.5 flex items-center justify-between gap-2 border-b"
                style={{ background: "rgba(200, 150, 62, 0.03)", borderColor: "rgba(200, 150, 62, 0.08)" }}
              >
                <div>
                  <span className="label-caps" style={{ color: game.color }}>
                    Cabinet Select
                  </span>
                  <h2 className="font-arcade text-lg text-text">Choose Arcade Station</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    hapticTap();
                    const next = !boothLocked;
                    setBoothLocked(next);
                    try {
                      localStorage.setItem("arcade_booth_locked", next ? "true" : "false");
                      localStorage.setItem("arcade_booth_selected_game", game.id);
                    } catch {}
                  }}
                  className="label-caps px-3 py-1.5 rounded-lg transition-[transform,background-color,border-color,color] cursor-pointer active:scale-[0.96]"
                  style={{
                    fontSize: "10px",
                    background: boothLocked ? "rgba(245, 166, 35, 0.16)" : "rgba(200, 150, 62, 0.05)",
                    color: boothLocked ? "var(--coin)" : "var(--muted)",
                    border: `1px solid ${boothLocked ? "rgba(245, 166, 35, 0.45)" : "rgba(200, 150, 62, 0.1)"}`,
                  }}
                >
                  {boothLocked ? "🔒 Locked" : "🔓 Lock Cabinet"}
                </button>
              </div>

              <div className="p-5 flex flex-col gap-4">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {games.map((g, i) => {
                    const isDisabled = boothLocked && i !== selectedGame;
                    const active = i === selectedGame;
                    return (
                      <button
                        key={g.label}
                        id={`booth-game-${i + 1}`}
                        disabled={isDisabled}
                        onClick={() => {
                          if (boothLocked) return;
                          playTapSound();
                          hapticTap();
                          setSelectedGame(i);
                          setBet(String(g.cost));
                          setIsCustomBet(false);
                          setSelectedMultiplier(g.multipliers[1] ?? g.multipliers[0] ?? 2);
                          setIsCustomMultiplier(false);
                          setSelectedTicketAmount(g.rewards.grand || 30);
                          setIsCustomTicket(false);
                          try {
                            localStorage.setItem("arcade_booth_selected_game", g.id);
                          } catch {}
                        }}
                        className="rounded-xl overflow-hidden text-left cursor-pointer active:scale-[0.96] disabled:opacity-35 disabled:cursor-not-allowed transition-[transform,border-color,box-shadow]"
                        style={{
                          background: active ? `${g.color}1c` : "var(--bg)",
                          border: `1px solid ${active ? g.color : "rgba(200, 150, 62, 0.08)"}`,
                          borderBottom: `3px solid ${active ? g.color : "rgba(200, 150, 62, 0.05)"}`,
                          boxShadow: active ? `0 8px 20px -8px ${g.color}88` : "none",
                        }}
                      >
                        <div className="h-1.5 w-full" style={{ background: g.color }} />
                        <div className="p-3">
                          <span className="block truncate font-arcade text-xs text-text">
                            {g.label}
                          </span>
                          <span className="flex items-center justify-between gap-1 text-[10px] font-mono mt-1">
                            <span style={{ color: active ? g.color : "var(--dim-text)" }}>{g.cost}c</span>
                            {g.oncePerCard && (
                              <span
                                className="px-1 rounded font-bold"
                                style={{
                                  background: "rgba(192, 57, 43, 0.16)",
                                  color: "var(--secondary-text)",
                                }}
                              >
                                1×
                              </span>
                            )}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Selected Cabinet Marquee Card */}
                <div
                  className="p-4 rounded-xl flex flex-col gap-2"
                  style={{
                    background: "var(--bg)",
                    border: `1px solid ${game.color}44`,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-arcade text-base text-text">{game.label}</span>
                    <span className="font-mono text-xs font-bold" style={{ color: "var(--coin-text)" }}>
                      {game.cost} COINS
                    </span>
                  </div>
                  {game.description && (
                    <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                      {game.description}
                    </p>
                  )}
                  <div className="flex items-center gap-3 text-xs font-mono pt-1">
                    <span style={{ color: "var(--ok)" }}>Grand: {game.rewards.grand} tix</span>
                    <span style={{ color: "var(--dim-text)" }}>·</span>
                    <span style={{ color: "var(--primary-text)" }}>Minor: {game.rewards.minor} tix</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setPlayStep("scan");
                  }}
                  className="w-full rounded-xl py-4 font-arcade text-base font-bold cursor-pointer active:scale-[0.96] transition-[transform,filter]"
                  style={{
                    minHeight: "54px",
                    background: `linear-gradient(135deg, ${game.color}, var(--primary))`,
                    color: "var(--bg)",
                    borderBottom: "4px solid rgba(0,0,0,0.45)",
                  }}
                >
                  Power On {game.label} →
                </button>
              </div>
            </section>
          )}

          {/* STEP 1: SCAN PLAYER */}
          {playStep === "scan" && (
            <div className="flex flex-col gap-4 max-w-xl w-full mx-auto animate-panel-in">
              <div
                className="grid grid-cols-2 gap-1.5 p-1.5 rounded-xl"
                style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
              >
                <button
                  type="button"
                  onClick={() => {
                    playTabSound();
                    setPlayMode("solo");
                    setGroupPlayers([]);
                    scannedGroupIdsRef.current.clear();
                  }}
                  className="py-2.5 px-3 rounded-lg text-xs font-bold transition-[background-color,border-color,color] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.96]"
                  style={{
                    background: playMode === "solo" ? "rgba(245, 166, 35, 0.16)" : "transparent",
                    color: playMode === "solo" ? "var(--primary)" : "var(--muted)",
                    border: playMode === "solo" ? "1px solid rgba(245, 166, 35, 0.45)" : "1px solid transparent",
                  }}
                >
                  <span>🕹️ Solo Player</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playTabSound();
                    setPlayMode("group");
                    setCard(null);
                    scannedGroupIdsRef.current.clear();
                  }}
                  className="py-2.5 px-3 rounded-lg text-xs font-bold transition-[background-color,border-color,color] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.96]"
                  style={{
                    background: playMode === "group" ? "rgba(46, 125, 50, 0.16)" : "transparent",
                    color: playMode === "group" ? "var(--ok)" : "var(--muted)",
                    border: playMode === "group" ? "1px solid rgba(46, 125, 50, 0.45)" : "1px solid transparent",
                  }}
                >
                  <span>👥 Group Match</span>
                  {groupPlayers.length > 0 && (
                    <span
                      className="font-mono text-[10px] px-1.5 rounded-full font-bold"
                      style={{ background: "var(--ok)", color: "var(--bg)" }}
                    >
                      {groupPlayers.length}
                    </span>
                  )}
                </button>
              </div>

              <section
                className="rounded-2xl overflow-hidden shadow-2xl"
                style={{
                  background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                  border: `1px solid ${game.color}55`,
                }}
              >
                <div
                  className="px-5 py-3 flex items-center justify-between border-b"
                  style={{ background: `${game.color}14`, borderColor: `${game.color}33` }}
                >
                  <span className="label-caps" style={{ color: "var(--primary-text)" }}>
                    {playMode === "group" ? "Player Slot · Multi-Scan" : "Player Slot · Card Reader"}
                  </span>
                  {playMode === "solo" && (
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        hapticTap();
                        setKeepCameraOpen((v) => !v);
                        setIsCameraOpen(false);
                      }}
                      className="label-caps px-2.5 py-1 rounded transition-[transform,background-color,border-color,color] cursor-pointer active:scale-[0.96]"
                      style={{
                        fontSize: "9px",
                        background: keepCameraOpen ? "rgba(245, 166, 35, 0.2)" : "rgba(200, 150, 62, 0.05)",
                        color: keepCameraOpen ? "var(--primary)" : "var(--muted)",
                        border: `1px solid ${keepCameraOpen ? "var(--primary)" : "rgba(200, 150, 62, 0.12)"}`,
                      }}
                    >
                      {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
                    </button>
                  )}
                </div>

                <div className="p-5 flex flex-col gap-4">
                  {playMode === "solo" && keepCameraOpen ? (
                    <QrCameraScanner
                      isOpen={true}
                      inline={true}
                      continuous={true}
                      onClose={() => setKeepCameraOpen(false)}
                      onScan={(code) => {
                        if (card && card.id === code) return;
                        handleLookup(code);
                      }}
                      title="Booth — Always-On Scanner"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setIsCameraOpen(true);
                      }}
                      className="w-full rounded-xl py-4 px-5 font-arcade text-base font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.96]"
                      style={{
                        minHeight: "56px",
                        background: "linear-gradient(135deg, var(--primary) 0%, var(--primary) 100%)",
                        color: "var(--bg)",
                        borderBottom: "4px solid var(--primary)",
                      }}
                      id="booth-camera-btn"
                    >
                      <span>📷 {playMode === "group" ? "Scan Players (Continuous)" : "Scan Player Card QR"}</span>
                    </button>
                  )}

                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-px" style={{ background: "rgba(200, 150, 62, 0.08)" }} />
                    <span className="text-xs uppercase font-semibold" style={{ color: "var(--muted)" }}>
                      or enter ID
                    </span>
                    <div className="flex-1 h-px" style={{ background: "rgba(200, 150, 62, 0.08)" }} />
                  </div>

                  <div className="flex gap-2">
                    <input
                      id="booth-card-id"
                      type="text"
                      value={cardId}
                      onChange={(e) => setCardId(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleLookup()}
                      placeholder="Card ID / Scan result"
                      className="flex-1 min-w-0"
                    />
                    <button
                      onClick={() => handleLookup()}
                      disabled={loading || !cardId.trim()}
                      className="btn btn-secondary px-4 text-sm font-semibold shrink-0 active:scale-[0.96]"
                    >
                      {loading ? "…" : playMode === "group" ? "Add" : "Look Up"}
                    </button>
                  </div>

                  {playMode === "group" && (
                    <div className="flex flex-col gap-3 pt-2 border-t" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono uppercase font-bold" style={{ color: "var(--ok)" }}>
                          Roster ({groupPlayers.length} Players)
                        </span>
                        {groupPlayers.length > 0 && (
                          <button
                            type="button"
                            onClick={handleResetGroup}
                            className="text-xs font-semibold cursor-pointer"
                            style={{ color: "var(--err)" }}
                          >
                            Clear All
                          </button>
                        )}
                      </div>

                      {groupPlayers.length === 0 ? (
                        <p className="text-xs text-center py-4" style={{ color: "var(--muted)" }}>
                          Scan at least 1 player card to begin a group match.
                        </p>
                      ) : (
                        <>
                          <ul className="divide-y max-h-56 overflow-y-auto" style={{ borderColor: "rgba(200, 150, 62, 0.06)" }}>
                            {groupPlayers.map((p, idx) => (
                              <li key={p.card.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-text truncate">
                                  #{idx + 1} {p.card.name || "Player"}
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono font-bold" style={{ color: "var(--coin-text)" }}>
                                    {p.card.coins}c
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveGroupPlayer(p.card.id)}
                                    className="text-red-400 hover:text-red-300 px-1 cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                          <button
                            type="button"
                            onClick={() => {
                              playTapSound();
                              setPlayStep("bet");
                            }}
                            className="btn btn-primary w-full font-bold active:scale-[0.96]"
                            style={{ minHeight: "48px" }}
                          >
                            Proceed to Coin In ({groupPlayers.length} Players) →
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* STEP 2: COIN IN / BET */}
          {playStep === "bet" && (playMode === "group" ? groupPlayers.length > 0 : Boolean(card)) && (
            <section
              className="rounded-2xl overflow-hidden max-w-xl w-full mx-auto shadow-2xl animate-panel-in"
              style={{
                background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                border: `1px solid ${game.color}55`,
              }}
            >
              <div
                className="px-5 py-3 flex items-center justify-between gap-2 border-b"
                style={{ background: `${game.color}14`, borderColor: `${game.color}33` }}
              >
                <div>
                  <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                    Coin Slot · Entry Wager
                  </span>
                  <h2 className="font-arcade text-lg text-text">
                    {playMode === "group" ? `Charge ${groupPlayers.length} Players` : `Charge ${card?.name || "Player"}`}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setPlayStep("scan");
                  }}
                  className="btn btn-secondary text-xs px-3 active:scale-[0.96]"
                  style={{ minHeight: "34px" }}
                >
                  ← Back
                </button>
              </div>

              <div className="p-5 flex flex-col gap-4">
                {/* Tactile Push-Button Grid */}
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {[25, 50, 60, 75, 80, 100, 120, 150, 200, 250].map((amount) => {
                    const isActive = !isCustomBet && bet === String(amount);
                    return (
                      <button
                        key={amount}
                        id={`booth-bet-${amount}`}
                        onClick={() => {
                          playTapSound();
                          setIsCustomBet(false);
                          setBet(String(amount));
                          if (playMode === "group") {
                            setGroupPlayers((prev) => prev.map((p) => ({ ...p, wager: amount })));
                          }
                        }}
                        className="rounded-xl py-3 text-sm font-bold transition-[transform,background-color,border-color,color,box-shadow] cursor-pointer active:scale-[0.96]"
                        style={{
                          background: isActive ? `${game.color}28` : "var(--bg)",
                          border: `1px solid ${isActive ? game.color : "rgba(200, 150, 62, 0.1)"}`,
                          borderBottom: `4px solid ${isActive ? game.color : "var(--bg)"}`,
                          boxShadow: isActive ? `0 6px 16px -6px ${game.color}` : "none",
                          color: isActive ? "var(--text)" : "var(--muted)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {amount}
                      </button>
                    );
                  })}
                </div>

                <button
                  id="booth-bet-custom-toggle"
                  onClick={() => {
                    playTapSound();
                    setIsCustomBet(!isCustomBet);
                    if (!isCustomBet) setBet("");
                  }}
                  className="rounded-lg py-2 text-xs font-semibold cursor-pointer active:scale-[0.96]"
                  style={{
                    background: isCustomBet ? `${game.color}18` : "transparent",
                    border: `1px solid ${isCustomBet ? game.color : "rgba(200, 150, 62, 0.1)"}`,
                    color: isCustomBet ? game.color : "var(--muted)",
                  }}
                >
                  {isCustomBet ? "✦ Custom Amount" : "Custom Amount…"}
                </button>

                {isCustomBet && (
                  <input
                    id="booth-bet-custom"
                    type="number"
                    min={1}
                    value={bet}
                    onChange={(e) => {
                      const next = e.target.value;
                      setBet(next);
                      if (playMode === "group") {
                        const amount = parseInt(next, 10);
                        if (Number.isFinite(amount) && amount > 0) {
                          setGroupPlayers((prev) => prev.map((p) => ({ ...p, wager: amount })));
                        }
                      }
                    }}
                    placeholder="Enter custom amount"
                    className="w-full"
                    style={{ borderColor: game.color }}
                    autoFocus
                  />
                )}

                {playMode === "solo" && card && (
                  <>
                    {/* Active Event Play Discount or Card Vouchers */}
                    {(eventPlayDiscount > 0 || matchingPlayVouchers.length > 0) && (
                      <div
                        className="p-3 rounded-xl flex flex-col gap-2"
                        style={{ background: "rgba(245, 166, 35, 0.06)", border: "1px solid rgba(245, 166, 35, 0.25)" }}
                      >
                        {eventPlayDiscount > 0 && (
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold" style={{ color: "var(--coin-text)" }}>
                              🏷️ Live Event Discount Active
                            </span>
                            <span className="font-mono font-bold" style={{ color: "var(--ok)" }}>
                              {eventPlayDiscount === 100 ? "FREE PLAY (100% OFF)" : `${eventPlayDiscount}% OFF`}
                            </span>
                          </div>
                        )}
                        {matchingPlayVouchers.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            <span className="label-caps" style={{ fontSize: "9px", color: "var(--primary-text)" }}>
                              🎟️ Player Vouchers ({matchingPlayVouchers.length}) — Tap to Apply
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {matchingPlayVouchers.map((v) => {
                                const selected = selectedPlayVoucherId === v.id;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() => {
                                      playTapSound();
                                      setSelectedPlayVoucherId(selected ? null : v.id);
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-[transform,background-color,border-color,color]"
                                    style={{
                                      background: selected ? "var(--primary)" : "var(--bg)",
                                      color: selected ? "var(--bg)" : "var(--primary)",
                                      border: `1px solid ${selected ? "var(--primary)" : "rgba(245, 166, 35, 0.4)"}`,
                                    }}
                                  >
                                    {selected ? "✓ " : ""}{v.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      className="p-3.5 rounded-xl flex items-center justify-between gap-3"
                      style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                    >
                      <div>
                        <span className="label-caps block" style={{ fontSize: "9px", color: "var(--muted)" }}>
                          Inserting
                        </span>
                        <div className="flex items-baseline gap-1.5">
                          <span className="font-mono font-bold text-3xl leading-none" style={{ color: effectiveBet === 0 ? "var(--ok)" : "var(--coin)" }}>
                            {effectiveBet}
                          </span>
                          {effectiveBet !== rawBetNum && rawBetNum > 0 && (
                            <span className="text-xs font-mono line-through" style={{ color: "var(--dim-text)" }}>
                              {rawBetNum}
                            </span>
                          )}
                          <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>COINS</span>
                        </div>
                      </div>
                      <button
                        id="booth-charge-btn"
                        onClick={handleCharge}
                        disabled={
                          loading ||
                          !bet ||
                          rawBetNum <= 0 ||
                          card.coins < effectiveBet ||
                          (game.oncePerCard && card.playedGames?.includes(game.id))
                        }
                        className="rounded-xl px-6 py-3 font-arcade text-sm font-bold shrink-0 cursor-pointer active:scale-[0.96] disabled:opacity-45"
                        style={{
                          minHeight: "50px",
                          background: effectiveBet === 0
                            ? "linear-gradient(135deg, var(--ok) 0%, var(--ok) 100%)"
                            : "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                          color: "var(--bg)",
                          borderBottom: effectiveBet === 0 ? "4px solid var(--ok)" : "4px solid var(--muted)",
                        }}
                      >
                        {loading ? "Charging…" : effectiveBet === 0 ? "Use Free Play →" : "Insert Coins →"}
                      </button>
                    </div>

                    {bet && rawBetNum > 0 && card.coins < effectiveBet && (() => {
                      const deficit = effectiveBet - card.coins;
                      const pesosNeeded = Math.ceil(deficit / 50);
                      return (
                        <p className="text-xs font-semibold" style={{ color: "var(--err)" }}>
                          ⚠ Short {deficit} coins (needs {effectiveBet}, has {card.coins}) — top up ₱{pesosNeeded} at Cashier.
                        </p>
                      );
                    })()}

                    <div className="pt-2 border-t flex justify-end" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                      <button
                        type="button"
                        id="booth-free-play-btn"
                        onClick={() => {
                          playTapSound();
                          setChargedBet(0);
                          setPlayStep("outcome");
                          showToast("Free play initiated. No coins charged.", true);
                        }}
                        className="text-xs font-semibold hover:underline cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        Skip Charge (Free / Promo Play) →
                      </button>
                    </div>
                  </>
                )}

                {playMode === "group" && (
                  <>
                    <div
                      className="p-3 rounded-xl flex flex-col gap-2"
                      style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="label-caps" style={{ fontSize: "9px", color: "var(--coin-text)" }}>
                          Per-Player Charges
                        </span>
                        <span className="font-mono font-bold text-sm" style={{ color: "var(--primary-text)" }}>
                          Total {groupPlayers.reduce((sum, p) => sum + (p.wager ?? 0), 0)} coins
                        </span>
                      </div>
                      <p className="text-[11px]" style={{ color: "var(--muted)" }}>
                        Presets above set everyone; edit an amount to charge that player differently.
                      </p>
                      <ul className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-1">
                        {groupPlayers.map((p) => {
                          const wager = p.wager ?? 0;
                          const short = wager > 0 && p.card.coins < wager;
                          return (
                            <li key={p.card.id} className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-text truncate">
                                  {p.card.name || "Player"}
                                </p>
                                <p
                                  className="text-[11px] font-mono"
                                  style={{ color: short ? "var(--err)" : "var(--muted)" }}
                                >
                                  {p.card.coins}c available{short ? ` · short ${wager - p.card.coins}c` : ""}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <input
                                  type="number"
                                  min={1}
                                  value={wager || ""}
                                  onChange={(e) => handleGroupWagerChange(p.card.id, e.target.value)}
                                  aria-label={`Charge for ${p.card.name || "player"}`}
                                  className="w-20 text-right font-mono font-bold"
                                  style={{ borderColor: short ? "var(--err)" : game.color }}
                                />
                                <span className="text-[11px] font-mono" style={{ color: "var(--muted)" }}>
                                  c
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={handleGroupCharge}
                      disabled={loading || groupPlayers.some((p) => !p.wager || p.wager <= 0 || p.card.coins < p.wager)}
                      className="w-full rounded-xl py-3.5 font-arcade text-base font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.96] disabled:opacity-45"
                      style={{
                        background: "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                        color: "var(--bg)",
                        borderBottom: "4px solid var(--muted)",
                      }}
                    >
                      <span>⚡ Charge {groupPlayers.length} Players</span>
                    </button>
                  </>
                )}
              </div>
            </section>
          )}

          {/* STEP 3: OUTCOME (SOLO) */}
          {playStep === "outcome" && playMode === "solo" && card && (
            <section
              className="rounded-2xl overflow-hidden max-w-xl w-full mx-auto shadow-2xl animate-panel-in"
              style={{
                background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                border: "1px solid rgba(245, 166, 35, 0.4)",
              }}
            >
              <div
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b"
                style={{ background: "rgba(245, 166, 35, 0.09)", borderColor: "rgba(245, 166, 35, 0.25)" }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full animate-pulse shrink-0" style={{ background: "var(--ok)" }} />
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate text-text">
                      LIVE ROUND · {game.label}
                    </p>
                    <p className="text-xs font-mono" style={{ color: "var(--coin-text)" }}>
                      Wager: {chargedBet ?? 0} coins
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  id="booth-cancel-play-btn"
                  onClick={handleRefundAndBack}
                  disabled={loading}
                  className="text-xs px-2.5 py-1 rounded font-semibold shrink-0 cursor-pointer active:scale-[0.96]"
                  style={{
                    background: "rgba(183, 28, 28, 0.15)",
                    border: "1px solid var(--err)",
                    color: "var(--err)",
                  }}
                >
                  ↩ Refund &amp; Cancel
                </button>
              </div>

              <div className="p-5 flex flex-col gap-4">
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl" style={{ background: "var(--bg)" }}>
                  {(
                    [
                      { id: "tiers", label: "🏆 Tiers" },
                      { id: "multiplier", label: "✖️ Multiplier" },
                      { id: "custom", label: "🎟️ Pick Amount" },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      id={`outcome-tab-${t.id}`}
                      onClick={() => {
                        playTabSound();
                        setOutcomeMode(t.id);
                      }}
                      className="py-2 px-2 text-xs font-bold rounded-lg transition-[background-color,color] text-center cursor-pointer active:scale-[0.96]"
                      style={{
                        background: outcomeMode === t.id ? "var(--surface-2)" : "transparent",
                        color: outcomeMode === t.id ? "var(--text)" : "var(--muted)",
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {matchingBoostVouchers.length > 0 && (
                  <div
                    className="p-2.5 rounded-xl flex flex-col gap-1.5"
                    style={{ background: "rgba(192, 57, 43, 0.08)", border: "1px solid rgba(192, 57, 43, 0.3)" }}
                  >
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--secondary-text)" }}>
                      ⚡ Ticket Boost Vouchers — Tap to Apply to Next Win
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {matchingBoostVouchers.map((v) => {
                        const selected = selectedBoostVoucherId === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => {
                              playTapSound();
                              setSelectedBoostVoucherId(selected ? null : v.id);
                            }}
                            className="px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-[transform,background-color,border-color,color]"
                            style={{
                              background: selected ? "var(--secondary)" : "var(--bg)",
                              color: selected ? "var(--bg)" : "var(--secondary)",
                              border: `1px solid ${selected ? "var(--secondary)" : "rgba(192, 57, 43, 0.4)"}`,
                            }}
                          >
                            {selected ? "✓ " : ""}{v.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {outcomeMode === "tiers" && (
                  <div className="flex flex-col gap-2.5">
                    <button
                      id="booth-outcome-grand"
                      onClick={() => handleOutcome(game.rewards.grand, "Grand Prize")}
                      disabled={loading}
                      className="rounded-xl flex items-center justify-between px-5 font-bold cursor-pointer active:scale-[0.96]"
                      style={{
                        background: "linear-gradient(135deg, var(--ok) 0%, var(--ok) 100%)",
                        color: "var(--bg)",
                        borderBottom: "4px solid var(--ok)",
                        minHeight: "58px",
                      }}
                    >
                      <span>🎉 Grand Prize</span>
                      <span className="text-base font-arcade">+{game.rewards.grand} Tickets</span>
                    </button>
                    <button
                      id="booth-outcome-minor"
                      onClick={() => handleOutcome(game.rewards.minor, "Minor Prize")}
                      disabled={loading}
                      className="rounded-xl flex items-center justify-between px-5 font-bold cursor-pointer active:scale-[0.96]"
                      style={{
                        background: "var(--bg)",
                        border: "2px solid var(--ok)",
                        borderBottom: "4px solid var(--ok)",
                        color: "var(--ok)",
                        minHeight: "58px",
                      }}
                    >
                      <span>⭐ Minor Prize</span>
                      <span className="text-base font-arcade">+{game.rewards.minor} Tickets</span>
                    </button>
                  </div>
                )}

                {outcomeMode === "multiplier" && (
                  <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between text-xs px-1">
                      <span style={{ color: "var(--muted)" }}>
                        Bet: <strong className="font-mono text-sm" style={{ color: "var(--coin-text)" }}>{currentBet} coins</strong>
                      </span>
                      <span style={{ color: "var(--muted)" }}>
                        Return: <strong className="font-mono text-sm" style={{ color: "var(--ticket)" }}>{multiplierTickets} tickets</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {game.multipliers.map((m) => {
                        const isSelected = !isCustomMultiplier && selectedMultiplier === m;
                        const payout = Math.round(currentBet * m);
                        return (
                          <button
                            key={m}
                            type="button"
                            id={`booth-mult-${m}`}
                            onClick={() => {
                              playTapSound();
                              setIsCustomMultiplier(false);
                              setSelectedMultiplier(m);
                            }}
                            className="rounded-xl py-2.5 px-1 flex flex-col items-center justify-center cursor-pointer active:scale-[0.96]"
                            style={{
                              background: isSelected ? "rgba(46, 125, 50, 0.18)" : "var(--bg)",
                              border: `1px solid ${isSelected ? "var(--ok)" : "rgba(200, 150, 62, 0.1)"}`,
                              borderBottom: `3px solid ${isSelected ? "var(--ok)" : "var(--bg)"}`,
                              color: isSelected ? "var(--ok)" : "var(--text)",
                            }}
                          >
                            <span className="font-bold text-sm leading-tight">{m}x</span>
                            <span
                              className="font-mono leading-tight mt-0.5"
                              style={{ fontSize: "10px", color: isSelected ? "var(--ok)" : "var(--muted)" }}
                            >
                              +{payout}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      id="booth-custom-mult-toggle"
                      onClick={() => {
                        playTapSound();
                        setIsCustomMultiplier(!isCustomMultiplier);
                        if (!isCustomMultiplier && !customMultiplier) setCustomMultiplier("2.5");
                      }}
                      className="rounded-lg py-2 text-xs font-semibold cursor-pointer active:scale-[0.96]"
                      style={{
                        background: isCustomMultiplier ? "rgba(46, 125, 50, 0.14)" : "transparent",
                        border: `1px solid ${isCustomMultiplier ? "var(--ok)" : "rgba(200, 150, 62, 0.1)"}`,
                        color: isCustomMultiplier ? "var(--ok)" : "var(--muted)",
                      }}
                    >
                      {isCustomMultiplier ? "✦ Custom Multiplier" : "Custom Multiplier…"}
                    </button>

                    {isCustomMultiplier && (
                      <div className="flex items-center gap-2">
                        <input
                          id="booth-custom-mult-input"
                          type="number"
                          step="0.1"
                          min="0.1"
                          placeholder="e.g. 2.5"
                          value={customMultiplier}
                          onChange={(e) => setCustomMultiplier(e.target.value)}
                          className="flex-1 min-w-0 rounded px-3 py-2 text-sm outline-none font-mono"
                          style={{ background: "var(--bg)", border: "1px solid var(--ok)", color: "var(--text)" }}
                          autoFocus
                        />
                        <div className="flex items-baseline gap-1 shrink-0 font-mono text-sm">
                          <span style={{ color: "var(--muted)" }}>=</span>
                          <span className="font-bold text-base" style={{ color: "var(--ticket)" }}>
                            {multiplierTickets}
                          </span>
                          <span className="text-xs" style={{ color: "var(--muted)" }}>tix</span>
                        </div>
                      </div>
                    )}

                    <button
                      id="booth-award-multiplier-btn"
                      onClick={() => handleOutcome(multiplierTickets, `${activeMultiplier}x Multiplier`)}
                      disabled={loading || multiplierTickets <= 0}
                      className="rounded-xl flex items-center justify-between px-5 font-bold cursor-pointer active:scale-[0.96]"
                      style={{
                        background: "linear-gradient(135deg, var(--ok) 0%, var(--ok) 100%)",
                        color: "var(--bg)",
                        borderBottom: "4px solid var(--ok)",
                        minHeight: "56px",
                      }}
                    >
                      <span>🎉 Award Multiplier Win</span>
                      <span className="text-base font-arcade">+{multiplierTickets} Tickets</span>
                    </button>
                  </div>
                )}

                {outcomeMode === "custom" && (
                  <div className="flex flex-col gap-3">
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {[20, 30, 50, 75, 100, 150, 200, 250, 300, 500].map((amt) => {
                        const isSelected = !isCustomTicket && selectedTicketAmount === amt;
                        return (
                          <button
                            key={amt}
                            type="button"
                            id={`booth-ticket-amt-${amt}`}
                            onClick={() => {
                              playTapSound();
                              setIsCustomTicket(false);
                              setSelectedTicketAmount(amt);
                            }}
                            className="rounded-xl py-2.5 text-sm font-bold cursor-pointer active:scale-[0.96]"
                            style={{
                              background: isSelected ? "rgba(192, 57, 43, 0.18)" : "var(--bg)",
                              border: `1px solid ${isSelected ? "var(--ticket)" : "rgba(200, 150, 62, 0.1)"}`,
                              borderBottom: `3px solid ${isSelected ? "var(--ticket)" : "var(--bg)"}`,
                              color: isSelected ? "var(--ticket)" : "var(--muted)",
                              fontFamily: "var(--font-mono)",
                            }}
                          >
                            {amt}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      id="booth-custom-ticket-toggle"
                      onClick={() => {
                        playTapSound();
                        setIsCustomTicket(!isCustomTicket);
                        if (!isCustomTicket) setCustomTicket("");
                      }}
                      className="rounded-lg py-2 text-xs font-semibold cursor-pointer active:scale-[0.96]"
                      style={{
                        background: isCustomTicket ? "rgba(192, 57, 43, 0.14)" : "transparent",
                        border: `1px solid ${isCustomTicket ? "var(--ticket)" : "rgba(200, 150, 62, 0.1)"}`,
                        color: isCustomTicket ? "var(--ticket)" : "var(--muted)",
                      }}
                    >
                      {isCustomTicket ? "✦ Custom Amount" : "Custom Amount…"}
                    </button>

                    {isCustomTicket && (
                      <input
                        id="booth-custom-ticket-input"
                        type="number"
                        min="1"
                        placeholder="Enter ticket amount"
                        value={customTicket}
                        onChange={(e) => setCustomTicket(e.target.value)}
                        className="w-full rounded px-4 py-3 text-base outline-none font-mono"
                        style={{ background: "var(--bg)", border: "1px solid var(--ticket)", color: "var(--text)" }}
                        autoFocus
                      />
                    )}

                    <button
                      id="booth-award-custom-btn"
                      onClick={() => handleOutcome(activeCustomTickets, "Custom Prize")}
                      disabled={loading || activeCustomTickets <= 0}
                      className="rounded-xl flex items-center justify-between px-5 font-bold cursor-pointer active:scale-[0.96]"
                      style={{
                        background: "linear-gradient(135deg, var(--ticket) 0%, var(--ticket) 100%)",
                        color: "var(--text)",
                        borderBottom: "4px solid var(--ticket)",
                        minHeight: "56px",
                      }}
                    >
                      <span>🎁 Award Tickets</span>
                      <span className="text-base font-arcade">+{activeCustomTickets} Tickets</span>
                    </button>
                  </div>
                )}

                <button
                  id="booth-outcome-loss"
                  onClick={() => handleOutcome(game.rewards.loss, "Loss")}
                  disabled={loading}
                  className="rounded-xl flex items-center justify-center font-semibold cursor-pointer active:scale-[0.96]"
                  style={{
                    background: "var(--bg)",
                    border: "1px solid var(--border)",
                    borderBottom: "3px solid var(--bg)",
                    color: "var(--muted)",
                    minHeight: "48px",
                  }}
                >
                  No luck this time ({game.rewards.loss} tickets)
                </button>
              </div>
            </section>
          )}

          {/* STEP 3: OUTCOME (GROUP) */}
          {playStep === "outcome" && playMode === "group" && (
            <section
              className="rounded-2xl p-5 flex flex-col gap-4 max-w-2xl w-full mx-auto animate-panel-in"
              style={{
                background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                border: "1px solid rgba(46, 125, 50, 0.4)",
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="label-caps" style={{ color: "var(--ok)" }}>
                    Scoreboard · Group Payouts
                  </span>
                  <h3 className="font-arcade text-lg text-text mt-0.5">
                    Distribute Round Payouts
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={handleGroupRefundAll}
                  disabled={loading}
                  className="text-xs font-bold px-2.5 py-1.5 rounded shrink-0 cursor-pointer active:scale-[0.96]"
                  style={{ background: "rgba(183, 28, 28, 0.15)", color: "var(--err)", border: "1px solid var(--err)" }}
                >
                  ↩ Refund All
                </button>
              </div>

              <div className="flex flex-col gap-2.5 max-h-96 overflow-y-auto pr-1">
                {groupPlayers.map((p) => {
                  const wager = p.chargedAmount ?? p.wager ?? (parseInt(bet, 10) || game.cost);
                  const awarded = p.awardedTickets !== undefined;

                  return (
                    <div
                      key={p.card.id}
                      className="p-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      style={{
                        background: awarded ? "rgba(46, 125, 50, 0.08)" : "var(--bg)",
                        border: `1px solid ${awarded ? "rgba(46, 125, 50, 0.4)" : "rgba(200, 150, 62, 0.08)"}`,
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          <span className="font-bold text-sm truncate text-text">
                            {p.card.name || "Player"}
                          </span>
                          {awarded && (
                            <span
                              className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded shrink-0"
                              style={{ background: "var(--ok)", color: "var(--bg)" }}
                            >
                              ✓ {p.awardedLabel} (+{p.awardedTickets} tix)
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-xs" style={{ color: "var(--ticket)" }}>
                          Balance: {p.card.tickets} tickets
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          disabled={loading || awarded}
                          onClick={() =>
                            handleAwardGroupPlayer(
                              p.card.id,
                              Math.round(wager * (game.multipliers[game.multipliers.length - 1] ?? 2.0)),
                              "1st Place (Grand)"
                            )
                          }
                          className="text-xs px-2.5 py-1.5 rounded-lg font-bold cursor-pointer active:scale-[0.96] disabled:opacity-40"
                          style={{
                            background: "rgba(245, 166, 35, 0.2)",
                            border: "1px solid var(--coin)",
                            color: "var(--coin-text)",
                          }}
                        >
                          🥇 1st ({Math.round(wager * (game.multipliers[game.multipliers.length - 1] ?? 2.0))}🎟️)
                        </button>
                        <button
                          type="button"
                          disabled={loading || awarded}
                          onClick={() =>
                            handleAwardGroupPlayer(
                              p.card.id,
                              Math.round(wager * (game.multipliers[1] ?? 0.5)),
                              "2nd Place"
                            )
                          }
                          className="text-xs px-2.5 py-1.5 rounded-lg font-bold cursor-pointer active:scale-[0.96] disabled:opacity-40"
                          style={{
                            background: "rgba(245, 166, 35, 0.14)",
                            border: "1px solid var(--primary)",
                            color: "var(--primary-text)",
                          }}
                        >
                          🥈 2nd ({Math.round(wager * (game.multipliers[1] ?? 0.5))}🎟️)
                        </button>
                        <button
                          type="button"
                          disabled={loading || awarded}
                          onClick={() => handleAwardGroupPlayer(p.card.id, 0, "Eliminated / Loss")}
                          className="text-xs px-2.5 py-1.5 rounded-lg font-bold cursor-pointer active:scale-[0.96] disabled:opacity-40"
                          style={{
                            background: "var(--surface)",
                            border: "1px solid var(--border)",
                            color: "var(--muted)",
                          }}
                        >
                          💀 0🎟️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setPlayStep("done");
                }}
                disabled={loading}
                className="btn btn-primary w-full py-3 text-sm font-bold active:scale-[0.96]"
              >
                ✓ Finish Group Round →
              </button>
            </section>
          )}

          {/* STEP 4: SCOREBOARD DONE (SOLO) */}
          {playStep === "done" && playMode === "solo" && card && outcomeResult && (
            <section
              className="rounded-2xl overflow-hidden max-w-md w-full mx-auto shadow-2xl animate-panel-in"
              style={{
                background: "var(--surface)",
                border: `2px solid ${outcomeResult.tickets > 0 ? "rgba(46, 125, 50, 0.55)" : "rgba(200, 150, 62, 0.14)"}`,
              }}
            >
              <div
                className="px-6 py-5 text-center border-b"
                style={{
                  background: outcomeResult.tickets > 0
                    ? "radial-gradient(circle at top, rgba(46, 125, 50, 0.18), transparent 75%)"
                    : "rgba(200, 150, 62, 0.02)",
                  borderColor: "rgba(200, 150, 62, 0.08)",
                }}
              >
                <span
                  className="label-caps px-3 py-1 rounded-full inline-block mb-2"
                  style={{
                    background: outcomeResult.tickets > 0 ? "rgba(46, 125, 50, 0.16)" : "rgba(200, 150, 62, 0.06)",
                    color: outcomeResult.tickets > 0 ? "var(--ok)" : "var(--muted)",
                    border: `1px solid ${outcomeResult.tickets > 0 ? "rgba(46, 125, 50, 0.4)" : "rgba(200, 150, 62, 0.1)"}`,
                  }}
                >
                  {outcomeResult.tickets > 0 ? "★ HIGH SCORE WIN ★" : "ROUND OVER"}
                </span>
                <h2 className="text-xl font-arcade text-text">{outcomeResult.label}</h2>
                <p
                  className="font-mono font-bold text-4xl mt-2"
                  style={{ color: outcomeResult.tickets > 0 ? "var(--ticket)" : "var(--muted)" }}
                >
                  {outcomeResult.tickets > 0 ? `+${outcomeResult.tickets} TIX` : "0 TIX"}
                </p>
              </div>

              <div className="p-5 flex flex-col gap-4">
                <div
                  className="p-3.5 rounded-xl flex flex-col gap-2 text-xs"
                  style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                >
                  <div className="flex items-center justify-between">
                    <span style={{ color: "var(--muted)" }}>Wagered</span>
                    <span className="font-mono font-bold" style={{ color: "var(--coin-text)" }}>
                      {chargedBet ?? 0} coins
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span style={{ color: "var(--muted)" }}>Remaining Balance</span>
                    <div className="flex items-center gap-3 font-mono font-bold">
                      <span style={{ color: "var(--coin-text)" }}>{card.coins}c</span>
                      <span style={{ color: "var(--ticket)" }}>{card.tickets} tix</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  {!game.oncePerCard && (chargedBet ?? (parseInt(bet, 10) || 0)) > 0 && (
                    <button
                      type="button"
                      id="booth-express-repeat-btn"
                      onClick={handleExpressRepeat}
                      disabled={loading || card.coins < (chargedBet ?? (parseInt(bet, 10) || game.cost))}
                      className="w-full rounded-xl py-3.5 font-arcade text-sm font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.96] disabled:opacity-45"
                      style={{
                        background: "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                        color: "var(--bg)",
                        borderBottom: "4px solid var(--muted)",
                      }}
                    >
                      <span>⚡ Repeat &amp; Charge ({chargedBet ?? (parseInt(bet, 10) || game.cost)}c)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    id="booth-play-again-btn"
                    onClick={handlePlayAgain}
                    className="btn btn-primary w-full py-3 text-sm font-bold active:scale-[0.96]"
                  >
                    🎮 Change Bet &amp; Play Again
                  </button>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      id="booth-scan-next-btn"
                      onClick={() => handleNextPlayer(true)}
                      className="btn btn-coin w-full py-3 text-sm font-bold active:scale-[0.96]"
                    >
                      📷 Scan Next Player
                    </button>
                    <button
                      type="button"
                      id="booth-next-player-btn"
                      onClick={() => handleNextPlayer(false)}
                      className="btn btn-secondary w-full py-3 text-sm font-semibold active:scale-[0.96]"
                    >
                      👤 Finish &amp; Clear
                    </button>
                  </div>
                </div>

                {lastAction && (
                  <div className="pt-2 border-t flex items-center justify-between" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                    <span className="text-xs" style={{ color: "var(--muted)" }}>
                      Mistake on this round?
                    </span>
                    <button
                      type="button"
                      id="booth-undo-done-btn"
                      onClick={handleUndo}
                      disabled={loading}
                      className="text-xs font-bold px-3 py-1.5 rounded cursor-pointer active:scale-[0.96]"
                      style={{
                        background: "rgba(183, 28, 28, 0.15)",
                        border: "1px solid var(--err)",
                        color: "var(--err)",
                      }}
                    >
                      ↩ Undo Outcome
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* STEP 4: DONE (GROUP) */}
          {playStep === "done" && playMode === "group" && (
            <section
              className="rounded-2xl p-6 flex flex-col gap-4 max-w-lg w-full mx-auto animate-panel-in"
              style={{
                background: "var(--surface)",
                border: "2px solid rgba(46, 125, 50, 0.45)",
              }}
            >
              <div className="text-center">
                <span className="label-caps" style={{ color: "var(--ok)" }}>
                  ✓ Group Match Complete
                </span>
                <h2 className="font-arcade text-xl text-text mt-1">
                  {game.label} Results
                </h2>
              </div>

              <ul className="divide-y" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                {groupPlayers.map((p) => (
                  <li key={p.card.id} className="py-2.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-text">{p.card.name || "Player"}</span>
                    <span className="font-mono font-bold" style={{ color: "var(--ticket)" }}>
                      {p.awardedTickets !== undefined ? `+${p.awardedTickets} tix` : "No payout"}
                    </span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={handleResetGroup}
                className="btn btn-primary w-full py-3.5 font-bold active:scale-[0.96]"
              >
                👥 Queue Next Group Match
              </button>
            </section>
          )}

          {/* Collapsible Station Recent History */}
          {stationHistory.length > 0 && (
            <section className="card p-3.5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setHistoryOpen((o) => !o);
                }}
                className="w-full flex items-center justify-between text-xs font-semibold cursor-pointer"
                style={{ color: "var(--muted)" }}
              >
                <span className="label-caps">
                  📜 Station Recent History ({stationHistory.length})
                </span>
                <span>{historyOpen ? "▲ Hide" : "▼ Show"}</span>
              </button>

              {historyOpen && (
                <ul className="divide-y pt-2 border-t" style={{ borderColor: "var(--border)" }}>
                  {stationHistory.map((item) => (
                    <li key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0 flex items-center gap-2">
                        <span
                          className="font-mono font-bold px-1.5 py-0.5 rounded text-[10px] shrink-0"
                          style={{
                            background: item.type === "charge" ? "rgba(245, 166, 35, 0.14)" : "rgba(46, 125, 50, 0.14)",
                            color: item.type === "charge" ? "var(--coin)" : "var(--ok)",
                          }}
                        >
                          {item.type === "charge" ? `-${item.amount}c` : `+${item.amount}tix`}
                        </span>
                        <span className={`font-semibold truncate ${item.undone ? "line-through opacity-50" : "text-text"}`}>
                          {item.playerName}
                        </span>
                        <span className="truncate hidden sm:inline" style={{ color: "var(--dim-text)" }}>
                          {item.label} · {item.time}
                        </span>
                      </div>
                      {item.undone ? (
                        <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--dim-text)" }}>
                          Undone
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleUndoStationEntry(item.id)}
                          className="btn btn-secondary text-[11px] px-2.5 py-1 shrink-0 active:scale-[0.96]"
                          style={{ minHeight: "28px" }}
                        >
                          ↩ Undo
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </main>

        <QrCameraScanner
          isOpen={isCameraOpen}
          onClose={() => setIsCameraOpen(false)}
          onScan={(code) => handleLookup(code)}
          title={playMode === "group" ? "Queue Group Cards" : "Booth — Scan Player Card"}
          continuous={playMode === "group"}
        />
      </div>
    </HostLock>
  );
}



