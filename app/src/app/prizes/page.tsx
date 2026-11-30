"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  getCard,
  redeemPrizeAtomic,
  adjustTickets,
  ArcadeCard,
  subscribeInventory,
  setPrizeStock,
  restockPrize,
  subscribeLiveAuction,
  placeAuctionBid,
  LiveAuctionState,
  subscribeMysteryConfig,
  saveMysteryConfig,
  openMysteryCrate,
  subscribeEventBanner,
  consumeCardVoucher,
  computeDiscountedCost,
  CardVoucher,
  MysteryCrateConfig,
  MysteryPoolItem,
} from "@/lib/cards";
import QrCameraScanner from "@/components/QrCameraScanner";
import HostLock from "@/components/HostLock";
import { useCatalog } from "@/lib/useCatalog";
import {
  hapticSuccess,
  hapticError,
  hapticTap,
  playTapSound,
  playTabSound,
  playScanSound,
  playRedeemSound,
  playCoinSound,
  playErrorSound,
} from "@/lib/audio";

interface PrizeItem {
  id: string;
  name: string;
  cost: number;
  icon: string;
  description?: string;
  category?: string;
  stock?: number;
}

type PrizeStep = "scan" | "browse" | "done";
type PrizeTab = "prizes" | "auction" | "mystery";

interface RedemptionReceipt {
  itemLabel: string;
  itemIcon: string;
  ticketsSpent: number;
  remainingTickets: number;
  detail?: string;
}

const PRIZE_STEPS: { key: PrizeStep; label: string }[] = [
  { key: "scan", label: "Scan Pass" },
  { key: "browse", label: "Showcase" },
  { key: "done", label: "Receipt" },
];

export default function PrizesPage() {
  const { rewards: prizes } = useCatalog();
  const [step, setStep] = useState<PrizeStep>("scan");
  const [activeTab, setActiveTab] = useState<PrizeTab>("prizes");
  const [lastReceipt, setLastReceipt] = useState<RedemptionReceipt | null>(null);

  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [customTickets, setCustomTickets] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);
  const [inventory, setInventory] = useState<Record<string, number>>({});

  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [setupVals, setSetupVals] = useState<Record<string, string>>({});
  const [savingStockId, setSavingStockId] = useState<string | null>(null);

  const [auction, setAuction] = useState<LiveAuctionState | null>(null);
  const [bidInput, setBidInput] = useState("");
  const [bidding, setBidding] = useState(false);
  const [auctionNow, setAuctionNow] = useState(0);

  const [mysteryCfg, setMysteryCfg] = useState<MysteryCrateConfig>({
    costTickets: 100,
    mode: "all",
    selectedPrizeIds: [],
  });
  const [mysterySpinning, setMysterySpinning] = useState(false);
  const [mysteryResult, setMysteryResult] = useState<MysteryPoolItem | null>(null);
  const [mysteryConfigOpen, setMysteryConfigOpen] = useState(false);
  const [eventPrizeDiscount, setEventPrizeDiscount] = useState(0);
  const [selectedPrizeVoucherId, setSelectedPrizeVoucherId] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeInventory((inv) => {
      setInventory(inv);
    });
    const unsubAuction = subscribeLiveAuction(setAuction);
    const unsubMystery = subscribeMysteryConfig(setMysteryCfg);
    const unsubBanner = subscribeEventBanner((b) => {
      setEventPrizeDiscount(Math.max(0, Math.min(100, b?.prizeDiscountPercent ?? 0)));
    });
    setAuctionNow(Date.now());
    const tick = setInterval(() => setAuctionNow(Date.now()), 1000);
    return () => {
      unsubscribe();
      unsubAuction();
      unsubMystery();
      unsubBanner();
      clearInterval(tick);
    };
  }, []);

  function showToast(msg: string, ok: boolean) {
    setToast({ msg, ok });
    if (!ok) {
      hapticError();
      playErrorSound();
    }
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), ok ? 3500 : 5000);
  }

  function resetToScan(openCamera = false) {
    playTapSound();
    hapticTap();
    setCard(null);
    setCardId("");
    setCustomTickets("");
    setLastReceipt(null);
    setMysteryResult(null);
    setStep("scan");
    if (openCamera && !keepCameraOpen) {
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
        setCard(null);
        return;
      }
      playScanSound();
      hapticSuccess();
      setCard(found);
      setLastReceipt(null);
      setMysteryResult(null);
      setActiveTab("prizes");
      setStep("browse");
      showToast(`Loaded ${found.name}'s ticket balance: ${found.tickets} tickets.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Lookup failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handlePlaceBid(amount: number) {
    if (!card) return;
    setBidding(true);
    try {
      const res = await placeAuctionBid(card.id, amount);
      hapticSuccess();
      playCoinSound();
      setBidInput("");
      showToast(`🔨 Bid placed! ${res.bidderName} leads at ${res.bidAmount} tix`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Bid failed", false);
    } finally {
      setBidding(false);
    }
  }

  async function handleOpenMysteryCrate(freeVoucherId?: string) {
    if (!card || mysterySpinning) return;
    const inStockPrizes: MysteryPoolItem[] = prizes
      .filter((p) => (inventory[p.id] ?? p.stock ?? 0) > 0)
      .filter((p) => mysteryCfg.mode === "all" || mysteryCfg.selectedPrizeIds.includes(p.id))
      .map((p) => ({ type: "prize", prizeId: p.id, label: p.name, icon: p.icon }));

    const pool: MysteryPoolItem[] =
      mysteryCfg.mode === "selected" && inStockPrizes.length > 0
        ? inStockPrizes
        : [
            ...inStockPrizes,
            { type: "tickets", label: "+150 Bonus Tickets", icon: "🎟️", amount: 150 },
            { type: "coins", label: "+100 Bonus Coins", icon: "🪙", amount: 100 },
          ];

    if (pool.length === 0) {
      showToast("No in-stock prizes in the Mystery Crate pool!", false);
      return;
    }

    setMysterySpinning(true);
    setMysteryResult(null);
    hapticTap();
    await new Promise((r) => setTimeout(r, 1200));

    try {
      const res = await openMysteryCrate(card.id, mysteryCfg.costTickets, pool, freeVoucherId);
      setCard((prev) =>
        prev
          ? {
              ...prev,
              tickets: res.newTickets,
              coins: res.newCoins,
              ...(res.remainingVouchers ? { vouchers: res.remainingVouchers } : {}),
            }
          : prev
      );
      setMysteryResult(res.reward);
      hapticSuccess();
      playRedeemSound();
      const spent = freeVoucherId ? 0 : mysteryCfg.costTickets;
      setLastReceipt({
        itemLabel: res.reward.label,
        itemIcon: res.reward.icon,
        ticketsSpent: spent,
        remainingTickets: res.newTickets,
        detail: freeVoucherId ? "Free Mystery Crate Voucher" : "Mystery Crate Reward",
      });
      setStep("done");
      showToast(`🎁 Mystery Crate: Won ${res.reward.icon} ${res.reward.label}!`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Mystery Crate failed", false);
    } finally {
      setMysterySpinning(false);
    }
  }

  const prizeDiscountVouchers: CardVoucher[] = (card?.vouchers ?? []).filter(
    (v) => v.type === "prize_discount"
  );
  const freeCrateVouchers: CardVoucher[] = (card?.vouchers ?? []).filter(
    (v) => v.type === "free_crate"
  );
  const activePrizeVoucher =
    prizeDiscountVouchers.find((v) => v.id === selectedPrizeVoucherId) ?? null;

  function getEffectivePrizeCost(baseCost: number): number {
    let c = eventPrizeDiscount > 0
      ? computeDiscountedCost(baseCost, { percent: eventPrizeDiscount })
      : baseCost;
    if (activePrizeVoucher) {
      c = computeDiscountedCost(
        c,
        activePrizeVoucher.unit === "flat"
          ? { flat: activePrizeVoucher.value }
          : { percent: activePrizeVoucher.value }
      );
    }
    return Math.max(1, c);
  }

  async function handleRedeem(rawCost: number, prizeId: string, prizeName: string, prizeIcon: string) {
    if (!card) return;
    const cost = getEffectivePrizeCost(rawCost);
    const currentStock = inventory[prizeId] ?? prizes.find((p) => p.id === prizeId)?.stock ?? 0;
    if (currentStock <= 0) {
      showToast(`${prizeName} is OUT OF STOCK!`, false);
      return;
    }
    if (card.tickets < cost) {
      showToast(`Not enough tickets. Needs ${cost}, has ${card.tickets}.`, false);
      return;
    }

    setLoading(true);
    try {
      const { newBalance, newStock } = await redeemPrizeAtomic(
        card.id,
        prizeId,
        cost,
        `Prize: ${prizeName}`,
        currentStock
      );
      let updatedVouchers = card.vouchers;
      if (activePrizeVoucher) {
        updatedVouchers = await consumeCardVoucher(
          card.id,
          activePrizeVoucher.id,
          `Used ${activePrizeVoucher.label} on ${prizeName}`
        );
        setSelectedPrizeVoucherId(null);
      }
      setCard((prev) =>
        prev
          ? { ...prev, tickets: newBalance, ...(updatedVouchers ? { vouchers: updatedVouchers } : {}) }
          : prev
      );
      hapticSuccess();
      playRedeemSound();
      setLastReceipt({
        itemLabel: prizeName,
        itemIcon: prizeIcon,
        ticketsSpent: cost,
        remainingTickets: newBalance,
        detail: `${newStock} left in stock`,
      });
      setStep("done");
      showToast(`Redeemed ${prizeName}! Spent ${cost} tickets. (${newStock} left in stock)`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Redemption failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomRedeem(cost: number) {
    if (!card) return;
    if (card.tickets < cost) {
      showToast(`Not enough tickets. Needs ${cost}, has ${card.tickets}.`, false);
      return;
    }

    setLoading(true);
    try {
      const { newBalance } = await adjustTickets(card.id, -cost, `Custom Reward (${cost} tickets)`);
      setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
      setCustomTickets("");
      hapticSuccess();
      playRedeemSound();
      setLastReceipt({
        itemLabel: "Custom Ticket Reward",
        itemIcon: "🎟️",
        ticketsSpent: cost,
        remainingTickets: newBalance,
        detail: "Manual ticket deduction",
      });
      setStep("done");
      showToast(`Redeemed custom reward! Spent ${cost} tickets. Remaining: ${newBalance}.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Redemption failed", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetAllStock() {
    if (!window.confirm("Are you sure you want to reset all prize stocks to 0?")) return;
    setLoading(true);
    try {
      for (const p of prizes) {
        await setPrizeStock(p.id, 0);
      }
      setSetupVals({});
      showToast("All prize stock counts set to 0 (Out of Stock).", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Reset failed", false);
    } finally {
      setLoading(false);
    }
  }

  const lowStockAlerts = prizes
    .map((p) => ({ ...p, rem: inventory[p.id] ?? p.stock ?? 0 }))
    .filter((p) => p.rem <= 3);

  const stepIndex = PRIZE_STEPS.findIndex((s) => s.key === step);
  const auctionActive = Boolean(auction?.active && !auction.settled);

  return (
    <HostLock screenTitle="Prize Counter" screenKey="prizes">
      <div
        className="min-h-dvh flex flex-col relative"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(251, 113, 133, 0.13), transparent 70%)",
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

        {/* Vitrine Header */}
        <header
          className="sticky top-[45px] z-30 border-b backdrop-blur-md"
          style={{
            background: "rgba(9, 10, 13, 0.88)",
            borderColor: "rgba(251, 113, 133, 0.25)",
          }}
        >
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="btn btn-secondary text-xs px-3.5"
              style={{ minHeight: "38px" }}
              id="prizes-back"
            >
              ← Hub
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: "var(--secondary)", boxShadow: "0 0 8px var(--secondary)" }}
              />
              <span className="font-arcade text-sm sm:text-base text-white truncate tracking-wide">
                PRIZE <span style={{ color: "var(--secondary)" }}>VITRINE</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                playTapSound();
                setInventoryOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-mono font-bold shrink-0 cursor-pointer active:scale-[0.96] transition-[background-color,border-color,transform]"
              style={{
                minHeight: "38px",
                background: "rgba(251, 113, 133, 0.1)",
                border: "1px solid rgba(251, 113, 133, 0.3)",
                color: "var(--secondary)",
              }}
            >
              ⚙ Stock
            </button>
          </div>
        </header>

        <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-5xl w-full mx-auto gap-6 animate-panel-in">
          {/* Hardware LED Step Rail */}
          <div className="max-w-md w-full mx-auto flex items-center justify-between gap-2 px-2">
            {PRIZE_STEPS.map((s, idx) => {
              const isComplete = idx < stepIndex;
              const isActive = idx === stepIndex;
              return (
                <div key={s.key} className="flex items-center flex-1 last:flex-none gap-2">
                  <div className="flex items-center gap-2 shrink-0">
                    <div
                      className="w-7 h-7 rounded-md flex items-center justify-center font-mono text-xs font-bold transition-[background-color,border-color,color,box-shadow]"
                      style={{
                        background: isActive
                          ? "var(--secondary)"
                          : isComplete
                          ? "rgba(34, 197, 94, 0.18)"
                          : "#111318",
                        border: `1px solid ${
                          isActive
                            ? "var(--secondary)"
                            : isComplete
                            ? "var(--ok)"
                            : "rgba(255,255,255,0.12)"
                        }`,
                        color: isActive ? "#090a0d" : isComplete ? "var(--ok)" : "var(--dim)",
                        boxShadow: isActive ? "0 0 14px -2px rgba(251, 113, 133, 0.65)" : "none",
                      }}
                    >
                      {isComplete ? "✓" : idx + 1}
                    </div>
                    <span
                      className="label-caps hidden sm:inline"
                      style={{
                        fontSize: "10px",
                        color: isActive ? "#fff" : isComplete ? "var(--ok)" : "var(--dim)",
                      }}
                    >
                      {s.label}
                    </span>
                  </div>
                  {idx < PRIZE_STEPS.length - 1 && (
                    <div
                      className="h-0.5 flex-1 rounded-full"
                      style={{
                        background: isComplete ? "var(--ok)" : "rgba(255, 255, 255, 0.08)",
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* STEP 1: SCAN */}
          {step === "scan" && (
            <div className="flex flex-col gap-5 max-w-xl w-full mx-auto my-auto py-2 animate-panel-in">
              {lowStockAlerts.length > 0 && (
                <section
                  className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border"
                  style={{
                    background: "rgba(245, 158, 11, 0.08)",
                    borderColor: "rgba(245, 158, 11, 0.35)",
                  }}
                >
                  <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                    ⚠️ Showcase Alerts
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                    {lowStockAlerts.map((a) => (
                      <span
                        key={a.id}
                        className="px-2 py-0.5 rounded border"
                        style={{
                          background: "#090a0d",
                          borderColor: a.rem === 0 ? "var(--err)" : "var(--coin)",
                          color: a.rem === 0 ? "var(--err)" : "var(--coin)",
                        }}
                      >
                        {a.icon} {a.name}: {a.rem === 0 ? "SOLD OUT" : `${a.rem} left`}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* Showcase Pass Reader Bezel */}
              <section
                className="rounded-2xl overflow-hidden shadow-2xl"
                style={{
                  background: "linear-gradient(180deg, #191620 0%, #101117 100%)",
                  border: "1px solid rgba(251, 113, 133, 0.35)",
                  boxShadow: "0 20px 50px -20px rgba(251, 113, 133, 0.25)",
                }}
              >
                <div
                  className="px-5 py-3 flex items-center justify-between border-b"
                  style={{
                    background: "rgba(251, 113, 133, 0.08)",
                    borderColor: "rgba(251, 113, 133, 0.2)",
                  }}
                >
                  <span className="label-caps" style={{ color: "var(--secondary)" }}>
                    🎟️ Ticket Counter · Pass Reader
                  </span>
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
                      background: keepCameraOpen ? "rgba(251, 113, 133, 0.2)" : "rgba(255, 255, 255, 0.05)",
                      color: keepCameraOpen ? "var(--secondary)" : "var(--muted)",
                      border: `1px solid ${keepCameraOpen ? "var(--secondary)" : "rgba(255, 255, 255, 0.12)"}`,
                    }}
                  >
                    {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
                  </button>
                </div>

                <div className="p-5 sm:p-6 flex flex-col gap-4">
                  <div className="text-center">
                    <h2 className="font-arcade text-xl text-white">Scan Player Pass</h2>
                    <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                      Check ticket balance to unlock the prize vitrine, live auction, or mystery crate.
                    </p>
                  </div>

                  {keepCameraOpen ? (
                    <QrCameraScanner
                      isOpen={true}
                      inline={true}
                      continuous={true}
                      onClose={() => setKeepCameraOpen(false)}
                      onScan={(code) => {
                        if (card && card.id === code) return;
                        handleLookup(code);
                      }}
                      title="Prizes — Always-On Scanner"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        playTapSound();
                        setIsCameraOpen(true);
                      }}
                      className="w-full rounded-xl py-4 px-5 font-arcade text-base font-bold flex items-center justify-center gap-2.5 cursor-pointer active:scale-[0.96] transition-[transform,filter]"
                      style={{
                        minHeight: "58px",
                        background: "linear-gradient(135deg, #fb7185 0%, #e11d48 100%)",
                        color: "#fff",
                        borderBottom: "4px solid #9f1239",
                        boxShadow: "0 10px 25px -8px rgba(251, 113, 133, 0.55)",
                      }}
                      id="prizes-camera-btn"
                    >
                      <span className="text-xl">📷</span>
                      <span>Scan Player Card QR</span>
                    </button>
                  )}

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
                    <span className="label-caps" style={{ color: "var(--dim)" }}>
                      or manual ID
                    </span>
                    <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
                  </div>

                  <div className="flex gap-2">
                    <input
                      id="prizes-card-id"
                      type="text"
                      value={cardId}
                      onChange={(e) => setCardId(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleLookup()}
                      placeholder="Card ID / Scan result"
                      className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => handleLookup()}
                      disabled={loading || !cardId.trim()}
                      className="btn btn-secondary px-5 text-xs shrink-0 active:scale-[0.96]"
                    >
                      {loading ? "…" : "Look Up"}
                    </button>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* STEP 2: BROWSE & REDEEM */}
          {step === "browse" && card && (
            <div className="flex flex-col gap-5 animate-panel-in">
              {/* Low Stock Alert Banner (browse step) */}
              {lowStockAlerts.length > 0 && (
                <section
                  className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border"
                  style={{
                    background: "rgba(245, 158, 11, 0.08)",
                    borderColor: "rgba(245, 158, 11, 0.35)",
                  }}
                >
                  <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                    ⚠️ Showcase Alerts
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                    {lowStockAlerts.map((a) => (
                      <span
                        key={a.id}
                        className="px-2 py-0.5 rounded border"
                        style={{
                          background: "#090a0d",
                          borderColor: a.rem === 0 ? "var(--err)" : "var(--coin)",
                          color: a.rem === 0 ? "var(--err)" : "var(--coin)",
                        }}
                      >
                        {a.icon} {a.name}: {a.rem === 0 ? "SOLD OUT" : `${a.rem} left`}
                      </span>
                    ))}
                  </div>
                </section>
              )}

              {/* Ticket Counter LED Display */}
              <section
                className="rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4"
                style={{
                  background: "linear-gradient(135deg, #17121b 0%, #0d0e14 100%)",
                  border: "1px solid rgba(251, 113, 133, 0.45)",
                  boxShadow: "0 12px 32px -14px rgba(251, 113, 133, 0.35)",
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    id="prizes-clear-card"
                    onClick={() => resetToScan(false)}
                    className="btn btn-secondary text-xs px-3 shrink-0 active:scale-[0.96]"
                    style={{ minHeight: "38px" }}
                  >
                    ← Switch
                  </button>
                  <div className="min-w-0">
                    <span className="label-caps block" style={{ fontSize: "9px", color: "var(--secondary)" }}>
                      Active Pass
                    </span>
                    <span className="font-arcade text-lg sm:text-xl text-white truncate block">
                      {card.name || "Player Card"}
                    </span>
                    <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
                      #{card.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                </div>

                <div
                  className="px-4 py-2.5 rounded-xl flex items-baseline gap-2.5 shrink-0"
                  style={{
                    background: "#07080c",
                    border: "1px solid rgba(251, 113, 133, 0.35)",
                  }}
                >
                  <span
                    className="font-mono font-bold text-3xl sm:text-4xl leading-none"
                    style={{ color: "var(--secondary)" }}
                  >
                    {card.tickets}
                  </span>
                  <span className="label-caps" style={{ fontSize: "10px", color: "var(--muted)" }}>
                    TIX
                  </span>
                </div>
              </section>

              {/* Vitrine Mode Tabs */}
              <div
                className="grid grid-cols-3 gap-1.5 p-1.5 rounded-xl max-w-xl"
                style={{ background: "#0d0e14", border: "1px solid rgba(255, 255, 255, 0.08)" }}
              >
                {(
                  [
                    { id: "prizes", label: "🎁 Showcase", badge: null },
                    { id: "auction", label: "🔨 Auction", badge: auctionActive ? "LIVE" : null },
                    { id: "mystery", label: "🎲 Crate", badge: `${mysteryCfg.costTickets}` },
                  ] as const
                ).map((tab) => {
                  const isSelected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        playTabSound();
                        setActiveTab(tab.id);
                      }}
                      className="py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-[background-color,color,transform] cursor-pointer active:scale-[0.96]"
                      style={{
                        background: isSelected ? "rgba(251, 113, 133, 0.16)" : "transparent",
                        border: isSelected ? "1px solid rgba(251, 113, 133, 0.45)" : "1px solid transparent",
                        color: isSelected ? "#fff" : "var(--muted)",
                      }}
                    >
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{
                            fontSize: "9px",
                            background: tab.id === "auction" ? "rgba(245, 158, 11, 0.22)" : "rgba(167, 139, 250, 0.2)",
                            color: tab.id === "auction" ? "var(--coin)" : "#c4b5fd",
                          }}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* TAB: PRIZES VITRINE */}
              {activeTab === "prizes" && (
                <div className="flex flex-col gap-5 animate-panel-in">
                  {(eventPrizeDiscount > 0 || prizeDiscountVouchers.length > 0) && (
                    <div
                      className="p-3.5 rounded-2xl flex flex-col gap-2"
                      style={{ background: "rgba(251, 113, 133, 0.08)", border: "1px solid rgba(251, 113, 133, 0.3)" }}
                    >
                      {eventPrizeDiscount > 0 && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold" style={{ color: "var(--secondary)" }}>
                            🎁 Live Event Prize Sale Active
                          </span>
                          <span className="font-mono font-bold" style={{ color: "var(--ok)" }}>
                            {eventPrizeDiscount}% OFF ALL PRIZES
                          </span>
                        </div>
                      )}
                      {prizeDiscountVouchers.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <span className="label-caps" style={{ fontSize: "9px", color: "var(--secondary)" }}>
                            🎟️ Prize Discount Vouchers ({prizeDiscountVouchers.length}) — Tap to Apply
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {prizeDiscountVouchers.map((v) => {
                              const selected = selectedPrizeVoucherId === v.id;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => {
                                    playTapSound();
                                    setSelectedPrizeVoucherId(selected ? null : v.id);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-[transform,background-color,border-color,color]"
                                  style={{
                                    background: selected ? "var(--secondary)" : "#090a0d",
                                    color: selected ? "#090a0d" : "var(--secondary)",
                                    border: `1px solid ${selected ? "var(--secondary)" : "rgba(251, 113, 133, 0.45)"}`,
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

                  <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {prizes.map((p) => {
                      const currentStock = inventory[p.id] ?? p.stock ?? 0;
                      const isOutOfStock = currentStock <= 0;
                      const effectiveCost = getEffectivePrizeCost(p.cost);
                      const canAfford = card.tickets >= effectiveCost;
                      const canRedeem = canAfford && !isOutOfStock;

                      return (
                        <li
                          key={p.id}
                          className="rounded-2xl overflow-hidden flex flex-col justify-between transition-[transform,border-color,opacity,box-shadow]"
                          style={{
                            background: "linear-gradient(180deg, #171923 0%, #101219 100%)",
                            border: `1px solid ${
                              isOutOfStock
                                ? "rgba(239, 68, 68, 0.4)"
                                : canRedeem
                                ? "rgba(251, 113, 133, 0.45)"
                                : "rgba(255, 255, 255, 0.08)"
                            }`,
                            boxShadow: canRedeem ? "0 10px 28px -14px rgba(251, 113, 133, 0.3)" : "none",
                            opacity: !canAfford && !isOutOfStock ? 0.6 : 1,
                          }}
                        >
                          {/* Vitrine Spotlight Header */}
                          <div
                            className="px-4 pt-4 pb-3 flex items-center justify-between gap-2 border-b"
                            style={{
                              background: canRedeem
                                ? "radial-gradient(circle at top, rgba(251,113,133,0.14), transparent 75%)"
                                : "rgba(255,255,255,0.02)",
                              borderColor: "rgba(255,255,255,0.06)",
                            }}
                          >
                            <div
                              className="w-14 h-14 rounded-xl flex items-center justify-center text-3xl shrink-0"
                              style={{
                                background: "#090a0d",
                                border: "1px solid rgba(255, 255, 255, 0.1)",
                                boxShadow: "inset 0 2px 10px rgba(0,0,0,0.6)",
                              }}
                            >
                              {p.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className="font-arcade text-base text-white leading-tight block truncate">
                                {p.name}
                              </span>
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                {p.category && (
                                  <span
                                    className="label-caps px-1.5 py-0.5 rounded"
                                    style={{
                                      fontSize: "9px",
                                      background: "rgba(255,255,255,0.06)",
                                      color: "var(--muted)",
                                    }}
                                  >
                                    {p.category}
                                  </span>
                                )}
                                <span
                                  className="label-caps px-1.5 py-0.5 rounded flex items-center gap-1"
                                  style={{
                                    fontSize: "9px",
                                    background: isOutOfStock
                                      ? "rgba(239, 68, 68, 0.16)"
                                      : currentStock <= 3
                                      ? "rgba(245, 158, 11, 0.16)"
                                      : "rgba(34, 197, 94, 0.14)",
                                    color: isOutOfStock
                                      ? "var(--err)"
                                      : currentStock <= 3
                                      ? "var(--coin)"
                                      : "var(--ok)",
                                  }}
                                >
                                  <span>●</span>
                                  <span>{isOutOfStock ? "SOLD OUT" : `${currentStock} left`}</span>
                                </span>
                              </div>
                            </div>
                          </div>

                          {p.description && (
                            <p className="px-4 pt-2.5 text-xs line-clamp-2" style={{ color: "var(--muted)" }}>
                              {p.description}
                            </p>
                          )}

                          {/* Tactile Counter Bar */}
                          <div className="p-4 flex items-center justify-between gap-2 mt-auto">
                            <div>
                              <div className="flex items-baseline gap-1.5">
                                <span className="font-mono font-bold text-xl leading-none block" style={{ color: "var(--secondary)" }}>
                                  {effectiveCost}
                                </span>
                                {effectiveCost !== p.cost && (
                                  <span className="font-mono text-xs line-through" style={{ color: "var(--dim)" }}>
                                    {p.cost}
                                  </span>
                                )}
                              </div>
                              <span className="label-caps" style={{ fontSize: "8px", color: "var(--dim)" }}>
                                TICKETS
                              </span>
                            </div>

                            <button
                              id={`prizes-redeem-${p.id}`}
                              onClick={() => handleRedeem(p.cost, p.id, p.name, p.icon)}
                              disabled={loading || !canRedeem}
                              className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer active:scale-[0.96] disabled:opacity-45 disabled:cursor-not-allowed transition-[transform,filter]"
                              style={{
                                minHeight: "40px",
                                background: canRedeem
                                  ? "linear-gradient(135deg, #fb7185 0%, #e11d48 100%)"
                                  : "#1c1f2a",
                                color: canRedeem ? "#fff" : "var(--muted)",
                                borderBottom: canRedeem ? "3px solid #9f1239" : "3px solid #111318",
                              }}
                            >
                              {isOutOfStock
                                ? "Out of Stock"
                                : canAfford
                                ? "Claim Prize"
                                : `Need ${effectiveCost - card.tickets}`}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Custom Ticket Deduction */}
                  <section
                    className="rounded-2xl p-4 sm:p-5 flex flex-col gap-3 max-w-xl w-full"
                    style={{ background: "#111318", border: "1px solid rgba(255,255,255,0.1)" }}
                  >
                    <label htmlFor="prizes-custom" className="label-caps" style={{ color: "var(--muted)" }}>
                      Manual Ticket Deduction
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="prizes-custom"
                        type="number"
                        min={1}
                        value={customTickets}
                        onChange={(e) => setCustomTickets(e.target.value)}
                        placeholder="Ticket amount"
                        className="flex-1 min-w-0 px-4 py-2.5 text-base font-mono"
                      />
                      <button
                        id="prizes-redeem-btn"
                        onClick={() => {
                          const amt = parseInt(customTickets, 10);
                          if (amt > 0) handleCustomRedeem(amt);
                        }}
                        disabled={
                          loading ||
                          !customTickets ||
                          parseInt(customTickets, 10) <= 0 ||
                          card.tickets < parseInt(customTickets, 10)
                        }
                        className="btn btn-primary px-5 shrink-0 active:scale-[0.96]"
                        style={{ minHeight: "44px" }}
                      >
                        Deduct
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/* TAB: AUCTION */}
              {activeTab === "auction" && (
                <div className="animate-panel-in">
                  {auction?.active && !auction.settled ? (
                    <section
                      className="rounded-2xl p-5 sm:p-6 flex flex-col gap-4 max-w-2xl"
                      style={{
                        border: "1px solid rgba(245, 158, 11, 0.5)",
                        background: "linear-gradient(180deg, rgba(245, 158, 11, 0.09) 0%, #101218 100%)",
                      }}
                    >
                      {(() => {
                        const secsLeft = Math.max(
                          0,
                          Math.floor((new Date(auction.endsAtIso).getTime() - auctionNow) / 1000)
                        );
                        const minBid = auction.highestBidderId ? auction.currentBid + 10 : auction.startingBid;
                        return (
                          <>
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-3">
                                <div
                                  className="w-12 h-12 rounded-xl flex items-center justify-center text-3xl"
                                  style={{ background: "#090a0d", border: "1px solid rgba(245, 158, 11, 0.35)" }}
                                >
                                  {auction.itemIcon}
                                </div>
                                <div>
                                  <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                                    🔨 Live Ticket Auction
                                  </span>
                                  <h3 className="font-arcade text-xl text-white leading-tight">{auction.itemName}</h3>
                                </div>
                              </div>
                              <div className="flex items-center gap-3 min-w-0 max-w-full">
                                <div className="text-right min-w-0">
                                  <span className="label-caps block truncate max-w-[200px]" style={{ fontSize: "9px", color: "var(--muted)" }}>
                                    {auction.highestBidderId ? `Lead: ${auction.highestBidderName}` : "Starting Bid"}
                                  </span>
                                  <span className="font-mono font-bold text-2xl" style={{ color: "var(--coin)" }}>
                                    {auction.currentBid} tix
                                  </span>
                                </div>
                                <span
                                  className="font-mono font-bold text-sm px-3 py-1.5 rounded-lg"
                                  style={{
                                    background: secsLeft <= 15 ? "rgba(239,68,68,0.2)" : "#090a0d",
                                    color: secsLeft <= 15 ? "var(--err)" : "var(--primary)",
                                    border: "1px solid rgba(255,255,255,0.12)",
                                  }}
                                >
                                  {secsLeft > 0 ? `${secsLeft}s` : "ENDED"}
                                </span>
                              </div>
                            </div>

                            {secsLeft > 0 ? (
                              <div className="flex items-center gap-2 flex-wrap pt-3 border-t" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                                {[minBid, minBid + 20, minBid + 50].map((amt) => (
                                  <button
                                    key={amt}
                                    type="button"
                                    onClick={() => handlePlaceBid(amt)}
                                    disabled={bidding || card.tickets < amt}
                                    className="px-3.5 py-2 rounded-lg text-xs font-mono font-bold cursor-pointer disabled:opacity-40 active:scale-[0.96]"
                                    style={{
                                      background: "rgba(245, 158, 11, 0.16)",
                                      border: "1px solid rgba(245, 158, 11, 0.45)",
                                      borderBottom: "3px solid rgba(180, 83, 9, 0.8)",
                                      color: "var(--coin)",
                                    }}
                                  >
                                    Bid {amt} tix
                                  </button>
                                ))}
                                <div className="flex gap-1.5 ml-auto">
                                  <input
                                    type="number"
                                    min={minBid}
                                    value={bidInput}
                                    onChange={(e) => setBidInput(e.target.value)}
                                    placeholder={`≥ ${minBid}`}
                                    className="w-24 px-2.5 py-1.5 text-xs font-mono"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handlePlaceBid(Number(bidInput))}
                                    disabled={bidding || !bidInput || Number(bidInput) < minBid || card.tickets < Number(bidInput)}
                                    className="btn btn-primary px-3 py-1.5 text-xs active:scale-[0.96]"
                                  >
                                    Place Bid
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs font-mono" style={{ color: "var(--coin)" }}>
                                Auction timer ended — Host can settle in Admin → Events.
                              </p>
                            )}
                          </>
                        );
                      })()}
                    </section>
                  ) : (
                    <section
                      className="rounded-2xl p-6 flex items-center justify-between gap-3 flex-wrap max-w-2xl"
                      style={{ border: "1px solid rgba(245, 158, 11, 0.25)", background: "#111318" }}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-2xl opacity-80">🔨</span>
                        <div>
                          <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                            Live Ticket Auction
                          </span>
                          <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                            No auction running right now — Host can start one in{" "}
                            <Link href="/admin" className="underline" style={{ color: "var(--coin)" }}>
                              Admin → Events
                            </Link>
                            .
                          </p>
                        </div>
                      </div>
                      <span
                        className="label-caps px-2.5 py-1 rounded"
                        style={{
                          fontSize: "9px",
                          background: "rgba(255, 255, 255, 0.05)",
                          color: "var(--dim)",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                        }}
                      >
                        Standby
                      </span>
                    </section>
                  )}
                </div>
              )}

              {/* TAB: MYSTERY CRATE */}
              {activeTab === "mystery" && (
                <section
                  className="rounded-2xl p-5 sm:p-6 flex flex-col gap-4 max-w-2xl animate-panel-in"
                  style={{
                    border: "1px solid rgba(167, 139, 250, 0.45)",
                    background: "linear-gradient(180deg, rgba(167, 139, 250, 0.1) 0%, #101218 100%)",
                  }}
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-3xl"
                        style={{ background: "#090a0d", border: "1px solid rgba(167, 139, 250, 0.4)" }}
                      >
                        {mysterySpinning ? "✨" : "🎁"}
                      </div>
                      <div>
                        <span className="label-caps" style={{ color: "#c4b5fd", fontSize: "10px" }}>
                          Mystery Prize Crate
                        </span>
                        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                          {mysteryCfg.mode === "selected"
                            ? `Curated pool (${mysteryCfg.selectedPrizeIds.length} pre-selected prizes)`
                            : "Random from all in-stock prizes + bonus coins/tickets"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setMysteryConfigOpen((o) => !o);
                        }}
                        className="px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer active:scale-[0.96]"
                        style={{
                          background: "rgba(255,255,255,0.06)",
                          border: "1px solid rgba(255,255,255,0.12)",
                          color: "var(--muted)",
                        }}
                      >
                        ⚙ Configure
                      </button>
                      {freeCrateVouchers.length > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenMysteryCrate(freeCrateVouchers[0].id)}
                          disabled={mysterySpinning}
                          className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-40 active:scale-[0.96]"
                          style={{
                            minHeight: "40px",
                            background: "linear-gradient(135deg, #22c55e 0%, #16a34a 100%)",
                            color: "#090a0d",
                            borderBottom: "3px solid #14532d",
                          }}
                        >
                          {mysterySpinning
                            ? "🎲 Spinning…"
                            : `🎟️ Use Free Crate (${freeCrateVouchers.length})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenMysteryCrate()}
                        disabled={mysterySpinning || card.tickets < mysteryCfg.costTickets}
                        className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-40 active:scale-[0.96]"
                        style={{
                          minHeight: "40px",
                          background: "linear-gradient(135deg, #a78bfa 0%, #7c3aed 100%)",
                          color: "#fff",
                          borderBottom: "3px solid #5b21b6",
                        }}
                      >
                        {mysterySpinning
                          ? "🎲 Spinning…"
                          : `🎲 Open Crate (${mysteryCfg.costTickets} tix)`}
                      </button>
                    </div>
                  </div>

                  {mysteryResult && (
                    <div
                      className="px-3 py-2 rounded-lg flex items-center justify-between text-xs font-bold"
                      style={{
                        background: "rgba(34, 197, 94, 0.12)",
                        border: "1px solid rgba(34, 197, 94, 0.4)",
                        color: "var(--ok)",
                      }}
                    >
                      <span>
                        🎉 Crate Opened! Awarded: {mysteryResult.icon} {mysteryResult.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => setMysteryResult(null)}
                        className="text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  {mysteryConfigOpen && (
                    <div
                      className="pt-3 border-t flex flex-col gap-3"
                      style={{ borderColor: "rgba(255,255,255,0.08)" }}
                    >
                      <div className="flex items-center gap-3 flex-wrap">
                        <label className="text-xs flex items-center gap-2" style={{ color: "var(--muted)" }}>
                          Ticket Cost:
                          <input
                            type="number"
                            min={10}
                            step={10}
                            value={mysteryCfg.costTickets}
                            onChange={(e) =>
                              void saveMysteryConfig({
                                ...mysteryCfg,
                                costTickets: Math.max(10, Number(e.target.value) || 100),
                              })
                            }
                            className="w-20 px-2 py-1 text-xs font-mono"
                          />
                        </label>

                        <div className="flex gap-1.5">
                          {(
                            [
                              { id: "all", label: "🎲 Random from All" },
                              { id: "selected", label: "🎯 Pre-Selected Gift Pool" },
                            ] as const
                          ).map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => void saveMysteryConfig({ ...mysteryCfg, mode: m.id })}
                              className="px-2.5 py-1 rounded text-xs font-semibold cursor-pointer active:scale-[0.96]"
                              style={{
                                background: mysteryCfg.mode === m.id ? "rgba(167, 139, 250, 0.2)" : "#090a0d",
                                border: `1px solid ${mysteryCfg.mode === m.id ? "#a78bfa" : "var(--border)"}`,
                                color: mysteryCfg.mode === m.id ? "#ede9fe" : "var(--muted)",
                              }}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {mysteryCfg.mode === "selected" && (
                        <div className="flex flex-wrap gap-1.5">
                          {prizes.map((p) => {
                            const selected = mysteryCfg.selectedPrizeIds.includes(p.id);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => {
                                  const next = selected
                                    ? mysteryCfg.selectedPrizeIds.filter((id) => id !== p.id)
                                    : [...mysteryCfg.selectedPrizeIds, p.id];
                                  void saveMysteryConfig({ ...mysteryCfg, selectedPrizeIds: next });
                                }}
                                className="px-2.5 py-1 rounded text-xs cursor-pointer active:scale-[0.96]"
                                style={{
                                  background: selected ? "rgba(34, 197, 94, 0.14)" : "#090a0d",
                                  border: `1px solid ${selected ? "var(--ok)" : "var(--border)"}`,
                                  color: selected ? "var(--ok)" : "var(--muted)",
                                }}
                              >
                                {p.icon} {p.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* STEP 3: PERFORATED TICKET RECEIPT */}
          {step === "done" && card && lastReceipt && (
            <section
              className="rounded-2xl overflow-hidden max-w-md w-full mx-auto my-auto animate-panel-in shadow-2xl"
              style={{
                background: "#12131b",
                border: "1px solid rgba(251, 113, 133, 0.4)",
              }}
            >
              <div
                className="px-6 py-5 flex flex-col items-center text-center gap-3 border-b border-dashed"
                style={{
                  background: "linear-gradient(180deg, rgba(251,113,133,0.12) 0%, transparent 100%)",
                  borderColor: "rgba(255, 255, 255, 0.16)",
                }}
              >
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center text-4xl"
                  style={{
                    background: "#090a0d",
                    border: "1px solid rgba(34, 197, 94, 0.45)",
                    boxShadow: "0 0 24px -6px rgba(34, 197, 94, 0.4)",
                  }}
                >
                  {lastReceipt.itemIcon}
                </div>
                <span
                  className="label-caps px-3 py-1 rounded-full"
                  style={{
                    background: "rgba(34, 197, 94, 0.16)",
                    color: "var(--ok)",
                    border: "1px solid rgba(34, 197, 94, 0.4)",
                  }}
                >
                  ✓ Claimed
                </span>
                <h2 className="font-arcade text-2xl text-white">{lastReceipt.itemLabel}</h2>
                {lastReceipt.detail && (
                  <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                    {lastReceipt.detail}
                  </span>
                )}
              </div>

              <div className="p-6 flex flex-col gap-4">
                <div
                  className="rounded-xl p-4 flex flex-col gap-2.5 text-sm font-mono"
                  style={{ background: "#090a0d", border: "1px solid rgba(255, 255, 255, 0.08)" }}
                >
                  <div className="flex justify-between">
                    <span style={{ color: "var(--muted)" }}>Player</span>
                    <span className="text-white font-bold">{card.name || "Player Card"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: "var(--muted)" }}>Tickets Spent</span>
                    <span style={{ color: "var(--secondary)" }}>-{lastReceipt.ticketsSpent} tix</span>
                  </div>
                  <div
                    className="flex justify-between pt-2 border-t border-dashed"
                    style={{ borderColor: "rgba(255, 255, 255, 0.12)" }}
                  >
                    <span style={{ color: "var(--muted)" }}>Remaining Balance</span>
                    <span className="font-bold text-white">{lastReceipt.remainingTickets} tix</span>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => resetToScan(true)}
                    className="w-full rounded-xl py-3.5 font-arcade text-sm font-bold cursor-pointer active:scale-[0.96]"
                    style={{
                      minHeight: "50px",
                      background: "linear-gradient(135deg, #fb7185 0%, #e11d48 100%)",
                      color: "#fff",
                      borderBottom: "4px solid #9f1239",
                    }}
                  >
                    📷 Next Player
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setStep("browse");
                    }}
                    className="btn btn-secondary w-full text-xs active:scale-[0.96]"
                    style={{ minHeight: "42px" }}
                  >
                    Redeem More for {card.name || "Player"}
                  </button>
                </div>
              </div>
            </section>
          )}
        </main>

        {/* Inventory Setup Overlay */}
        {inventoryOpen && (
          <div
            className="fixed inset-0 z-50 flex flex-col overflow-y-auto p-4 sm:p-6 animate-panel-in"
            style={{ background: "rgba(9, 10, 13, 0.96)", backdropFilter: "blur(10px)" }}
          >
            <div className="max-w-4xl w-full mx-auto flex flex-col gap-5 py-2">
              <div
                className="flex items-center justify-between gap-3 flex-wrap border-b pb-4"
                style={{ borderColor: "var(--border)" }}
              >
                <div>
                  <span className="label-caps" style={{ color: "var(--secondary)" }}>
                    Vitrine Operations
                  </span>
                  <h2 className="font-arcade text-xl text-white mt-0.5">
                    Prize Inventory &amp; Stock
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetAllStock}
                    disabled={loading}
                    className="btn btn-danger text-xs px-3 active:scale-[0.96]"
                    style={{ minHeight: "38px" }}
                  >
                    Reset All to 0
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setInventoryOpen(false);
                    }}
                    className="btn btn-secondary text-xs px-4 active:scale-[0.96]"
                    style={{ minHeight: "38px" }}
                  >
                    ✕ Close
                  </button>
                </div>
              </div>

              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Initialize stock for the fair. Click Set to assign exact quantity or +10 to quick-add.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-8">
                {prizes.map((p) => {
                  const curr = inventory[p.id] ?? p.stock ?? 0;
                  const inputVal = setupVals[p.id] ?? String(curr);
                  return (
                    <div
                      key={p.id}
                      className="p-3.5 rounded-xl flex flex-col gap-2.5"
                      style={{ background: "#111318", border: "1px solid rgba(255, 255, 255, 0.08)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-lg">{p.icon}</span>
                          <span className="font-semibold text-sm text-white truncate">{p.name}</span>
                        </div>
                        <span
                          className="font-mono text-xs font-bold shrink-0"
                          style={{ color: curr === 0 ? "var(--err)" : "var(--secondary)" }}
                        >
                          {curr} in stock
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          id={`prizes-stock-input-${p.id}`}
                          type="number"
                          min={0}
                          value={inputVal}
                          onChange={(e) =>
                            setSetupVals((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-24 px-2.5 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          disabled={savingStockId === p.id}
                          onClick={async () => {
                            const val = parseInt(inputVal, 10);
                            if (isNaN(val) || val < 0) return;
                            setSavingStockId(p.id);
                            try {
                              await setPrizeStock(p.id, val);
                              showToast(`Updated ${p.name} stock to ${val}.`, true);
                            } catch (e: unknown) {
                              showToast(e instanceof Error ? e.message : "Failed to update stock", false);
                            } finally {
                              setSavingStockId(null);
                            }
                          }}
                          className="btn btn-primary text-xs px-3 py-1 active:scale-[0.96]"
                          style={{ minHeight: "34px" }}
                        >
                          {savingStockId === p.id ? "…" : "Set"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const updated = await restockPrize(p.id, 10);
                              setSetupVals((prev) => ({ ...prev, [p.id]: String(updated) }));
                              showToast(`Added +10 to ${p.name}.`, true);
                            } catch (e: unknown) {
                              showToast(e instanceof Error ? e.message : "Failed to restock", false);
                            }
                          }}
                          className="btn btn-secondary text-xs px-3 py-1 active:scale-[0.96]"
                          style={{ minHeight: "34px" }}
                        >
                          +10
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        <QrCameraScanner
          isOpen={isCameraOpen}
          onClose={() => setIsCameraOpen(false)}
          onScan={(code) => handleLookup(code)}
          title="Prize Counter — Scan Card"
        />
      </div>
    </HostLock>
  );
}
