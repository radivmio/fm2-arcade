"use client";

import { useState, useEffect, useRef } from "react";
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
  FlashBounty,
  ArcadeCard,
} from "@/lib/cards";
import QrCameraScanner from "@/components/QrCameraScanner";
import HostLock from "@/components/HostLock";
import LiveBannerStrip from "@/components/LiveBannerStrip";
import gamesData from "@/data/games.json";
import {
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

const games = gamesData.map((g) => ({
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
type PlayStep = "charge" | "outcome" | "done";
type PlayMode = "solo" | "group";

interface GroupPlayer {
  card: ArcadeCard;
  charged: boolean;
  awardedTickets?: number;
  awardedLabel?: string;
}

export default function BoothPage() {
  const [selectedGame, setSelectedGame] = useState(0);
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [bet, setBet] = useState(String(games[0]?.cost ?? "50"));
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [lastAction, setLastAction] = useState<{
    type: "charge" | "win";
    amount: number;
    prevCoins: number;
    prevTickets: number;
  } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isCustomBet, setIsCustomBet] = useState(false);

  // Step state: charge -> outcome -> done
  const [playStep, setPlayStep] = useState<PlayStep>("charge");
  const [chargedBet, setChargedBet] = useState<number | null>(null);
  const [outcomeResult, setOutcomeResult] = useState<{ tickets: number; label: string } | null>(null);

  // Outcome / Rewards states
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
    setLoading(true);
    try {
      if (entry.type === "charge") {
        const { newBalance } = await adjustCoins(entry.cardId, entry.amount, `Undo charge: ${entry.label}`);
        if (card?.id === entry.cardId) {
          setCard((prev) => (prev ? { ...prev, coins: newBalance } : prev));
        }
        showToast(`Refunded +${entry.amount} coins to ${entry.playerName}.`, true);
      } else {
        const { newBalance } = await adjustTickets(entry.cardId, -entry.amount, `Undo outcome: ${entry.label}`);
        if (card?.id === entry.cardId) {
          setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
        }
        showToast(`Reversed ${entry.amount} tickets from ${entry.playerName}.`, true);
      }
      setStationHistory((prev) => prev.map((e) => (e.id === entryId ? { ...e, undone: true } : e)));
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Undo failed", false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const unsub = subscribeEventBanner((b) => {
      const m = b?.ticketMultiplier ?? 1;
      setHappyHourMult(m > 1 ? m : 1);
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

  // Group Mode States
  const [playMode, setPlayMode] = useState<PlayMode>("solo");
  const [groupPlayers, setGroupPlayers] = useState<GroupPlayer[]>([]);
  const [groupStep, setGroupStep] = useState<PlayStep>("charge");
  const [groupChargedCost, setGroupChargedCost] = useState<number | null>(null);

  // Set of scanned IDs in current group session to prevent race conditions during continuous scan
  const scannedGroupIdsRef = useRef<Set<string>>(new Set());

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
      setBoothLocked(paramGame ? true : savedLock);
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
    hapticTap();
    setPlayStep("charge");
    setChargedBet(null);
    setOutcomeResult(null);
  }

  async function handleExpressRepeat() {
    if (!card || game.oncePerCard) return;
    const cost = chargedBet && chargedBet > 0 ? chargedBet : parseInt(bet, 10) || game.cost;
    if (card.coins < cost) {
      const deficit = cost - card.coins;
      const pesosNeeded = Math.ceil(deficit / 50);
      showToast(`Short ${deficit} coins for repeat (₱${pesosNeeded} at Cashier).`, false);
      return;
    }
    setLoading(true);
    try {
      const prevCoins = card.coins;
      const prevTickets = card.tickets;
      const { newBalance, passportBonus } = await chargePlay(card.id, cost, game.label, game.id);
      try {
        localStorage.setItem(`arcade_booth_last_bet_${game.id}`, String(cost));
      } catch {}
      setCard((prev) => (prev ? {
        ...prev,
        coins: newBalance,
        tickets: prev.tickets + (passportBonus?.tickets ?? 0),
        playedGames: [...(prev.playedGames || []), game.id],
      } : prev));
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
      setLoading(false);
    }
  }

  function handleNextPlayer(openScanner = false) {
    hapticTap();
    setCard(null);
    setCardId("");
    setPlayStep("charge");
    setChargedBet(null);
    setOutcomeResult(null);
    setLastAction(null);
    if (openScanner) {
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
        showToast("Card not found. Check the QR and scan again.", false);
        setCard(null);
        return;
      }
      if (found.name === null) {
        showToast("Unregistered card — send player to Cashier first.", false);
        setCard(null);
        return;
      }
      if (found.frozen) {
        showToast("This card has been FROZEN/LOST. Send to Host Admin.", false);
        if (playMode !== "group") setCard(null);
        return;
      }
      if (playMode === "group") {
        // Check if game is once per card and player already played
        if (game.oncePerCard && found.playedGames?.includes(game.id)) {
          showToast(`⛔ ${found.name || "Player"} has already played ${game.label}! (One play limit)`, false);
          return;
        }
        // Group Mode: Check if already added (sync check via ref to prevent race conditions during rapid camera scans)
        if (scannedGroupIdsRef.current.has(found.id) || groupPlayers.some((p) => p.card.id === found.id)) {
          showToast(`${found.name || "Player"} is already in the group roster!`, false);
          return;
        }
        scannedGroupIdsRef.current.add(found.id);
        setGroupPlayers((prev) => {
          if (prev.some((p) => p.card.id === found.id)) return prev;
          return [...prev, { card: found, charged: false }];
        });
        setCardId("");
        showToast(`Added ${found.name || "Player"} to group roster! (${groupPlayers.length + 1} players)`, true);
        return;
      }

      if (game.oncePerCard && found.playedGames?.includes(game.id)) {
        showToast(`⛔ ${found.name || "Player"} has already played ${game.label}! (One play limit)`, false);
        setCard(null);
        return;
      }

      setCard(found);
      setPlayStep("charge");
      setChargedBet(null);
      setOutcomeResult(null);
      showToast(`Card loaded for ${found.name || "Player"}.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Lookup failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleCharge() {
    if (!card) return;
    const cost = parseInt(bet, 10);
    if (!cost || cost <= 0) return;

    if (game.oncePerCard && card.playedGames?.includes(game.id)) {
      showToast(`⛔ ${card.name || "Player"} has already played ${game.label}! (One play limit)`, false);
      return;
    }

    setLoading(true);
    try {
      const prevCoins = card.coins;
      const prevTickets = card.tickets;
      const { newBalance, passportBonus } = await chargePlay(card.id, cost, game.label, game.id);
      try {
        localStorage.setItem(`arcade_booth_last_bet_${game.id}`, String(cost));
      } catch {}
      setCard((prev) => (prev ? {
        ...prev,
        coins: newBalance,
        tickets: prev.tickets + (passportBonus?.tickets ?? 0),
        playedGames: [...(prev.playedGames || []), game.id]
      } : prev));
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
      } else {
        hapticSuccess();
        showToast(`${cost} coins charged. Good luck!`, true);
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Charge failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleRefundAndBack() {
    if (!card || chargedBet === null || chargedBet <= 0) {
      setPlayStep("charge");
      setChargedBet(null);
      return;
    }
    setLoading(true);
    try {
      const { newBalance } = await adjustCoins(card.id, chargedBet, `Cancelled play: ${game.label}`);
      setCard((prev) => (prev ? { ...prev, coins: newBalance } : prev));
      setPlayStep("charge");
      setChargedBet(null);
      setLastAction(null);
      showToast(`Play cancelled: Refunded ${chargedBet} coins.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Refund failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleOutcome(tickets: number, label: string) {
    if (!card) return;
    setLoading(true);
    try {
      const prevCoins = card.coins;
      const prevTickets = card.tickets;
      const boostedTickets = tickets > 0 && happyHourMult > 1 ? Math.round(tickets * happyHourMult) : tickets;
      const finalLabel = tickets > 0 && happyHourMult > 1 ? `${label} (${happyHourMult}× Happy Hour)` : label;
      const { newBalance } = await adjustTickets(card.id, boostedTickets, `${game.label}: ${finalLabel}`);
      let finalTickets = newBalance;
      let bountyMsg = "";
      if (boostedTickets > 0) {
        try {
          const bRes = await tryClaimFlashBounty(card.id, game.id);
          if (bRes?.claimed) {
            finalTickets += bRes.bonusTickets;
            bountyMsg = ` ⚡ +${bRes.bonusTickets} tix / +${bRes.bonusCoins} coins BOUNTY!`;
          }
        } catch {
          // non-fatal
        }
      }
      setCard((prev) => (prev ? { ...prev, tickets: finalTickets } : prev));
      setLastAction({ type: "win", amount: boostedTickets, prevCoins, prevTickets });
      if (boostedTickets > 0) {
        pushStationHistory(card, "win", boostedTickets, finalLabel);
      }
      setOutcomeResult({ tickets: boostedTickets, label: `${finalLabel}${bountyMsg}` });
      setPlayStep("done");

      // Audio & haptic feedback based on win tier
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
      setLoading(false);
    }
  }

  async function handleUndo() {
    if (!card || !lastAction) return;
    setLoading(true);
    try {
      if (lastAction.type === "charge") {
        const { newBalance } = await adjustCoins(card.id, lastAction.amount, `Undo charge: ${game.label}`);
        setCard((prev) => (prev ? { ...prev, coins: newBalance } : prev));
        setChargedBet(null);
        setPlayStep("charge");
        showToast(`Play refunded: +${lastAction.amount} coins. Balance: ${newBalance}.`, true);
      } else if (lastAction.type === "win") {
        const { newBalance } = await adjustTickets(card.id, -lastAction.amount, `Undo outcome: ${game.label}`);
        setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
        setOutcomeResult(null);
        setPlayStep("outcome");
        showToast(`Outcome undone: -${lastAction.amount} tickets. Returned to outcome selection.`, true);
      }
      setLastAction(null);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Undo failed", false);
    } finally {
      setLoading(false);
    }
  }

  // ── Group Mode Operations ──────────────────────────────────────────
  function handleRemoveGroupPlayer(id: string) {
    scannedGroupIdsRef.current.delete(id);
    setGroupPlayers((prev) => prev.filter((p) => p.card.id !== id));
  }

  function handleResetGroup() {
    scannedGroupIdsRef.current.clear();
    setGroupPlayers([]);
    setGroupStep("charge");
    setGroupChargedCost(null);
  }

  async function handleGroupCharge() {
    if (groupPlayers.length === 0) return;
    const cost = parseInt(bet, 10);
    if (!cost || cost <= 0) return;

    // Check if anyone has insufficient coins
    const brokePlayers = groupPlayers.filter((p) => p.card.coins < cost);
    if (brokePlayers.length > 0) {
      const details = brokePlayers
        .map((p) => {
          const deficit = cost - p.card.coins;
          const pesos = Math.ceil(deficit / 50);
          return `${p.card.name || p.card.id.slice(0, 6)} (-${deficit}c / ₱${pesos})`;
        })
        .join(", ");
      showToast(`Short on coins: ${details}. Send to Cashier.`, false);
      return;
    }

    setLoading(true);
    let successCount = 0;
    let passportUnlockCount = 0;
    const updatedRoster: GroupPlayer[] = [];

    for (const player of groupPlayers) {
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
        });
        successCount++;
      } catch (err) {
        console.error("Group charge error for", player.card.id, err);
        updatedRoster.push(player);
      }
    }

    setGroupPlayers(updatedRoster);
    setGroupChargedCost(cost);
    setGroupStep("outcome");
    setLoading(false);
    playChargeSound();
    if (passportUnlockCount > 0) {
      hapticGrandWin();
      showToast(
        `Charged ${cost} coins to ${successCount} players · 🎓 ${passportUnlockCount} unlocked a Math Passport bonus!`,
        true
      );
    } else {
      hapticSuccess();
      showToast(`Charged ${cost} coins to ${successCount} players. Game on!`, true);
    }
  }

  async function handleGroupRefundAll() {
    if (!groupChargedCost || groupChargedCost <= 0) return;
    setLoading(true);
    const updatedRoster: GroupPlayer[] = [];

    for (const player of groupPlayers) {
      if (player.charged) {
        try {
          const { newBalance } = await adjustCoins(
            player.card.id,
            groupChargedCost,
            `Cancelled group play: ${game.label}`
          );
          updatedRoster.push({
            card: { ...player.card, coins: newBalance },
            charged: false,
          });
        } catch {
          updatedRoster.push(player);
        }
      } else {
        updatedRoster.push(player);
      }
    }

    setGroupPlayers(updatedRoster);
    setGroupStep("charge");
    setGroupChargedCost(null);
    setLoading(false);
    showToast(`Group play cancelled: Refunded ${groupChargedCost} coins to all players.`, true);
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
  const currentBet = chargedBet !== null && chargedBet > 0
    ? chargedBet
    : (parseInt(bet, 10) > 0 ? parseInt(bet, 10) : game.cost);

  const activeMultiplier = isCustomMultiplier
    ? parseFloat(customMultiplier) || 0
    : selectedMultiplier || 0;
  const multiplierTickets = Math.max(0, Math.round(currentBet * activeMultiplier));

  const activeCustomTickets = isCustomTicket
    ? parseInt(customTicket, 10) || 0
    : selectedTicketAmount || 0;

  return (
    <HostLock screenTitle="Game Booth" screenKey="booth">
      <>
        {toast && (
          <div
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md animate-panel-in flex items-center gap-2 pointer-events-none"
            style={{
              background: toast.ok ? "rgba(57, 255, 20, 0.16)" : "rgba(255, 77, 109, 0.18)",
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

        {/* Header */}
        <header
          className="sticky top-[45px] z-30 border-b"
          style={{
            background: "var(--bg)",
            borderColor: "var(--border)",
          }}
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="btn btn-secondary text-xs px-3.5"
              style={{ minHeight: "38px" }}
              id="booth-back"
            >
              ← Hub
            </Link>
            <span className="font-arcade text-sm sm:text-base text-white truncate">
              Game <span style={{ color: "var(--primary)" }}>Booth</span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !soundOn;
                  setSoundOn(next);
                  setSoundEnabled(next);
                }}
                className="label-caps px-2.5 py-1.5 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] hover:opacity-90 active:scale-[0.96] flex items-center gap-1.5 cursor-pointer"
                style={{
                  fontSize: "10px",
                  background: soundOn ? "rgba(57, 255, 20, 0.12)" : "rgba(255, 255, 255, 0.04)",
                  border: `1px solid ${soundOn ? "rgba(57, 255, 20, 0.4)" : "rgba(255, 255, 255, 0.1)"}`,
                  color: soundOn ? "var(--ok)" : "var(--muted)",
                }}
                title={soundOn ? "Mute arcade sound effects" : "Enable arcade sound effects"}
              >
                <span>{soundOn ? "🔊" : "🔇"}</span>
                <span className="hidden sm:inline">{soundOn ? "On" : "Muted"}</span>
              </button>
              <span
                className="label-caps px-2.5 py-1.5 rounded hidden sm:inline-block"
                style={{
                  fontSize: "10px",
                  background: "#0a0b10",
                  color: "var(--muted)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                #{selectedGame + 1}/{games.length}
              </span>
            </div>
          </div>
        </header>

      <main className="min-h-dvh flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-6xl w-full mx-auto gap-6 animate-panel-in">
        <LiveBannerStrip />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Game Info & Selector */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            {/* Booth header */}
            <header className="card-elevated overflow-hidden">
              <div
                className="h-1 w-full"
                style={{ backgroundColor: game.color }}
                aria-hidden
              />
              <div className="p-4 sm:p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <h1 className="font-arcade text-lg sm:text-xl text-white min-w-0 truncate">
                    {game.label}
                  </h1>
                  <span
                    className="font-mono text-xs font-bold px-2.5 py-1 rounded shrink-0"
                    style={{
                      background: "#0a0b10",
                      color: "var(--coin)",
                      border: "1px solid rgba(255, 184, 0, 0.45)",
                    }}
                  >
                    {game.cost} COINS
                  </span>
                </div>
                {game.description && (
                  <p style={{ color: "var(--muted)", fontSize: "0.875rem", lineHeight: 1.5 }}>
                    {game.description}
                  </p>
                )}
                {/* Rewards preview badge */}
                <div
                  className="flex items-center justify-between pt-2.5 border-t text-xs font-mono"
                  style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[var(--ok)] font-bold">Grand: {game.rewards.grand} tix</span>
                    <span className="text-[var(--dim)]">·</span>
                    <span className="text-[var(--primary)] font-bold">Minor: {game.rewards.minor} tix</span>
                  </div>
                  {game.oncePerCard && (
                    <span
                      className="label-caps px-2 py-0.5 rounded"
                      style={{
                        fontSize: "9px",
                        background: "rgba(255, 0, 127, 0.16)",
                        color: "var(--secondary)",
                        border: "1px solid rgba(255, 0, 127, 0.45)",
                      }}
                    >
                      1× Only
                    </span>
                  )}
                </div>
              </div>
            </header>

            {/* Game selector */}
            <section className="card p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="label-caps" style={{ color: "var(--muted)" }}>
                  {boothLocked ? "Booth Locked" : "Select Game"}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      const next = !boothLocked;
                      setBoothLocked(next);
                      try {
                        localStorage.setItem("arcade_booth_locked", next ? "true" : "false");
                        localStorage.setItem("arcade_booth_selected_game", game.id);
                      } catch {}
                    }}
                    className="label-caps px-2 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                    style={{
                      fontSize: "9px",
                      background: boothLocked ? "rgba(255, 184, 0, 0.16)" : "rgba(255, 255, 255, 0.05)",
                      color: boothLocked ? "var(--coin)" : "var(--muted)",
                      border: `1px solid ${boothLocked ? "rgba(255, 184, 0, 0.45)" : "rgba(255, 255, 255, 0.1)"}`,
                    }}
                    title="Lock this booth to the selected game so you don't accidentally switch"
                  >
                    {boothLocked ? "🔒 Locked" : "🔓 Lock"}
                  </button>
                  <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>{games.length}</span>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
                {games.map((g, i) => {
                  const isDisabled = boothLocked && i !== selectedGame;
                  return (
                  <button
                    key={g.label}
                    id={`booth-game-${i + 1}`}
                    disabled={isDisabled}
                    onClick={() => {
                      if (boothLocked) return;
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
                    className="px-3 py-2.5 rounded-lg text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] text-left truncate cursor-pointer active:scale-[0.96] disabled:opacity-35 disabled:cursor-not-allowed"
                    style={{
                      background: i === selectedGame ? `${g.color}22` : "#0a0b10",
                      border: `1px solid ${i === selectedGame ? g.color : "rgba(255, 255, 255, 0.08)"}`,
                      boxShadow: i === selectedGame ? `0 0 14px -3px ${g.color}66` : "none",
                      color: i === selectedGame ? "#ffffff" : "var(--muted)",
                    }}
                  >
                    <span className="block truncate font-arcade text-xs">{g.label}</span>
                    <span className="flex items-center justify-between gap-1 text-[10px] opacity-80 font-mono mt-0.5">
                      <span style={{ color: i === selectedGame ? g.color : "var(--dim)" }}>{g.cost}c</span>
                      {g.oncePerCard && (
                        <span
                          className="px-1 rounded font-bold"
                          style={{
                            background: "rgba(255, 0, 127, 0.16)",
                            color: "var(--secondary)",
                            border: "1px solid rgba(255, 0, 127, 0.45)",
                          }}
                        >
                          1×
                        </span>
                      )}
                    </span>
                  </button>
                  );
                })}
              </div>

              {/* Live Booth Line Status (visible on Jumbotron) */}
              <div className="pt-3 mt-1 border-t flex flex-col gap-3" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Jumbotron Line Status
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { id: "open" as BoothStatus, label: "🟢 Open", color: "var(--ok)", bg: "rgba(57,255,20,0.16)", border: "rgba(57,255,20,0.45)" },
                      { id: "busy" as BoothStatus, label: "🔥 Busy", color: "var(--coin)", bg: "rgba(255,184,0,0.16)", border: "rgba(255,184,0,0.45)" },
                      { id: "break" as BoothStatus, label: "⏸ Break", color: "var(--err)", bg: "rgba(255,60,80,0.16)", border: "rgba(255,60,80,0.45)" },
                    ]).map((opt) => {
                      const current = boothStatuses[game.id] ?? "open";
                      const active = current === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void setBoothStatus(game.id, opt.id)}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
                          style={{
                            background: active ? opt.bg : "#0a0b10",
                            color: active ? opt.color : "var(--dim)",
                            border: `1px solid ${active ? opt.border : "rgba(255,255,255,0.08)"}`,
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Queue Indicator */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                    Queue Wait
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      { id: "empty" as BoothQueue, label: "✨ No Line", color: "var(--ok)", bg: "rgba(57,255,20,0.14)", border: "rgba(57,255,20,0.4)" },
                      { id: "short" as BoothQueue, label: "👥 Short", color: "var(--coin)", bg: "rgba(255,184,0,0.14)", border: "rgba(255,184,0,0.4)" },
                      { id: "long" as BoothQueue, label: "⏳ Long", color: "var(--err)", bg: "rgba(255,60,80,0.14)", border: "rgba(255,60,80,0.4)" },
                    ]).map((opt) => {
                      const current = boothQueues[game.id] ?? "empty";
                      const active = current === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => void setBoothQueue(game.id, opt.id)}
                          className="px-2.5 py-1 rounded text-[11px] font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer"
                          style={{
                            background: active ? opt.bg : "#0a0b10",
                            color: active ? opt.color : "var(--dim)",
                            border: `1px solid ${active ? opt.border : "rgba(255,255,255,0.08)"}`,
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Built-in Round Timer */}
                <div
                  className="p-2.5 rounded-lg flex flex-col gap-2"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255,255,255,0.08)" }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--primary)" }}>
                      ⏱️ Round Timer
                    </span>
                    <span
                      className="font-mono font-bold text-lg leading-none"
                      style={{
                        color: timerSeconds === 0 ? "var(--err)" : timerRunning ? "var(--ok)" : "#ffffff",
                      }}
                    >
                      {String(Math.floor(timerSeconds / 60)).padStart(2, "0")}:
                      {String(timerSeconds % 60).padStart(2, "0")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {[60, 120, 180].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setTimerPreset(sec);
                          setTimerSeconds(sec);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer"
                        style={{
                          background: timerPreset === sec ? "rgba(0,240,255,0.14)" : "transparent",
                          border: `1px solid ${timerPreset === sec ? "rgba(0,240,255,0.4)" : "rgba(255,255,255,0.1)"}`,
                          color: timerPreset === sec ? "var(--primary)" : "var(--dim)",
                        }}
                      >
                        {sec / 60}m
                      </button>
                    ))}
                    <div className="ml-auto flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (timerSeconds === 0) setTimerSeconds(timerPreset);
                          setTimerRunning((r) => !r);
                        }}
                        className="px-2.5 py-0.5 rounded text-[10px] font-bold cursor-pointer"
                        style={{
                          background: timerRunning ? "rgba(255,184,0,0.18)" : "rgba(57,255,20,0.18)",
                          color: timerRunning ? "var(--coin)" : "var(--ok)",
                          border: `1px solid ${timerRunning ? "rgba(255,184,0,0.45)" : "rgba(57,255,20,0.45)"}`,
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
                        className="px-2 py-0.5 rounded text-[10px] cursor-pointer"
                        style={{
                          background: "rgba(255,255,255,0.05)",
                          color: "var(--muted)",
                          border: "1px solid rgba(255,255,255,0.1)",
                        }}
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                </div>

                {/* Active Flash Bounty Notice */}
                {flashBounty?.active &&
                  flashBounty.remainingClaims > 0 &&
                  new Date(flashBounty.endsAtIso).getTime() > Date.now() &&
                  (flashBounty.gameId === "any" || flashBounty.gameId === game.id) && (
                    <div
                      className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between gap-2"
                      style={{
                        background: "rgba(255, 184, 0, 0.14)",
                        border: "1px solid rgba(255, 184, 0, 0.45)",
                        color: "var(--coin)",
                      }}
                    >
                      <span>
                        ⚡ Bounty: +{flashBounty.bonusTickets}t / +{flashBounty.bonusCoins}c
                      </span>
                      <span className="font-mono text-[10px]">
                        {flashBounty.remainingClaims} left
                      </span>
                    </div>
                  )}
              </div>
            </section>
          </div>

          {/* Right Column: Player Card & Play Workflow */}
          <div className="lg:col-span-7 flex flex-col gap-5">

        {/* Play Mode Switcher (Solo vs Group) */}
        <div
          className="grid grid-cols-2 gap-1 p-1 rounded-lg"
          style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
        >
          <button
            type="button"
            onClick={() => {
              setPlayMode("solo");
              setGroupPlayers([]);
              scannedGroupIdsRef.current.clear();
            }}
            className="py-2.5 px-3 rounded text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background: playMode === "solo" ? "rgba(0, 240, 255, 0.14)" : "transparent",
              color: playMode === "solo" ? "var(--primary)" : "var(--muted)",
              border: playMode === "solo" ? "1px solid rgba(0, 240, 255, 0.45)" : "1px solid transparent",
            }}
          >
            <span>Solo Mode</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPlayMode("group");
              setCard(null);
              scannedGroupIdsRef.current.clear();
            }}
            className="py-2.5 px-3 rounded text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background: playMode === "group" ? "rgba(57, 255, 20, 0.14)" : "transparent",
              color: playMode === "group" ? "var(--ok)" : "var(--muted)",
              border: playMode === "group" ? "1px solid rgba(57, 255, 20, 0.45)" : "1px solid transparent",
            }}
          >
            <span>Group Play</span>
            {groupPlayers.length > 0 && (
              <span
                className="font-mono text-[10px] px-1.5 py-0.2 rounded-full font-bold"
                style={{ background: "var(--ok)", color: "#0a0b10" }}
              >
                {groupPlayers.length}
              </span>
            )}
          </button>
        </div>

        {/* Card scan */}
        <section className="card-elevated p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <p className="label-caps" style={{ color: "var(--muted)" }}>
              {playMode === "group" ? "Queue Player Cards for Group Match" : "Player Card"}
            </p>
            {playMode === "solo" && (
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  setKeepCameraOpen((v) => !v);
                  setIsCameraOpen(false);
                }}
                className="label-caps px-2.5 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                style={{
                  fontSize: "9px",
                  background: keepCameraOpen ? "rgba(0, 240, 255, 0.16)" : "rgba(255, 255, 255, 0.05)",
                  color: keepCameraOpen ? "var(--primary)" : "var(--muted)",
                  border: `1px solid ${keepCameraOpen ? "rgba(0, 240, 255, 0.45)" : "rgba(255, 255, 255, 0.1)"}`,
                }}
                title="Keep an inline camera viewfinder open for fast hands-free scanning"
              >
                {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
              </button>
            )}
          </div>

          {playMode === "solo" && keepCameraOpen ? (
            <QrCameraScanner
              isOpen={true}
              inline={true}
              continuous={true}
              paused={Boolean(card && playStep === "outcome")}
              pauseMessage="Play in progress — record outcome first"
              onClose={() => setKeepCameraOpen(false)}
              onScan={(code) => {
                if (card && card.id === code && playStep !== "done") return;
                handleLookup(code);
              }}
              title="Booth — Always-On Scanner"
            />
          ) : (
            <button
              type="button"
              onClick={() => setIsCameraOpen(true)}
              className="btn btn-primary w-full flex items-center justify-center gap-2 text-base font-bold"
              style={{ minHeight: "52px" }}
              id="booth-camera-btn"
            >
              <span className="text-xl">📷</span>
              <span>Scan Player Card QR</span>
            </button>
          )}

          <div className="flex items-center gap-2">
            <div className="flex-1 h-px" style={{ background: "rgba(255,255,255,0.08)" }} />
            <span className="text-xs uppercase font-semibold" style={{ color: "var(--muted)" }}>or enter ID</span>
            <div className="flex-1 h-px" style={{ background: "rgba(255,255,255,0.08)" }} />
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
              className="btn btn-secondary px-4 text-sm font-semibold shrink-0"
            >
              Look Up
            </button>
          </div>

          {/* Card balance preview (Solo) */}
          {playMode === "solo" && card && (
            <div className="p-3 rounded-lg flex flex-col gap-2 mt-1" style={{ background: "#0a0b10", border: "1px solid rgba(255,255,255,0.08)" }}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-base truncate" style={{ color: "var(--text)" }}>
                  {card.name || "Unregistered Card"}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                    #{card.id.slice(0, 8).toUpperCase()}
                  </span>
                  {playStep !== "outcome" && (
                    <button
                      type="button"
                      id="booth-clear-card"
                      onClick={() => {
                        hapticTap();
                        handleNextPlayer(false);
                      }}
                      className="label-caps px-2 py-0.5 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                      style={{
                        fontSize: "9px",
                        background: "rgba(255, 77, 109, 0.14)",
                        color: "var(--err)",
                        border: "1px solid rgba(255, 77, 109, 0.4)",
                      }}
                    >
                      ✕ Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="flex gap-3 pt-1 flex-wrap">
                <div
                  className="flex items-center gap-2 px-3 py-2 rounded-lg"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255,184,0,0.35)" }}
                >
                  <span className="font-mono font-bold" style={{ fontSize: "1.5rem", color: "var(--coin)", lineHeight: 1 }}>
                    {card.coins}
                  </span>
                  <span className="label-caps text-[10px]" style={{ color: "var(--coin)" }}>coins</span>
                </div>
                <div
                  className="flex items-center gap-2 px-3 py-2 rounded-lg"
                  style={{ background: "#0a0b10", border: "1px solid rgba(255,62,165,0.35)" }}
                >
                  <span className="font-mono font-bold" style={{ fontSize: "1.5rem", color: "var(--ticket)", lineHeight: 1 }}>
                    {card.tickets}
                  </span>
                  <span className="label-caps text-[10px]" style={{ color: "var(--ticket)" }}>tickets</span>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Step Progress Tracker (Solo Mode) */}
        {playMode === "solo" && card && (
          <div
            className="flex items-center gap-1.5 p-1 rounded-lg"
            style={{ background: "#0a0b10", border: "1px solid rgba(255,255,255,0.08)" }}
          >
            <div
              className="flex-1 py-1.5 px-2 text-center rounded text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] flex items-center justify-center gap-1"
              style={{
                background: playStep === "charge" ? "var(--primary)" : (playStep === "outcome" || playStep === "done" ? "rgba(0,240,255,0.14)" : "transparent"),
                color: playStep === "charge" ? "#0a0b10" : (playStep === "outcome" || playStep === "done" ? "var(--primary)" : "var(--muted)"),
              }}
            >
              <span>1. Charge</span>
              {(playStep === "outcome" || playStep === "done") && <span>✓</span>}
            </div>
            <span className="text-xs" style={{ color: "var(--dim)" }}>→</span>
            <div
              className="flex-1 py-1.5 px-2 text-center rounded text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow] flex items-center justify-center gap-1"
              style={{
                background: playStep === "outcome" ? "var(--primary)" : (playStep === "done" ? "rgba(57,255,20,0.14)" : "transparent"),
                color: playStep === "outcome" ? "#0a0b10" : (playStep === "done" ? "var(--ok)" : "var(--muted)"),
              }}
            >
              <span>2. Outcome</span>
              {playStep === "done" && <span>✓</span>}
            </div>
            <span className="text-xs" style={{ color: "var(--dim)" }}>→</span>
            <div
              className="flex-1 py-1.5 px-2 text-center rounded text-xs font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
              style={{
                background: playStep === "done" ? "var(--ok)" : "transparent",
                color: playStep === "done" ? "#0a0b10" : "var(--muted)",
              }}
            >
              3. Done
            </div>
          </div>
        )}

        {/* STEP 1: Charge play (Solo) */}
        {playMode === "solo" && card && playStep === "charge" && (
          <section className="card-elevated p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <p className="label-caps" style={{ color: "var(--muted)" }}>
                Step 1 — Entry Cost / Bet
              </p>
              <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: "rgba(0,240,255,0.14)", color: "var(--primary)", border: "1px solid rgba(0,240,255,0.3)" }}>
                Required before play
              </span>
            </div>

            {/* Preset amounts */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {[25, 50, 60, 75, 80, 100, 120, 150, 200, 250].map((amount) => {
                const isActive = !isCustomBet && bet === String(amount);
                return (
                  <button
                    key={amount}
                    id={`booth-bet-${amount}`}
                    onClick={() => {
                      setIsCustomBet(false);
                      setBet(String(amount));
                    }}
                    className="rounded py-2.5 text-sm font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                    style={{
                      background: isActive ? `${game.color}22` : "#0a0b10",
                      border: `1px solid ${isActive ? game.color : "rgba(255,255,255,0.08)"}`,
                      boxShadow: isActive ? `0 0 10px -3px ${game.color}66` : "none",
                      color: isActive ? game.color : "var(--muted)",
                      fontFamily: "var(--font-mono)",
                    }}
                  >
                    {amount}
                  </button>
                );
              })}
            </div>

            {/* Custom amount toggle */}
            <button
              id="booth-bet-custom-toggle"
              onClick={() => {
                setIsCustomBet(!isCustomBet);
                if (!isCustomBet) setBet("");
              }}
              className="rounded py-2 text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
              style={{
                background: isCustomBet ? `${game.color}18` : "transparent",
                border: `1px solid ${isCustomBet ? game.color : "rgba(255,255,255,0.1)"}`,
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
                onChange={(e) => setBet(e.target.value)}
                placeholder="Enter custom amount"
                className="w-full"
                style={{ borderColor: game.color }}
                autoFocus
              />
            )}

            {/* Selected amount display + charge button */}
            <div className="flex items-center gap-3 mt-1">
              <div className="flex-1 flex items-baseline gap-2">
                <span className="text-xs font-semibold" style={{ color: "var(--muted)" }}>Charging:</span>
                <span className="font-mono font-bold" style={{ fontSize: "1.5rem", color: "var(--coin)", lineHeight: 1 }}>
                  {bet || "0"}
                </span>
                <span className="text-sm" style={{ color: "var(--muted)" }}>coins</span>
              </div>
              <button
                id="booth-charge-btn"
                onClick={handleCharge}
                disabled={
                  loading ||
                  !bet ||
                  parseInt(bet, 10) <= 0 ||
                  card.coins < parseInt(bet || "0", 10) ||
                  (game.oncePerCard && card.playedGames?.includes(game.id))
                }
                className="btn btn-primary cyber-bevel px-6 font-bold shrink-0"
                style={{ minHeight: "48px" }}
              >
                {loading ? "Charging…" : "Charge Play →"}
              </button>
            </div>

            {game.oncePerCard && card.playedGames?.includes(game.id) && (
              <p className="text-xs font-semibold" style={{ color: "var(--err)" }}>
                ⛔ This card has already played {game.label}. 1 play limit per player!
              </p>
            )}

            {bet && parseInt(bet, 10) > 0 && card.coins < parseInt(bet || "0", 10) && (() => {
              const deficit = parseInt(bet, 10) - card.coins;
              const pesosNeeded = Math.ceil(deficit / 50);
              return (
                <p className="text-xs font-semibold" style={{ color: "var(--err)" }}>
                  ⚠ Short {deficit} coins (needs {bet}, has {card.coins}) — top up ₱{pesosNeeded} at Cashier.
                </p>
              );
            })()}

            {/* Free play bypass option */}
            <div className="pt-2 border-t flex justify-end" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
              <button
                type="button"
                id="booth-free-play-btn"
                onClick={() => {
                  setChargedBet(0);
                  setPlayStep("outcome");
                  showToast("Free play initiated. No coins charged.", true);
                }}
                className="text-xs font-semibold hover:underline"
                style={{ color: "var(--muted)" }}
              >
                Skip Charge (Free / Promo Play) →
              </button>
            </div>
          </section>
        )}

        {/* STEP 2: Record Outcome (Solo) */}
        {playMode === "solo" && card && playStep === "outcome" && (
          <section className="card-elevated p-4 flex flex-col gap-3 mt-auto">
            {/* Active Play Banner */}
            <div
              className="p-3 rounded-lg flex flex-wrap items-center justify-between gap-2"
              style={{ background: "rgba(0,240,255,0.08)", border: "1px solid var(--primary)" }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-green-400 animate-pulse shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate" style={{ color: "var(--text)" }}>
                    Play In Progress: {game.label}
                  </p>
                  <p className="text-xs font-mono" style={{ color: "var(--coin)" }}>
                    Wager: {chargedBet ?? 0} coins
                  </p>
                </div>
              </div>
              <button
                type="button"
                id="booth-cancel-play-btn"
                onClick={handleRefundAndBack}
                disabled={loading}
                className="text-xs px-2.5 py-1 rounded font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow] shrink-0"
                style={{
                  background: "rgba(255,77,77,0.15)",
                  border: "1px solid var(--err)",
                  color: "var(--err)",
                }}
              >
                ↩ Refund & Cancel
              </button>
            </div>

            <div className="flex items-center justify-between pt-1">
              <p className="font-semibold text-sm" style={{ color: "var(--muted)" }}>
                Step 2: Record Outcome
              </p>
              <span className="text-xs font-mono" style={{ color: "var(--ticket)" }}>
                Awards tickets to player
              </span>
            </div>

            {/* Outcome mode selector tabs */}
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded"
              style={{ background: "var(--raised)" }}
            >
              <button
                type="button"
                id="outcome-tab-tiers"
                onClick={() => setOutcomeMode("tiers")}
                className="py-1.5 px-2 text-xs font-bold rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] text-center"
                style={{
                  background: outcomeMode === "tiers" ? "var(--surface)" : "transparent",
                  color: outcomeMode === "tiers" ? "var(--text)" : "var(--muted)",
                  boxShadow: outcomeMode === "tiers" ? "0 1px 3px rgba(0,0,0,0.3)" : "none",
                }}
              >
                🏆 Tiers
              </button>
              <button
                type="button"
                id="outcome-tab-multiplier"
                onClick={() => setOutcomeMode("multiplier")}
                className="py-1.5 px-2 text-xs font-bold rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] text-center"
                style={{
                  background: outcomeMode === "multiplier" ? "var(--surface)" : "transparent",
                  color: outcomeMode === "multiplier" ? "var(--text)" : "var(--muted)",
                  boxShadow: outcomeMode === "multiplier" ? "0 1px 3px rgba(0,0,0,0.3)" : "none",
                }}
              >
                ✖️ Multiplier
              </button>
              <button
                type="button"
                id="outcome-tab-custom"
                onClick={() => setOutcomeMode("custom")}
                className="py-1.5 px-2 text-xs font-bold rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] text-center"
                style={{
                  background: outcomeMode === "custom" ? "var(--surface)" : "transparent",
                  color: outcomeMode === "custom" ? "var(--text)" : "var(--muted)",
                  boxShadow: outcomeMode === "custom" ? "0 1px 3px rgba(0,0,0,0.3)" : "none",
                }}
              >
                🎟️ Pick Amount
              </button>
            </div>

            {/* TAB 1: Game Tiers */}
            {outcomeMode === "tiers" && (
              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  id="booth-outcome-grand"
                  onClick={() => handleOutcome(game.rewards.grand, "Grand Prize")}
                  disabled={loading}
                  className="btn btn-outcome rounded flex items-center justify-between px-5 font-bold"
                  style={{ background: "var(--ok)", color: "var(--bg)", minHeight: "56px" }}
                >
                  <span>🎉 Grand Prize</span>
                  <span className="text-base font-arcade">+{game.rewards.grand} Tickets</span>
                </button>
                <button
                  id="booth-outcome-minor"
                  onClick={() => handleOutcome(game.rewards.minor, "Minor Prize")}
                  disabled={loading}
                  className="btn btn-outcome rounded flex items-center justify-between px-5 font-bold"
                  style={{
                    background: "var(--raised)",
                    border: "2px solid var(--ok)",
                    color: "var(--ok)",
                    minHeight: "56px",
                  }}
                >
                  <span>⭐ Minor Prize</span>
                  <span className="text-base font-arcade">+{game.rewards.minor} Tickets</span>
                </button>
              </div>
            )}

            {/* TAB 2: Multiplier (Bet Returns) */}
            {outcomeMode === "multiplier" && (
              <div className="flex flex-col gap-3 pt-1">
                <div className="flex items-center justify-between text-xs px-1">
                  <span style={{ color: "var(--muted)" }}>
                    Bet: <strong className="font-mono text-sm" style={{ color: "var(--coin)" }}>{currentBet} coins</strong>
                  </span>
                  <span style={{ color: "var(--muted)" }}>
                    Return: <strong className="font-mono text-sm" style={{ color: "var(--ticket)" }}>{multiplierTickets} tickets</strong>
                  </span>
                </div>

                {/* Multiplier Presets */}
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
                          setIsCustomMultiplier(false);
                          setSelectedMultiplier(m);
                        }}
                        className="rounded py-2 px-1 flex flex-col items-center justify-center transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                        style={{
                          background: isSelected ? "rgba(57,255,20,0.18)" : "#0a0b10",
                          border: `1px solid ${isSelected ? "var(--ok)" : "rgba(255,255,255,0.08)"}`,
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

                {/* Custom Multiplier Toggle */}
                <button
                  type="button"
                  id="booth-custom-mult-toggle"
                  onClick={() => {
                    setIsCustomMultiplier(!isCustomMultiplier);
                    if (!isCustomMultiplier && !customMultiplier) setCustomMultiplier("2.5");
                  }}
                  className="rounded py-2 text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                  style={{
                    background: isCustomMultiplier ? "rgba(57,255,20,0.14)" : "transparent",
                    border: `1px solid ${isCustomMultiplier ? "var(--ok)" : "rgba(255,255,255,0.1)"}`,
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
                      style={{
                        background: "#0a0b10",
                        border: "1px solid var(--ok)",
                        color: "var(--text)",
                      }}
                      autoFocus
                    />
                    <div className="flex items-baseline gap-1 shrink-0 font-mono text-sm">
                      <span style={{ color: "var(--muted)" }}>=</span>
                      <span className="font-bold text-base" style={{ color: "var(--ticket)" }}>
                        {multiplierTickets}
                      </span>
                      <span className="text-xs" style={{ color: "var(--muted)" }}>tickets</span>
                    </div>
                  </div>
                )}

                {/* Award Multiplier Button */}
                <button
                  id="booth-award-multiplier-btn"
                  onClick={() => handleOutcome(multiplierTickets, `${activeMultiplier}x Multiplier`)}
                  disabled={loading || multiplierTickets <= 0}
                  className="btn btn-outcome rounded flex items-center justify-between px-5 font-bold"
                  style={{
                    background: "var(--ok)",
                    color: "var(--bg)",
                    minHeight: "56px",
                  }}
                >
                  <span>🎉 Award Multiplier Win</span>
                  <span className="text-base font-arcade">+{multiplierTickets} Tickets</span>
                </button>
              </div>
            )}

            {/* TAB 3: Pick Amount */}
            {outcomeMode === "custom" && (
              <div className="flex flex-col gap-3 pt-1">
                {/* Presets */}
                <div className="grid grid-cols-5 gap-2">
                  {[20, 30, 50, 75, 100, 150, 200, 250, 300, 500].map((amt) => {
                    const isSelected = !isCustomTicket && selectedTicketAmount === amt;
                    return (
                      <button
                        key={amt}
                        type="button"
                        id={`booth-ticket-amt-${amt}`}
                        onClick={() => {
                          setIsCustomTicket(false);
                          setSelectedTicketAmount(amt);
                        }}
                        className="rounded py-2 text-sm font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                        style={{
                          background: isSelected ? "rgba(255,62,165,0.18)" : "#0a0b10",
                          border: `1px solid ${isSelected ? "var(--ticket)" : "rgba(255,255,255,0.08)"}`,
                          color: isSelected ? "var(--ticket)" : "var(--muted)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {amt}
                      </button>
                    );
                  })}
                </div>

                {/* Custom Ticket Amount Toggle */}
                <button
                  type="button"
                  id="booth-custom-ticket-toggle"
                  onClick={() => {
                    setIsCustomTicket(!isCustomTicket);
                    if (!isCustomTicket) setCustomTicket("");
                  }}
                  className="rounded py-2 text-xs font-semibold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                  style={{
                    background: isCustomTicket ? "rgba(255,62,165,0.14)" : "transparent",
                    border: `1px solid ${isCustomTicket ? "var(--ticket)" : "rgba(255,255,255,0.1)"}`,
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
                    style={{
                      background: "#0a0b10",
                      border: "1px solid var(--ticket)",
                      color: "var(--text)",
                    }}
                    autoFocus
                  />
                )}

                {/* Award Selected Amount Button */}
                <button
                  id="booth-award-custom-btn"
                  onClick={() => handleOutcome(activeCustomTickets, "Custom Prize")}
                  disabled={loading || activeCustomTickets <= 0}
                  className="btn btn-outcome rounded flex items-center justify-between px-5 font-bold"
                  style={{
                    background: "var(--ticket)",
                    color: "#0a0b10",
                    minHeight: "56px",
                  }}
                >
                  <span>🎁 Award Tickets</span>
                  <span className="text-base font-arcade">+{activeCustomTickets} Tickets</span>
                </button>
              </div>
            )}

            {/* Loss Button (Available in all modes) */}
            <button
              id="booth-outcome-loss"
              onClick={() => handleOutcome(game.rewards.loss, "Loss")}
              disabled={loading}
              className="btn btn-outcome rounded flex items-center justify-center font-semibold mt-1"
              style={{
                background: "var(--raised)",
                border: "2px solid var(--border)",
                color: "var(--muted)",
                minHeight: "48px",
              }}
            >
              No luck this time ({game.rewards.loss} tickets)
            </button>
          </section>
        )}

        {/* STEP 3: Play Complete / Summary (Solo) */}
        {playMode === "solo" && card && playStep === "done" && outcomeResult && (
          <section className="card-elevated p-5 flex flex-col gap-4 mt-auto animate-panel-in" style={{ borderColor: outcomeResult.tickets > 0 ? "rgba(57,255,20,0.45)" : "rgba(255,255,255,0.08)" }}>
            <div className="flex items-center justify-between">
              <span className="label-caps" style={{ color: "var(--muted)" }}>
                Step 3 — Play Complete
              </span>
              <span
                className="text-xs font-bold px-2 py-0.5 rounded"
                style={{
                  background: outcomeResult.tickets > 0 ? "rgba(57,255,20,0.14)" : "rgba(255,255,255,0.06)",
                  color: outcomeResult.tickets > 0 ? "var(--ok)" : "var(--muted)",
                  border: `1px solid ${outcomeResult.tickets > 0 ? "rgba(57,255,20,0.4)" : "rgba(255,255,255,0.1)"}`,
                }}
              >
                {outcomeResult.tickets > 0 ? "WIN" : "NO WIN"}
              </span>
            </div>

            {/* Outcome Display */}
            <div className="flex flex-col gap-1 text-center py-2">
              <span style={{ fontSize: "2.5rem" }}>
                {outcomeResult.tickets > 0 ? "🎉" : "🎲"}
              </span>
              <h2 className="text-xl font-bold" style={{ color: "var(--text)" }}>
                {outcomeResult.label}
              </h2>
              <p className="font-mono font-bold" style={{ fontSize: "1.75rem", color: outcomeResult.tickets > 0 ? "var(--ticket)" : "var(--muted)" }}>
                {outcomeResult.tickets > 0 ? `+${outcomeResult.tickets} Tickets` : "0 Tickets"}
              </p>
            </div>

            {/* Round Summary Card */}
            <div
              className="p-3 rounded-lg flex flex-col gap-2"
              style={{ background: "#0a0b10", border: "1px solid rgba(255,255,255,0.08)" }}
            >
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: "var(--muted)" }}>Cost wagered:</span>
                <span className="font-mono font-bold" style={{ color: "var(--coin)" }}>
                  {chargedBet ?? 0} coins
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={{ color: "var(--muted)" }}>Player remaining balance:</span>
                <div className="flex items-center gap-3 font-mono font-bold">
                  <span style={{ color: "var(--coin)" }}>{card.coins} coins</span>
                  <span style={{ color: "var(--ticket)" }}>{card.tickets} tix</span>
                </div>
              </div>
            </div>

            {/* Action Buttons: Express Repeat, Play Again, or Next Player */}
            <div className="flex flex-col gap-2.5 pt-2">
              {!game.oncePerCard && (chargedBet ?? (parseInt(bet, 10) || 0)) > 0 && (
                <button
                  type="button"
                  id="booth-express-repeat-btn"
                  onClick={handleExpressRepeat}
                  disabled={loading || card.coins < (chargedBet ?? (parseInt(bet, 10) || game.cost))}
                  className="btn btn-coin w-full py-3.5 text-base font-bold flex items-center justify-center gap-2 cyber-bevel"
                >
                  <span>⚡ Repeat &amp; Charge ({chargedBet ?? (parseInt(bet, 10) || game.cost)} coins)</span>
                </button>
              )}
              <button
                type="button"
                id="booth-play-again-btn"
                onClick={handlePlayAgain}
                className="btn btn-primary w-full py-3.5 text-base font-bold flex items-center justify-center gap-2"
              >
                <span>🎮 Change Bet &amp; Play Again</span>
                <span className="text-xs font-normal opacity-80">(Keep Card)</span>
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  id="booth-scan-next-btn"
                  onClick={() => handleNextPlayer(true)}
                  className="btn btn-coin w-full py-3 text-sm font-bold flex items-center justify-center gap-2"
                >
                  <span>📷 Scan Next Player</span>
                </button>
                <button
                  type="button"
                  id="booth-next-player-btn"
                  onClick={() => handleNextPlayer(false)}
                  className="btn btn-secondary w-full py-3 text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <span>👤 Finish &amp; Clear</span>
                </button>
              </div>
            </div>

            {/* Undo option */}
            {lastAction && (
              <div className="pt-2 border-t flex items-center justify-between" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                <span className="text-xs" style={{ color: "var(--muted)" }}>
                  Mistake on this round?
                </span>
                <button
                  type="button"
                  id="booth-undo-done-btn"
                  onClick={handleUndo}
                  disabled={loading}
                  className="text-xs font-bold px-3 py-1.5 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                  style={{
                    background: "rgba(255,77,77,0.15)",
                    border: "1px solid var(--err)",
                    color: "var(--err)",
                  }}
                >
                  ↩ Undo Outcome
                </button>
              </div>
            )}
          </section>
        )}

        {/* ── GROUP PLAY WORKFLOW ── */}
        {playMode === "group" && (
          <section className="card-elevated p-4 sm:p-5 flex flex-col gap-4">
            {/* Header / Tracker */}
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
              <div>
                <span className="text-xs font-mono uppercase font-bold" style={{ color: "var(--ok)" }}>
                  Group Roster ({groupPlayers.length} Players)
                </span>
                <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                  {groupStep === "charge"
                    ? "Scan each player's card to add them to this match."
                    : "Match in progress: Record outcomes below."}
                </p>
              </div>

              {groupPlayers.length > 0 && groupStep === "charge" && (
                <button
                  type="button"
                  onClick={handleResetGroup}
                  disabled={loading}
                  className="text-xs font-semibold px-2.5 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                  style={{ color: "var(--err)" }}
                >
                  Clear All
                </button>
              )}
            </div>

            {/* Empty Roster State */}
            {groupPlayers.length === 0 && (
              <div className="py-8 flex flex-col items-center justify-center text-center gap-2">
                <span className="text-4xl">👥</span>
                <p className="font-bold text-sm" style={{ color: "var(--text)" }}>No players queued yet</p>
                <p className="text-xs max-w-xs" style={{ color: "var(--muted)" }}>
                  Use the camera scanner or enter IDs above. Each scanned player will appear here.
                </p>
              </div>
            )}

            {/* Group Player Cards List */}
            {groupPlayers.length > 0 && (
              <ul className="divide-y max-h-72 overflow-y-auto" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
                {groupPlayers.map((p, idx) => {
                  const entryCost = parseInt(bet, 10) || game.cost;
                  const hasEnough = p.card.coins >= entryCost;
                  return (
                    <li key={p.card.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="font-mono text-xs w-5 text-center font-bold" style={{ color: "var(--muted)" }}>
                          #{idx + 1}
                        </span>
                        <div className="flex flex-col min-w-0">
                          <span className="font-bold truncate" style={{ color: "var(--text)" }}>
                            {p.card.name || "Player"}
                          </span>
                          <span className="font-mono text-[10px]" style={{ color: "var(--muted)" }}>
                            #{p.card.id.slice(0, 8).toUpperCase()}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {/* Balance status */}
                        <div className="flex flex-col items-end">
                          <span
                            className="font-mono font-bold text-xs"
                            style={{ color: hasEnough ? "var(--coin)" : "var(--err)" }}
                          >
                            {p.card.coins} 🪙
                          </span>
                          {!hasEnough && groupStep === "charge" && (
                            <span className="text-[10px] font-bold" style={{ color: "var(--err)" }}>
                              LOW BALANCE
                            </span>
                          )}
                          {p.awardedTickets !== undefined && (
                            <span className="text-[10px] font-mono font-bold" style={{ color: "var(--ticket)" }}>
                              +{p.awardedTickets} 🎟️
                            </span>
                          )}
                        </div>

                        {/* Remove button before charge */}
                        {groupStep === "charge" && (
                          <button
                            type="button"
                            onClick={() => handleRemoveGroupPlayer(p.card.id)}
                            disabled={loading}
                            className="text-xs text-red-400 hover:text-red-300 px-1 py-0.5"
                            title="Remove from roster"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Total Math summary in Step 1 */}
            {groupPlayers.length > 0 && groupStep === "charge" && (
              <div
                className="p-3 rounded-lg flex items-center justify-between text-xs"
                style={{ background: "#0a0b10", border: "1px solid rgba(255,255,255,0.08)" }}
              >
                <div>
                  <span style={{ color: "var(--muted)" }}>Entry wager per player:</span>
                  <p className="font-mono font-bold text-sm" style={{ color: "var(--coin)" }}>
                    {parseInt(bet, 10) || game.cost} coins
                  </p>
                </div>
                <div className="text-right">
                  <span style={{ color: "var(--muted)" }}>Total Group Pool:</span>
                  <p className="font-mono font-bold text-sm" style={{ color: "var(--primary)" }}>
                    {groupPlayers.length * (parseInt(bet, 10) || game.cost)} coins
                  </p>
                </div>
              </div>
            )}

            {/* STEP 1: Charge All Button */}
            {groupPlayers.length > 0 && groupStep === "charge" && (
              <button
                type="button"
                onClick={handleGroupCharge}
                disabled={loading || groupPlayers.some((p) => p.card.coins < (parseInt(bet, 10) || game.cost))}
                className="btn btn-primary w-full py-3.5 text-base font-bold flex items-center justify-center gap-2 glow-primary"
              >
                <span>⚡ Charge All ({groupPlayers.length} Players)</span>
                <span className="font-mono text-sm">
                  ({groupPlayers.length * (parseInt(bet, 10) || game.cost)} coins)
                </span>
              </button>
            )}

            {/* STEP 2: Outcome Awarding Mode */}
            {groupStep === "outcome" && (
              <div className="flex flex-col gap-4 pt-2 border-t" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-bold text-sm" style={{ color: "var(--text)" }}>Distribute Round Payouts</h3>
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Assign places or multipliers to each player based on game results.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleGroupRefundAll}
                    disabled={loading}
                    className="text-xs font-bold px-2 py-1 rounded shrink-0"
                    style={{ background: "rgba(255, 68, 68, 0.15)", color: "var(--err)", border: "1px solid var(--err)" }}
                  >
                    ↩ Refund All
                  </button>
                </div>

                {/* Per-Player Payout Selector */}
                <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-1">
                  {groupPlayers.map((p) => {
                    const wager = groupChargedCost ?? (parseInt(bet, 10) || game.cost);
                    const awarded = p.awardedTickets !== undefined;

                    return (
                      <div
                        key={p.card.id}
                        className="p-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        style={{
                          background: awarded ? "rgba(57,255,20,0.08)" : "#0a0b10",
                          border: `1px solid ${awarded ? "rgba(57,255,20,0.4)" : "rgba(255,255,255,0.08)"}`,
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span className="font-bold text-sm truncate" style={{ color: "var(--text)" }}>
                              {p.card.name || "Player"}
                            </span>
                            {awarded && (
                              <span
                                className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded shrink-0"
                                style={{ background: "var(--ok)", color: "#0a0b10" }}
                              >
                                ✓ {p.awardedLabel} (+{p.awardedTickets} tix)
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs" style={{ color: "var(--ticket)" }}>
                            Current Balance: {p.card.tickets} tickets
                          </span>
                        </div>

                        {/* Preset Outcome Multipliers / Places */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {/* 1st Place (Grand / Top) */}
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
                            className="text-xs px-2.5 py-1.5 rounded font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                            style={{
                              background: "rgba(255, 210, 31, 0.2)",
                              border: "1px solid var(--coin)",
                              color: "var(--coin)",
                            }}
                          >
                            🥇 1st ({Math.round(wager * (game.multipliers[game.multipliers.length - 1] ?? 2.0))}🎟️)
                          </button>

                          {/* 2nd Place / Consolation */}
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
                            className="text-xs px-2.5 py-1.5 rounded font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                            style={{
                              background: "rgba(0,240,255,0.14)",
                              border: "1px solid var(--primary)",
                              color: "var(--primary)",
                            }}
                          >
                            🥈 2nd ({Math.round(wager * (game.multipliers[1] ?? 0.5))}🎟️)
                          </button>

                          {/* 0x Loss / Eliminated */}
                          <button
                            type="button"
                            disabled={loading || awarded}
                            onClick={() => handleAwardGroupPlayer(p.card.id, 0, "Eliminated / Loss")}
                            className="text-xs px-2.5 py-1.5 rounded font-bold transition-[transform,background-color,border-color,color,opacity,box-shadow]"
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

                {/* Finish Group Round Button */}
                <button
                  type="button"
                  onClick={handleResetGroup}
                  disabled={loading}
                  className="btn btn-secondary w-full py-3 text-sm font-bold mt-2"
                >
                  ✓ Finish Round & Queue Next Match
                </button>
              </div>
            )}
          </section>
        )}
          </div>
        </div>

        {/* Station Recent History & 1-Tap Undo */}
        {stationHistory.length > 0 && (
          <section className="card-elevated p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="label-caps" style={{ color: "var(--muted)" }}>
                Station Recent History (1-Tap Undo)
              </span>
              <span className="font-mono text-[10px]" style={{ color: "var(--dim)" }}>
                Last {stationHistory.length} actions
              </span>
            </div>
            <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
              {stationHistory.map((item) => (
                <li key={item.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className="font-mono font-bold px-1.5 py-0.5 rounded text-[10px] shrink-0"
                      style={{
                        background: item.type === "charge" ? "rgba(255,184,0,0.14)" : "rgba(57,255,20,0.14)",
                        color: item.type === "charge" ? "var(--coin)" : "var(--ok)",
                      }}
                    >
                      {item.type === "charge" ? `-${item.amount}c` : `+${item.amount}tix`}
                    </span>
                    <span className={`font-semibold truncate ${item.undone ? "line-through opacity-50" : "text-white"}`}>
                      {item.playerName}
                    </span>
                    <span className="truncate hidden sm:inline" style={{ color: "var(--dim)" }}>
                      {item.label} · {item.time}
                    </span>
                  </div>
                  {item.undone ? (
                    <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--dim)" }}>
                      Undone
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleUndoStationEntry(item.id)}
                      className="btn btn-secondary text-[11px] px-2.5 py-1 shrink-0"
                      style={{ minHeight: "28px" }}
                    >
                      ↩ Undo
                    </button>
                  )}
                </li>
              ))}
            </ul>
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
    </>
    </HostLock>
  );
}
