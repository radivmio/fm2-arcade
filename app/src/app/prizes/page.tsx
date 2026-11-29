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
  MysteryCrateConfig,
  MysteryPoolItem,
} from "@/lib/cards";
import QrCameraScanner from "@/components/QrCameraScanner";
import HostLock from "@/components/HostLock";
import prizesData from "@/data/rewards.json";
import { hapticSuccess, hapticError, hapticTap, playRedeemSound, playCoinSound, playErrorSound } from "@/lib/audio";

interface PrizeItem {
  id: string;
  name: string;
  cost: number;
  icon: string;
  description?: string;
  category?: string;
  stock?: number;
}

const prizes: PrizeItem[] = prizesData;

export default function PrizesPage() {
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [customTickets, setCustomTickets] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);
  const [inventory, setInventory] = useState<Record<string, number>>({});

  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [stockInputVal, setStockInputVal] = useState<string>("");
  const [savingStockId, setSavingStockId] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupVals, setSetupVals] = useState<Record<string, string>>({});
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
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeInventory((inv) => {
      setInventory(inv);
    });
    const unsubAuction = subscribeLiveAuction(setAuction);
    const unsubMystery = subscribeMysteryConfig(setMysteryCfg);
    setAuctionNow(Date.now());
    const tick = setInterval(() => setAuctionNow(Date.now()), 1000);
    return () => {
      unsubscribe();
      unsubAuction();
      unsubMystery();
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
      setCard(found);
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

  async function handleOpenMysteryCrate() {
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
      const res = await openMysteryCrate(card.id, mysteryCfg.costTickets, pool);
      setCard((prev) =>
        prev ? { ...prev, tickets: res.newTickets, coins: res.newCoins } : prev
      );
      setMysteryResult(res.reward);
      hapticSuccess();
      playRedeemSound();
      showToast(`🎁 Mystery Crate: Won ${res.reward.icon} ${res.reward.label}!`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Mystery Crate failed", false);
    } finally {
      setMysterySpinning(false);
    }
  }

  async function handleRedeem(cost: number, prizeId: string, prizeName: string) {
    if (!card) return;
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
      const { newBalance, newStock } = await redeemPrizeAtomic(card.id, prizeId, cost, `Prize: ${prizeName}`, currentStock);
      setCard((prev) => (prev ? { ...prev, tickets: newBalance } : prev));
      hapticSuccess();
      playRedeemSound();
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
      showToast(`Redeemed custom reward! Spent ${cost} tickets. Remaining: ${newBalance}.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Redemption failed", false);
    } finally {
      setLoading(false);
    }
  }

  function startEditingStock(prizeId: string, currentStock: number) {
    setEditingStockId(prizeId);
    setStockInputVal(String(currentStock));
  }

  async function handleSaveStock(prizeId: string, prizeName: string) {
    const parsed = parseInt(stockInputVal, 10);
    if (isNaN(parsed) || parsed < 0) {
      showToast("Please enter a valid stock number (0 or higher).", false);
      return;
    }
    setSavingStockId(prizeId);
    try {
      const updated = await setPrizeStock(prizeId, parsed);
      setInventory((prev) => ({ ...prev, [prizeId]: updated }));
      setEditingStockId(null);
      showToast(`Set ${prizeName} stock to ${updated} unit${updated === 1 ? "" : "s"}.`, true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to set stock", false);
    } finally {
      setSavingStockId(null);
    }
  }

  async function handleResetAllStock() {
    if (!window.confirm("Are you sure you want to reset all prize stocks to 0?")) return;
    setLoading(true);
    try {
      for (const p of prizes) {
        await setPrizeStock(p.id, 0);
      }
      showToast("All prize stock counts set to 0 (Out of Stock).", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Reset failed", false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <HostLock screenTitle="Prize Counter" screenKey="prizes">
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
            id="prizes-back"
          >
            ← Hub
          </Link>
          <span className="font-arcade text-sm sm:text-base text-white min-w-0 truncate">
            Prize <span style={{ color: "var(--secondary)" }}>Counter</span>
          </span>
          <button
            type="button"
            onClick={handleResetAllStock}
            disabled={loading}
            className="label-caps px-2.5 py-1.5 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] hover:opacity-85 active:scale-[0.96] cursor-pointer shrink-0"
            style={{
              fontSize: "9px",
              background: "rgba(255, 77, 109, 0.12)",
              color: "var(--err)",
              border: "1px solid rgba(255, 77, 109, 0.35)",
            }}
            title="Reset all item stocks to 0"
          >
            Reset Stock
          </button>
        </div>
      </header>

      <main className="min-h-dvh flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-6xl w-full mx-auto gap-6 animate-panel-in">
        {/* Low-Stock & Sold-Out Alert Banner */}
        {(() => {
          const alerts = prizes
            .map((p) => ({ ...p, rem: inventory[p.id] ?? p.stock ?? 0 }))
            .filter((p) => p.rem <= 3);
          if (alerts.length === 0) return null;
          return (
            <section
              className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 border max-w-2xl w-full mx-auto"
              style={{ background: "rgba(255, 184, 0, 0.08)", borderColor: "rgba(255, 184, 0, 0.4)" }}
            >
              <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                ⚠️ Low Stock Alert
              </span>
              <div className="flex flex-wrap gap-2 text-xs font-mono">
                {alerts.map((a) => (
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
          );
        })()}

        {/* Player Scan + Balance */}
        <section className="card-elevated p-5 flex flex-col gap-4 max-w-2xl w-full mx-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="label-caps" style={{ color: "var(--secondary)" }}>
              Player Pass
            </span>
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
            >
              {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
            </button>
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
              onClick={() => setIsCameraOpen(true)}
              className="btn btn-primary w-full cyber-bevel text-base font-bold"
              style={{ minHeight: "52px" }}
              id="prizes-camera-btn"
            >
              <span>Scan Player Card QR</span>
            </button>
          )}

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px" style={{ background: "rgba(255, 255, 255, 0.08)" }} />
            <span className="label-caps" style={{ color: "var(--dim)" }}>
              or enter ID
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
              className="btn btn-secondary px-4 text-xs shrink-0"
            >
              Look Up
            </button>
          </div>

          {card && (
            <div
              className="p-4 rounded-lg flex flex-wrap items-center justify-between gap-3 animate-panel-in"
              style={{
                background: "#0a0b10",
                border: "1px solid rgba(255, 0, 127, 0.4)",
                boxShadow: "0 0 20px -6px rgba(255, 0, 127, 0.35)",
              }}
            >
              <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                <span className="font-arcade text-lg text-white truncate">
                  {card.name || "Player Card"}
                </span>
                <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
                  ID #{card.id.slice(0, 8).toUpperCase()}
                </span>
              </div>
              <div className="flex flex-col items-end gap-0.5 shrink-0">
                <span
                  className="font-mono font-bold text-3xl sm:text-4xl glow-ticket leading-none"
                  style={{ color: "var(--secondary)" }}
                >
                  {card.tickets}
                </span>
                <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                  Tickets Available
                </span>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setCard(null);
                      setCardId("");
                      setIsCameraOpen(true);
                    }}
                    className="label-caps px-2.5 py-1 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] cursor-pointer active:scale-[0.96]"
                    style={{
                      fontSize: "9px",
                      background: "rgba(0, 240, 255, 0.14)",
                      color: "var(--primary)",
                      border: "1px solid rgba(0, 240, 255, 0.4)",
                    }}
                  >
                    📷 Scan Next
                  </button>
                  <button
                    type="button"
                    id="prizes-clear-card"
                    onClick={() => {
                      hapticTap();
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
            </div>
          )}
        </section>

        {/* Live Ticket Auction */}
        {auction?.active && !auction.settled ? (
          <section
            className="card-elevated p-4 flex flex-col gap-3"
            style={{ borderColor: "rgba(255, 184, 0, 0.5)", background: "rgba(255, 184, 0, 0.05)" }}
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
                    <div className="flex items-center gap-2.5">
                      <span className="text-2xl">{auction.itemIcon}</span>
                      <div>
                        <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                          🔨 Live Ticket Auction
                        </span>
                        <h3 className="font-arcade text-lg text-white leading-tight">{auction.itemName}</h3>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 min-w-0 max-w-full">
                      <div className="text-right min-w-0">
                        <span className="label-caps block truncate max-w-[200px]" style={{ fontSize: "9px", color: "var(--muted)" }}>
                          {auction.highestBidderId ? `Lead: ${auction.highestBidderName}` : "Starting Bid"}
                        </span>
                        <span className="font-mono font-bold text-xl" style={{ color: "var(--coin)" }}>
                          {auction.currentBid} tix
                        </span>
                      </div>
                      <span
                        className="font-mono font-bold text-sm px-2.5 py-1 rounded"
                        style={{
                          background: secsLeft <= 15 ? "rgba(255,60,80,0.2)" : "#0a0b10",
                          color: secsLeft <= 15 ? "var(--err)" : "var(--primary)",
                          border: "1px solid rgba(255,255,255,0.12)",
                        }}
                      >
                        {secsLeft > 0 ? `${secsLeft}s` : "ENDED"}
                      </span>
                    </div>
                  </div>

                  {card ? (
                    secsLeft > 0 ? (
                      <div className="flex items-center gap-2 flex-wrap pt-2 border-t" style={{ borderColor: "rgba(255,255,255,0.08)" }}>
                        {[minBid, minBid + 20, minBid + 50].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => handlePlaceBid(amt)}
                            disabled={bidding || card.tickets < amt}
                            className="px-3 py-1.5 rounded text-xs font-mono font-bold cursor-pointer disabled:opacity-40"
                            style={{
                              background: "rgba(255, 184, 0, 0.16)",
                              border: "1px solid rgba(255, 184, 0, 0.45)",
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
                            className="btn btn-primary px-3 py-1.5 text-xs"
                          >
                            Place Bid
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs font-mono" style={{ color: "var(--coin)" }}>
                        Auction timer ended — Host can settle in Admin → Events.
                      </p>
                    )
                  ) : (
                    <p className="text-xs" style={{ color: "var(--muted)" }}>
                      Scan a player card above to place a bid (min {minBid} tix).
                    </p>
                  )}
                </>
              );
            })()}
          </section>
        ) : (
          <section
            className="card-elevated p-4 flex items-center justify-between gap-3 flex-wrap"
            style={{ borderColor: "rgba(255, 184, 0, 0.25)", background: "rgba(255, 184, 0, 0.03)" }}
          >
            <div className="flex items-center gap-2.5">
              <span className="text-xl opacity-80">🔨</span>
              <div>
                <span className="label-caps" style={{ color: "var(--coin)", fontSize: "10px" }}>
                  Live Ticket Auction
                </span>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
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

        {/* Mystery Crate / Gacha */}
        <section
          className="card-elevated p-4 flex flex-col gap-3"
          style={{ borderColor: "rgba(168, 85, 247, 0.45)", background: "rgba(168, 85, 247, 0.05)" }}
        >
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">{mysterySpinning ? "✨" : "🎁"}</span>
              <div>
                <span className="label-caps" style={{ color: "#c084fc", fontSize: "10px" }}>
                  Mystery Prize Crate
                </span>
                <p className="text-xs" style={{ color: "var(--muted)" }}>
                  {mysteryCfg.mode === "selected"
                    ? `Curated pool (${mysteryCfg.selectedPrizeIds.length} pre-selected prizes)`
                    : "Random from all in-stock prizes + bonus coins/tickets"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMysteryConfigOpen((o) => !o)}
                className="px-2.5 py-1.5 rounded text-xs font-semibold cursor-pointer"
                style={{
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  color: "var(--muted)",
                }}
              >
                ⚙ Configure
              </button>
              <button
                type="button"
                onClick={handleOpenMysteryCrate}
                disabled={!card || mysterySpinning || (card?.tickets ?? 0) < mysteryCfg.costTickets}
                className="btn btn-secondary px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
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
                background: "rgba(57, 255, 20, 0.12)",
                border: "1px solid rgba(57, 255, 20, 0.4)",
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
                      className="px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                      style={{
                        background: mysteryCfg.mode === m.id ? "rgba(192, 132, 252, 0.2)" : "#0a0b10",
                        border: `1px solid ${mysteryCfg.mode === m.id ? "#c084fc" : "var(--border)"}`,
                        color: mysteryCfg.mode === m.id ? "#e9d5ff" : "var(--muted)",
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
                        className="px-2.5 py-1 rounded text-xs cursor-pointer"
                        style={{
                          background: selected ? "rgba(57, 255, 20, 0.14)" : "#0a0b10",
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

        {/* Prize Catalog & Live Inventory */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="label-caps" style={{ color: "var(--muted)" }}>
              Available Prizes &amp; Inventory
            </span>
            <span className="font-mono text-xs" style={{ color: "var(--dim)" }}>
              {prizes.length} items
            </span>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {prizes.map((p) => {
              const currentStock = inventory[p.id] ?? p.stock ?? 0;
              const isOutOfStock = currentStock <= 0;
              const canAfford = card ? card.tickets >= p.cost : false;
              const canRedeem = canAfford && !isOutOfStock;
              const isEditingThis = editingStockId === p.id;

              return (
                <li
                  key={p.id}
                  className="card-elevated flex flex-col justify-between p-4 gap-3 transition-[transform,background-color,border-color,color,opacity,box-shadow]"
                  style={{
                    borderColor: isOutOfStock
                      ? "rgba(255, 77, 109, 0.45)"
                      : canRedeem
                      ? "rgba(0, 240, 255, 0.35)"
                      : "rgba(255, 255, 255, 0.08)",
                    opacity: card && !canAfford && !isOutOfStock ? 0.72 : 1,
                  }}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className="w-11 h-11 rounded-lg flex items-center justify-center text-2xl shrink-0"
                      style={{
                        background: "#0a0b10",
                        border: "1px solid rgba(255, 255, 255, 0.08)",
                      }}
                    >
                      {p.icon}
                    </div>
                    <div className="flex flex-col gap-1 flex-1 min-w-0">
                      <span className="font-arcade text-base text-white leading-tight">{p.name}</span>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {p.category && (
                          <span
                            className="label-caps px-1.5 py-0.5 rounded"
                            style={{
                              fontSize: "9px",
                              background: "rgba(255, 255, 255, 0.05)",
                              color: "var(--muted)",
                            }}
                          >
                            {p.category}
                          </span>
                        )}

                        {isOutOfStock ? (
                          <span
                            className="label-caps px-2 py-0.5 rounded"
                            style={{
                              fontSize: "9px",
                              background: "rgba(255, 77, 109, 0.2)",
                              color: "var(--err)",
                              border: "1px solid rgba(255, 77, 109, 0.45)",
                            }}
                          >
                            Out of Stock
                          </span>
                        ) : currentStock <= 3 ? (
                          <span
                            className="label-caps px-1.5 py-0.5 rounded"
                            style={{
                              fontSize: "9px",
                              background: "rgba(255, 184, 0, 0.18)",
                              color: "var(--coin)",
                              border: "1px solid rgba(255, 184, 0, 0.4)",
                            }}
                          >
                            Low: {currentStock} left
                          </span>
                        ) : (
                          <span
                            className="label-caps px-1.5 py-0.5 rounded"
                            style={{
                              fontSize: "9px",
                              background: "rgba(57, 255, 20, 0.12)",
                              color: "var(--ok)",
                              border: "1px solid rgba(57, 255, 20, 0.3)",
                            }}
                          >
                            {currentStock} in stock
                          </span>
                        )}
                      </div>

                      {p.description && (
                        <span className="text-xs line-clamp-2 mt-0.5" style={{ color: "var(--muted)" }}>
                          {p.description}
                        </span>
                      )}

                      <span className="font-mono font-bold text-lg mt-1" style={{ color: "var(--secondary)" }}>
                        {p.cost} tickets
                      </span>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div
                    className="flex items-center justify-between pt-3 border-t gap-2 flex-wrap"
                    style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}
                  >
                    {isEditingThis ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSaveStock(p.id, p.name);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          id={`prizes-stock-input-${p.id}`}
                          type="number"
                          min="0"
                          autoFocus
                          value={stockInputVal}
                          onChange={(e) => setStockInputVal(e.target.value)}
                          placeholder="0"
                          className="w-16 px-2 py-1 text-xs font-mono font-bold text-center"
                        />
                        <button
                          type="submit"
                          disabled={savingStockId === p.id}
                          className="btn btn-primary px-3 text-xs font-mono"
                          style={{ minHeight: "32px" }}
                        >
                          {savingStockId === p.id ? "…" : "Set"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingStockId(null)}
                          className="px-2 text-xs font-bold text-[#a0a6c2] hover:text-white cursor-pointer"
                          style={{ minHeight: "32px" }}
                        >
                          ✕
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        id={`prizes-edit-stock-${p.id}`}
                        onClick={() => startEditingStock(p.id, currentStock)}
                        className="text-xs px-2.5 py-1.5 rounded transition-[transform,background-color,border-color,color,opacity,box-shadow] hover:border-[#00f0ff]/50 active:scale-[0.96] font-mono cursor-pointer"
                        style={{
                          background: "#0a0b10",
                          border: "1px solid rgba(255, 255, 255, 0.1)",
                          color: "var(--muted)",
                        }}
                        title="Set specific stock quantity"
                      >
                        Stock: {currentStock}
                      </button>
                    )}

                    <button
                      id={`prizes-redeem-${p.id}`}
                      onClick={() => handleRedeem(p.cost, p.id, p.name)}
                      disabled={loading || !card || !canRedeem}
                      className={`btn ml-auto text-xs px-4 ${
                        isOutOfStock
                          ? "btn-danger opacity-60"
                          : canAfford
                          ? "btn-laser"
                          : "btn-secondary"
                      }`}
                      style={{ minHeight: "38px", whiteSpace: "nowrap" }}
                    >
                      {isOutOfStock
                        ? "Out of Stock"
                        : !card
                        ? "Scan Card"
                        : canAfford
                        ? "Redeem"
                        : "Need Tickets"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Custom Ticket Redemption */}
        {card && (
          <section className="card-elevated p-5 flex flex-col gap-3 max-w-xl w-full mx-auto">
            <label htmlFor="prizes-custom" className="label-caps" style={{ color: "var(--muted)" }}>
              Custom Ticket Redemption
            </label>
            <div className="flex gap-2">
              <input
                id="prizes-custom"
                type="number"
                min={1}
                value={customTickets}
                onChange={(e) => setCustomTickets(e.target.value)}
                placeholder="Amount of tickets"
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
                className="btn btn-primary px-5 shrink-0"
                style={{ minHeight: "44px" }}
              >
                Redeem
              </button>
            </div>
          </section>
        )}

        {/* Inventory Setup */}
        <section className="card p-4 sm:p-5 flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSetupOpen((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-semibold cursor-pointer"
            style={{ color: "var(--primary)" }}
          >
            <span className="label-caps">Setup Prize Inventory Opening Stock</span>
            <span>{setupOpen ? "▲ Hide" : "▼ Open"}</span>
          </button>

          {setupOpen && (
            <div
              className="flex flex-col gap-3 pt-3 border-t animate-panel-in"
              style={{ borderColor: "rgba(255, 255, 255, 0.08)" }}
            >
              <p className="text-xs" style={{ color: "var(--muted)" }}>
                Initialize stock for the fair. Click Set to assign exact quantity or +10 to quick-add.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {prizes.map((p) => {
                  const curr = inventory[p.id] ?? p.stock ?? 0;
                  const inputVal = setupVals[p.id] ?? String(curr);
                  return (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg flex flex-col gap-2"
                      style={{ background: "#0a0b10", border: "1px solid rgba(255, 255, 255, 0.08)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 truncate">
                          <span>{p.icon}</span>
                          <span className="font-semibold text-xs text-white truncate">{p.name}</span>
                        </div>
                        <span className="font-mono text-xs font-bold shrink-0" style={{ color: "var(--secondary)" }}>
                          {curr} in stock
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          value={inputVal}
                          onChange={(e) =>
                            setSetupVals((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-20 px-2.5 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const val = parseInt(inputVal, 10);
                            if (isNaN(val) || val < 0) return;
                            try {
                              await setPrizeStock(p.id, val);
                              showToast(`Updated ${p.name} stock to ${val}.`, true);
                            } catch (e: unknown) {
                              showToast(e instanceof Error ? e.message : "Failed to update stock", false);
                            }
                          }}
                          className="btn btn-primary text-xs px-3 py-1"
                          style={{ minHeight: "30px" }}
                        >
                          Set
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
                          className="btn btn-secondary text-xs px-3 py-1"
                          style={{ minHeight: "30px" }}
                        >
                          +10
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>

      <QrCameraScanner
        isOpen={isCameraOpen}
        onClose={() => setIsCameraOpen(false)}
        onScan={(code) => handleLookup(code)}
        title="Prize Counter — Scan Card"
      />
    </HostLock>
  );
}
