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
import { cardLookupFailureMessage, newRequestId } from "@/lib/cards";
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
  quantity?: number;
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
  const [redeemQty, setRedeemQty] = useState<Record<string, number>>({});

  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [customTickets, setCustomTickets] = useState("");
  const [loading, setLoading] = useState(false);
  // Synchronous in-flight guard: `loading` lags a render, so a double tap could
  // otherwise redeem the same prize twice.
  const actionLockRef = useRef(false);
  const pendingRedeemRef = useRef<{
    id: string;
    cardId: string;
    prizeId: string;
    qty: number;
  } | null>(null);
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
    setRedeemQty({});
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
        showToast(await cardLookupFailureMessage(target), false);
        setCard(null);
        return;
      }
      if (!found.name) {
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
      setCardId(found.id);
      setLastReceipt(null);
      setMysteryResult(null);
      setRedeemQty({});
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

  async function handleRedeem(
    rawCost: number,
    prizeId: string,
    prizeName: string,
    prizeIcon: string,
    requestedQty = 1
  ) {
    if (!card) return;
    if (actionLockRef.current) return;
    const qty = Math.max(1, Math.floor(requestedQty));
    const unitCost = getEffectivePrizeCost(rawCost);
    const cost = unitCost * qty;
    const currentStock = inventory[prizeId] ?? prizes.find((p) => p.id === prizeId)?.stock ?? 0;
    if (currentStock <= 0) {
      showToast(`${prizeName} is OUT OF STOCK!`, false);
      return;
    }
    if (qty > currentStock) {
      showToast(`Only ${currentStock} × ${prizeName} left in stock.`, false);
      return;
    }
    if (card.tickets < cost) {
      showToast(`Not enough tickets. Needs ${cost}, has ${card.tickets}.`, false);
      return;
    }

    actionLockRef.current = true;
    setLoading(true);
    // Reuse the previous request id when the last attempt failed, so a retry after
    // a time-out can never redeem the same prize twice.
    const previous = pendingRedeemRef.current;
    const requestId =
      previous &&
      previous.cardId === card.id &&
      previous.prizeId === prizeId &&
      previous.qty === qty
        ? previous.id
        : newRequestId();
    pendingRedeemRef.current = { id: requestId, cardId: card.id, prizeId, qty };
    try {
      const { newBalance, newStock, duplicate } = await redeemPrizeAtomic(
        card.id,
        prizeId,
        cost,
        qty > 1 ? `Prize: ${prizeName} ×${qty}` : `Prize: ${prizeName}`,
        currentStock,
        qty,
        { requestId }
      );
      pendingRedeemRef.current = null;
      if (duplicate) {
        // The tickets and stock already moved on the first attempt; consuming a
        // voucher again here would take a second perk for one redemption.
        setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
        hapticTap();
        showToast(
          `Already redeemed — ${prizeName} was not taken twice. (${newStock} left in stock)`,
          true
        );
        return;
      }
      let updatedVouchers = card.vouchers;
      if (activePrizeVoucher) {
        updatedVouchers = await consumeCardVoucher(
          card.id,
          activePrizeVoucher.id,
          `Used ${activePrizeVoucher.label} on ${prizeName}${qty > 1 ? ` ×${qty}` : ""}`
        );
        setSelectedPrizeVoucherId(null);
      }
      setCard((prev) =>
        prev
          ? { ...prev, tickets: newBalance, ...(updatedVouchers ? { vouchers: updatedVouchers } : {}) }
          : prev
      );
      setRedeemQty((prev) => ({ ...prev, [prizeId]: 1 }));
      hapticSuccess();
      playRedeemSound();
      setLastReceipt({
        itemLabel: qty > 1 ? `${prizeName} ×${qty}` : prizeName,
        itemIcon: prizeIcon,
        ticketsSpent: cost,
        remainingTickets: newBalance,
        quantity: qty,
        detail: qty > 1 ? `${qty} claimed · ${newStock} left in stock` : `${newStock} left in stock`,
      });
      setStep("done");
      showToast(
        `Redeemed ${qty > 1 ? `${qty} × ` : ""}${prizeName}! Spent ${cost} tickets. (${newStock} left in stock)`,
        true
      );
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Redemption failed", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleCustomRedeem(cost: number) {
    if (!card) return;
    if (actionLockRef.current) return;
    if (card.tickets < cost) {
      showToast(`Not enough tickets. Needs ${cost}, has ${card.tickets}.`, false);
      return;
    }

    actionLockRef.current = true;
    setLoading(true);
    const customKind = `custom:${cost}`;
    const previousCustom = pendingRedeemRef.current;
    const requestId =
      previousCustom &&
      previousCustom.cardId === card.id &&
      previousCustom.prizeId === customKind
        ? previousCustom.id
        : newRequestId();
    pendingRedeemRef.current = { id: requestId, cardId: card.id, prizeId: customKind, qty: 1 };
    try {
      const { newBalance } = await adjustTickets(
        card.id,
        -cost,
        `Custom Reward (${cost} tickets)`,
        { requestId }
      );
      pendingRedeemRef.current = null;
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
      actionLockRef.current = false;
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
            "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(192, 57, 43, 0.13), transparent 70%)",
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

        {/* Vitrine Header */}
        <header
          className="page-header sticky page-header-offset z-30 border-b backdrop-blur-md"
          style={{
            background: "rgba(253, 244, 227, 0.95)",
            borderColor: "rgba(192, 57, 43, 0.35)",
            minHeight: "var(--crew-h)",
          }}
        >
          <div className="header-row max-w-5xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="btn btn-secondary header-back text-xs px-3.5 py-1.5"
              id="prizes-back"
            >
              ← Hub
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: "var(--secondary)", boxShadow: "0 0 8px var(--secondary)" }}
              />
              <span className="font-arcade text-base sm:text-lg text-text truncate tracking-wide">
                PRIZE <span style={{ color: "var(--secondary-text)" }}>VITRINE</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                playTapSound();
                setInventoryOpen(true);
              }}
              className="header-action px-3 py-1 rounded-lg font-mono font-bold shrink-0 cursor-pointer active:scale-[0.96] transition-[background-color,border-color,transform]"
              style={{
                background: "rgba(192, 57, 43, 0.1)",
                border: "1px solid rgba(192, 57, 43, 0.3)",
                color: "var(--secondary-text)",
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
                          ? "rgba(46, 125, 50, 0.18)"
                          : "var(--surface)",
                        border: `1px solid ${
                          isActive
                            ? "var(--secondary)"
                            : isComplete
                            ? "var(--ok)"
                            : "rgba(200, 150, 62, 0.12)"
                        }`,
                        color: isActive ? "var(--bg)" : isComplete ? "var(--ok)" : "var(--dim-text)",
                        boxShadow: isActive ? "0 0 14px -2px rgba(192, 57, 43, 0.65)" : "none",
                      }}
                    >
                      {isComplete ? "✓" : idx + 1}
                    </div>
                    <span
                      className="label-caps hidden sm:inline"
                      style={{
                        fontSize: "10px",
                        color: isActive ? "var(--text)" : isComplete ? "var(--ok)" : "var(--dim-text)",
                      }}
                    >
                      {s.label}
                    </span>
                  </div>
                  {idx < PRIZE_STEPS.length - 1 && (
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

          {/* STEP 1: SCAN */}
          {step === "scan" && (
            <div className="flex flex-col gap-5 max-w-xl w-full mx-auto my-auto py-2 animate-panel-in">
              {lowStockAlerts.length > 0 && (
                <section
                  className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border"
                  style={{
                    background: "rgba(245, 166, 35, 0.08)",
                    borderColor: "rgba(245, 166, 35, 0.35)",
                  }}
                >
                  <span className="label-caps" style={{ color: "var(--coin-text)", fontSize: "10px" }}>
                    ⚠️ Showcase Alerts
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                    {lowStockAlerts.map((a) => (
                      <span
                        key={a.id}
                        className="px-2 py-0.5 rounded border"
                        style={{
                          background: "var(--bg)",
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
                  background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                  border: "1px solid rgba(192, 57, 43, 0.35)",
                  boxShadow: "0 20px 50px -20px rgba(192, 57, 43, 0.25)",
                }}
              >
                <div
                  className="px-5 py-3 flex items-center justify-between border-b"
                  style={{
                    background: "rgba(192, 57, 43, 0.08)",
                    borderColor: "rgba(192, 57, 43, 0.2)",
                  }}
                >
                  <span className="label-caps" style={{ color: "var(--secondary-text)" }}>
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
                      background: keepCameraOpen ? "rgba(192, 57, 43, 0.2)" : "rgba(200, 150, 62, 0.05)",
                      color: keepCameraOpen ? "var(--secondary)" : "var(--muted)",
                      border: `1px solid ${keepCameraOpen ? "var(--secondary)" : "rgba(200, 150, 62, 0.12)"}`,
                    }}
                  >
                    {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
                  </button>
                </div>

                <div className="p-5 sm:p-6 flex flex-col gap-4">
                  <div className="text-center">
                    <h2 className="font-arcade text-xl text-text">Scan Player Pass</h2>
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
                        background: "linear-gradient(135deg, var(--ticket) 0%, var(--ticket) 100%)",
                        color: "var(--text)",
                        borderBottom: "4px solid var(--ticket)",
                        boxShadow: "0 10px 25px -8px rgba(192, 57, 43, 0.55)",
                      }}
                      id="prizes-camera-btn"
                    >
                      <span className="text-xl">📷</span>
                      <span>Scan Player Card QR</span>
                    </button>
                  )}

                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-px" style={{ background: "rgba(200, 150, 62, 0.08)" }} />
                    <span className="label-caps" style={{ color: "var(--dim-text)" }}>
                      or manual ID
                    </span>
                    <div className="flex-1 h-px" style={{ background: "rgba(200, 150, 62, 0.08)" }} />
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
                    background: "rgba(245, 166, 35, 0.08)",
                    borderColor: "rgba(245, 166, 35, 0.35)",
                  }}
                >
                  <span className="label-caps" style={{ color: "var(--coin-text)", fontSize: "10px" }}>
                    ⚠️ Showcase Alerts
                  </span>
                  <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                    {lowStockAlerts.map((a) => (
                      <span
                        key={a.id}
                        className="px-2 py-0.5 rounded border"
                        style={{
                          background: "var(--bg)",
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
                  background: "linear-gradient(135deg, var(--surface) 0%, var(--surface) 100%)",
                  border: "1px solid rgba(192, 57, 43, 0.45)",
                  boxShadow: "0 12px 32px -14px rgba(192, 57, 43, 0.35)",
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
                    <span className="label-caps block" style={{ fontSize: "9px", color: "var(--secondary-text)" }}>
                      Active Pass
                    </span>
                    <span className="font-arcade text-lg sm:text-xl text-text truncate block">
                      {card.name || "Player Card"}
                    </span>
                    <span className="font-mono text-xs" style={{ color: "var(--dim-text)" }}>
                      #{card.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>
                </div>

                <div
                  className="px-4 py-2.5 rounded-xl flex items-baseline gap-2.5 shrink-0"
                  style={{
                    background: "var(--bg)",
                    border: "1px solid rgba(192, 57, 43, 0.35)",
                  }}
                >
                  <span
                    className="font-mono font-bold text-3xl sm:text-4xl leading-none"
                    style={{ color: "var(--secondary-text)" }}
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
                style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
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
                        background: isSelected ? "rgba(192, 57, 43, 0.16)" : "transparent",
                        border: isSelected ? "1px solid rgba(192, 57, 43, 0.45)" : "1px solid transparent",
                        color: isSelected ? "var(--text)" : "var(--muted)",
                      }}
                    >
                      <span>{tab.label}</span>
                      {tab.badge && (
                        <span
                          className="px-1.5 py-0.5 rounded font-mono"
                          style={{
                            fontSize: "9px",
                            background: tab.id === "auction" ? "rgba(245, 166, 35, 0.22)" : "rgba(139, 69, 19, 0.2)",
                            color: tab.id === "auction" ? "var(--coin)" : "var(--cocoa)",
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
                      style={{ background: "rgba(192, 57, 43, 0.08)", border: "1px solid rgba(192, 57, 43, 0.3)" }}
                    >
                      {eventPrizeDiscount > 0 && (
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold" style={{ color: "var(--secondary-text)" }}>
                            🎁 Live Event Prize Sale Active
                          </span>
                          <span className="font-mono font-bold" style={{ color: "var(--ok)" }}>
                            {eventPrizeDiscount}% OFF ALL PRIZES
                          </span>
                        </div>
                      )}
                      {prizeDiscountVouchers.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          <span className="label-caps" style={{ fontSize: "9px", color: "var(--secondary-text)" }}>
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
                                    background: selected ? "var(--secondary)" : "var(--bg)",
                                    color: selected ? "var(--bg)" : "var(--secondary)",
                                    border: `1px solid ${selected ? "var(--secondary)" : "rgba(192, 57, 43, 0.45)"}`,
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
                      const maxQty = Math.max(
                        1,
                        Math.min(currentStock, Math.floor(card.tickets / effectiveCost))
                      );
                      const qty = Math.min(Math.max(1, redeemQty[p.id] ?? 1), maxQty);
                      const totalCost = effectiveCost * qty;
                      const canAfford = card.tickets >= totalCost;
                      const canRedeem = canAfford && !isOutOfStock;

                      return (
                        <li
                          key={p.id}
                          className="rounded-2xl overflow-hidden flex flex-col justify-between transition-[transform,border-color,opacity,box-shadow]"
                          style={{
                            background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                            border: `1px solid ${
                              isOutOfStock
                                ? "rgba(183, 28, 28, 0.4)"
                                : canRedeem
                                ? "rgba(192, 57, 43, 0.45)"
                                : "rgba(200, 150, 62, 0.08)"
                            }`,
                            boxShadow: canRedeem ? "0 10px 28px -14px rgba(192, 57, 43, 0.3)" : "none",
                            opacity: !canAfford && !isOutOfStock ? 0.6 : 1,
                          }}
                        >
                          {/* Vitrine Spotlight Header */}
                          <div
                            className="px-4 pt-4 pb-3 flex items-center justify-between gap-2 border-b"
                            style={{
                              background: canRedeem
                                ? "radial-gradient(circle at top, rgba(192, 57, 43, 0.14), transparent 75%)"
                                : "rgba(200, 150, 62, 0.02)",
                              borderColor: "rgba(200, 150, 62, 0.06)",
                            }}
                          >
                            <div
                              className="w-14 h-14 rounded-xl flex items-center justify-center text-3xl shrink-0"
                              style={{
                                background: "var(--bg)",
                                border: "1px solid rgba(200, 150, 62, 0.1)",
                                boxShadow: "inset 0 2px 10px rgba(0,0,0,0.6)",
                              }}
                            >
                              {p.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className="font-arcade text-base text-text leading-tight block truncate">
                                {p.name}
                              </span>
                              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                                {p.category && (
                                  <span
                                    className="label-caps px-1.5 py-0.5 rounded"
                                    style={{
                                      fontSize: "9px",
                                      background: "rgba(200, 150, 62, 0.06)",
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
                                      ? "rgba(183, 28, 28, 0.16)"
                                      : currentStock <= 3
                                      ? "rgba(245, 166, 35, 0.16)"
                                      : "rgba(46, 125, 50, 0.14)",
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
                                <span className="font-mono font-bold text-xl leading-none block" style={{ color: "var(--secondary-text)" }}>
                                  {totalCost}
                                </span>
                                {effectiveCost !== p.cost && (
                                  <span className="font-mono text-xs line-through" style={{ color: "var(--dim-text)" }}>
                                    {p.cost * qty}
                                  </span>
                                )}
                              </div>
                              <span className="label-caps" style={{ fontSize: "8px", color: "var(--dim-text)" }}>
                                {qty > 1 ? `${qty} × ${effectiveCost} TICKETS` : "TICKETS"}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Decrease ${p.name} quantity`}
                                onClick={() => {
                                  playTapSound();
                                  setRedeemQty((prev) => ({ ...prev, [p.id]: Math.max(1, qty - 1) }));
                                }}
                                disabled={loading || !canRedeem || qty <= 1}
                                className="w-8 rounded-lg font-mono font-bold text-base cursor-pointer active:scale-[0.94] disabled:opacity-35 disabled:cursor-not-allowed transition-[transform,background-color]"
                                style={{
                                  minHeight: "36px",
                                  background: "var(--bg)",
                                  color: "var(--text)",
                                  border: "1px solid rgba(200, 150, 62, 0.18)",
                                }}
                              >
                                −
                              </button>
                              <span
                                id={`prizes-qty-${p.id}`}
                                aria-live="polite"
                                className="font-mono font-bold text-sm text-center"
                                style={{ color: "var(--text)", minWidth: "20px" }}
                              >
                                {qty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${p.name} quantity`}
                                onClick={() => {
                                  playTapSound();
                                  setRedeemQty((prev) => ({ ...prev, [p.id]: Math.min(maxQty, qty + 1) }));
                                }}
                                disabled={loading || !canRedeem || qty >= maxQty}
                                className="w-8 rounded-lg font-mono font-bold text-base cursor-pointer active:scale-[0.94] disabled:opacity-35 disabled:cursor-not-allowed transition-[transform,background-color]"
                                style={{
                                  minHeight: "36px",
                                  background: "var(--bg)",
                                  color: "var(--text)",
                                  border: "1px solid rgba(200, 150, 62, 0.18)",
                                }}
                              >
                                +
                              </button>
                            </div>

                            <button
                              id={`prizes-redeem-${p.id}`}
                              onClick={() => handleRedeem(p.cost, p.id, p.name, p.icon, qty)}
                              disabled={loading || !canRedeem}
                              className="px-4 py-2 rounded-lg text-xs font-bold cursor-pointer active:scale-[0.96] disabled:opacity-45 disabled:cursor-not-allowed transition-[transform,filter]"
                              style={{
                                minHeight: "40px",
                                background: canRedeem
                                  ? "linear-gradient(135deg, var(--ticket) 0%, var(--ticket) 100%)"
                                  : "var(--surface)",
                                color: canRedeem ? "var(--text)" : "var(--muted)",
                                borderBottom: canRedeem ? "3px solid var(--ticket)" : "3px solid var(--surface)",
                              }}
                            >
                              {isOutOfStock
                                ? "Out of Stock"
                                : canAfford
                                ? qty > 1
                                  ? `Claim ×${qty}`
                                  : "Claim Prize"
                                : `Need ${totalCost - card.tickets}`}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Custom Ticket Deduction */}
                  <section
                    className="rounded-2xl p-4 sm:p-5 flex flex-col gap-3 max-w-xl w-full"
                    style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.1)" }}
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
                        border: "1px solid rgba(245, 166, 35, 0.5)",
                        background: "linear-gradient(180deg, rgba(245, 166, 35, 0.09) 0%, var(--surface) 100%)",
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
                                  style={{ background: "var(--bg)", border: "1px solid rgba(245, 166, 35, 0.35)" }}
                                >
                                  {auction.itemIcon}
                                </div>
                                <div>
                                  <span className="label-caps" style={{ color: "var(--coin-text)", fontSize: "10px" }}>
                                    🔨 Live Ticket Auction
                                  </span>
                                  <h3 className="font-arcade text-xl text-text leading-tight">{auction.itemName}</h3>
                                </div>
                              </div>
                              <div className="flex items-center gap-3 min-w-0 max-w-full">
                                <div className="text-right min-w-0">
                                  <span className="label-caps block truncate max-w-[200px]" style={{ fontSize: "9px", color: "var(--muted)" }}>
                                    {auction.highestBidderId ? `Lead: ${auction.highestBidderName}` : "Starting Bid"}
                                  </span>
                                  <span className="font-mono font-bold text-2xl" style={{ color: "var(--coin-text)" }}>
                                    {auction.currentBid} tix
                                  </span>
                                </div>
                                <span
                                  className="font-mono font-bold text-sm px-3 py-1.5 rounded-lg"
                                  style={{
                                    background: secsLeft <= 15 ? "rgba(183, 28, 28, 0.2)" : "var(--bg)",
                                    color: secsLeft <= 15 ? "var(--err)" : "var(--primary)",
                                    border: "1px solid rgba(200, 150, 62, 0.12)",
                                  }}
                                >
                                  {secsLeft > 0 ? `${secsLeft}s` : "ENDED"}
                                </span>
                              </div>
                            </div>

                            {secsLeft > 0 ? (
                              <div className="flex items-center gap-2 flex-wrap pt-3 border-t" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                                {[minBid, minBid + 20, minBid + 50].map((amt) => (
                                  <button
                                    key={amt}
                                    type="button"
                                    onClick={() => handlePlaceBid(amt)}
                                    disabled={bidding || card.tickets < amt}
                                    className="px-3.5 py-2 rounded-lg text-xs font-mono font-bold cursor-pointer disabled:opacity-40 active:scale-[0.96]"
                                    style={{
                                      background: "rgba(245, 166, 35, 0.16)",
                                      border: "1px solid rgba(245, 166, 35, 0.45)",
                                      borderBottom: "3px solid rgba(180, 83, 9, 0.8)",
                                      color: "var(--coin-text)",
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
                              <p className="text-xs font-mono" style={{ color: "var(--coin-text)" }}>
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
                      style={{ border: "1px solid rgba(245, 166, 35, 0.25)", background: "var(--surface)" }}
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-2xl opacity-80">🔨</span>
                        <div>
                          <span className="label-caps" style={{ color: "var(--coin-text)", fontSize: "10px" }}>
                            Live Ticket Auction
                          </span>
                          <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                            No auction running right now — Host can start one in{" "}
                            <Link href="/admin" className="underline" style={{ color: "var(--coin-text)" }}>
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
                          background: "rgba(200, 150, 62, 0.05)",
                          color: "var(--dim-text)",
                          border: "1px solid rgba(200, 150, 62, 0.1)",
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
                    border: "1px solid rgba(139, 69, 19, 0.45)",
                    background: "linear-gradient(180deg, rgba(139, 69, 19, 0.1) 0%, var(--surface) 100%)",
                  }}
                >
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center text-3xl"
                        style={{ background: "var(--bg)", border: "1px solid rgba(139, 69, 19, 0.4)" }}
                      >
                        {mysterySpinning ? "✨" : "🎁"}
                      </div>
                      <div>
                        <span className="label-caps" style={{ color: "var(--cocoa)", fontSize: "10px" }}>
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
                          background: "rgba(200, 150, 62, 0.06)",
                          border: "1px solid rgba(200, 150, 62, 0.12)",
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
                            background: "linear-gradient(135deg, var(--ok) 0%, var(--ok) 100%)",
                            color: "var(--bg)",
                            borderBottom: "3px solid var(--ok)",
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
                          background: "linear-gradient(135deg, var(--cocoa) 0%, var(--cocoa) 100%)",
                          color: "var(--text)",
                          borderBottom: "3px solid var(--cocoa)",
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
                        background: "rgba(46, 125, 50, 0.12)",
                        border: "1px solid rgba(46, 125, 50, 0.4)",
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
                      style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}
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
                                background: mysteryCfg.mode === m.id ? "rgba(139, 69, 19, 0.2)" : "var(--bg)",
                                border: `1px solid ${mysteryCfg.mode === m.id ? "var(--cocoa)" : "var(--border)"}`,
                                color: mysteryCfg.mode === m.id ? "var(--cocoa)" : "var(--muted)",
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
                                  background: selected ? "rgba(46, 125, 50, 0.14)" : "var(--bg)",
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
                background: "var(--surface)",
                border: "1px solid rgba(192, 57, 43, 0.4)",
              }}
            >
              <div
                className="px-6 py-5 flex flex-col items-center text-center gap-3 border-b border-dashed"
                style={{
                  background: "linear-gradient(180deg, rgba(192, 57, 43, 0.12) 0%, transparent 100%)",
                  borderColor: "rgba(200, 150, 62, 0.16)",
                }}
              >
                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center text-4xl"
                  style={{
                    background: "var(--bg)",
                    border: "1px solid rgba(46, 125, 50, 0.45)",
                    boxShadow: "0 0 24px -6px rgba(46, 125, 50, 0.4)",
                  }}
                >
                  {lastReceipt.itemIcon}
                </div>
                <span
                  className="label-caps px-3 py-1 rounded-full"
                  style={{
                    background: "rgba(46, 125, 50, 0.16)",
                    color: "var(--ok)",
                    border: "1px solid rgba(46, 125, 50, 0.4)",
                  }}
                >
                  ✓ Claimed
                </span>
                <h2 className="font-arcade text-2xl text-text">{lastReceipt.itemLabel}</h2>
                {lastReceipt.detail && (
                  <span className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                    {lastReceipt.detail}
                  </span>
                )}
              </div>

              <div className="p-6 flex flex-col gap-4">
                <div
                  className="rounded-xl p-4 flex flex-col gap-2.5 text-sm font-mono"
                  style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                >
                  <div className="flex justify-between">
                    <span style={{ color: "var(--muted)" }}>Player</span>
                    <span className="text-text font-bold">{card.name || "Player Card"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: "var(--muted)" }}>Tickets Spent</span>
                    <span style={{ color: "var(--secondary-text)" }}>-{lastReceipt.ticketsSpent} tix</span>
                  </div>
                  {(lastReceipt.quantity ?? 1) > 1 && (
                    <div className="flex justify-between">
                      <span style={{ color: "var(--muted)" }}>Quantity</span>
                      <span className="text-text font-bold">×{lastReceipt.quantity}</span>
                    </div>
                  )}
                  <div
                    className="flex justify-between pt-2 border-t border-dashed"
                    style={{ borderColor: "rgba(200, 150, 62, 0.12)" }}
                  >
                    <span style={{ color: "var(--muted)" }}>Remaining Balance</span>
                    <span className="font-bold text-text">{lastReceipt.remainingTickets} tix</span>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => resetToScan(true)}
                    className="w-full rounded-xl py-3.5 font-arcade text-sm font-bold cursor-pointer active:scale-[0.96]"
                    style={{
                      minHeight: "50px",
                      background: "linear-gradient(135deg, var(--ticket) 0%, var(--ticket) 100%)",
                      color: "var(--text)",
                      borderBottom: "4px solid var(--ticket)",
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
            style={{ background: "rgba(253, 244, 227, 0.96)", backdropFilter: "blur(10px)" }}
          >
            <div className="max-w-4xl w-full mx-auto flex flex-col gap-5 py-2">
              <div
                className="flex items-center justify-between gap-3 flex-wrap border-b pb-4"
                style={{ borderColor: "var(--border)" }}
              >
                <div>
                  <span className="label-caps" style={{ color: "var(--secondary-text)" }}>
                    Vitrine Operations
                  </span>
                  <h2 className="font-arcade text-xl text-text mt-0.5">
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
                      style={{ background: "var(--surface)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span className="text-lg">{p.icon}</span>
                          <span className="font-semibold text-sm text-text truncate">{p.name}</span>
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



