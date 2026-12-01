"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  getCard,
  registerCard,
  rechargeCard,
  redeemPromoCode,
  formatRewardSummary,
  updateCardSection,
  subscribeSections,
  renameCard,
  ArcadeCard,
  subscribeAnalytics,
  subscribeInventory,
  ArcadeAnalytics,
} from "@/lib/cards";
import { cardLookupFailureMessage, newRequestId } from "@/lib/cards";
import rewardsData from "@/data/rewards.json";
import QrCameraScanner from "@/components/QrCameraScanner";
import HostLock from "@/components/HostLock";
import {
  playTapSound,
  playScanSound,
  playCoinSound,
  hapticSuccess,
  hapticError,
  hapticTap,
} from "@/lib/audio";

type CashierStep = "scan" | "identity" | "load" | "done";

interface RechargeEntry {
  name: string;
  pesos: number;
  coins: number;
  cardId: string;
  time: string;
}

const CASHIER_STEPS: { key: CashierStep; label: string }[] = [
  { key: "scan", label: "Scan" },
  { key: "identity", label: "Identity" },
  { key: "load", label: "Register" },
  { key: "done", label: "Receipt" },
];

export default function CashierPage() {
  const [cardId, setCardId] = useState("");
  const [card, setCard] = useState<ArcadeCard | null>(null);
  const [step, setStep] = useState<CashierStep>("scan");
  const [name, setName] = useState("");
  const [section, setSection] = useState("");
  const [sectionsList, setSectionsList] = useState<string[]>([]);
  const [sectionSaving, setSectionSaving] = useState(false);
  const [editingSection, setEditingSection] = useState(false);
  const [pesos, setPesos] = useState("");
  const [loading, setLoading] = useState(false);
  // Synchronous in-flight guard: `loading` lags a render, so a double tap would
  // otherwise start a second recharge for the same cash payment.
  const actionLockRef = useRef(false);
  const pendingRechargeRef = useRef<{
    id: string;
    cardId: string;
    pesos: number;
  } | null>(null);
  const [toast, setToast] = useState<{ msg: string; ok: boolean } | null>(null);
  const [newBalance, setNewBalance] = useState<number | null>(null);
  const [lastReceipt, setLastReceipt] = useState<{
    pesos: number;
    coins: number;
    balance: number;
  } | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [keepCameraOpen, setKeepCameraOpen] = useState(false);
  const [analytics, setAnalytics] = useState<Partial<ArcadeAnalytics>>({});
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [rechargeLog, setRechargeLog] = useState<RechargeEntry[]>([]);
  const [promoCode, setPromoCode] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const [renamingPlayer, setRenamingPlayer] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renameSaving, setRenameSaving] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsub = subscribeAnalytics(setAnalytics);
    const unsubInv = subscribeInventory(setInventory);
    const unsubSec = subscribeSections(setSectionsList);
    return () => {
      unsub();
      unsubInv();
      unsubSec();
    };
  }, []);

  function showToast(msg: string, ok: boolean, duration?: number) {
    setToast({ msg, ok });
    if (!ok) hapticError();
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), duration ?? (ok ? 3500 : 5000));
  }

  function reset(openScanner = false) {
    playTapSound();
    hapticTap();
    setCardId("");
    setCard(null);
    setStep("scan");
    setName("");
    setSection("");
    setEditingSection(false);
    setPesos("");
    setPromoCode("");
    setNewBalance(null);
    setLastReceipt(null);
    setToast(null);
    if (openScanner && !keepCameraOpen) {
      setIsCameraOpen(true);
    }
  }

  async function handleScan(idToLookup?: string) {
    const target = (idToLookup || cardId).trim();
    if (!target) return;
    if (idToLookup) setCardId(idToLookup);
    setNewBalance(null);
    setLastReceipt(null);
    setPesos("");
    setPromoCode("");
    setName("");
    setSection("");
    setEditingSection(false);
    setLoading(true);
    try {
      const found = await getCard(target);
      if (!found) {
        showToast(await cardLookupFailureMessage(target), false);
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
      if (found.section) setSection(found.section);
      if (!found.name) {
        setStep("identity");
      } else {
        setStep("load");
      }
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterIdentity() {
    if (!name.trim()) return;
    setLoading(true);
    try {
      const trimmedName = name.trim();
      const trimmedSection = section.trim();
      const targetId = cardId.trim();
      await registerCard(targetId, trimmedName, trimmedSection);
      setCard((prev) =>
        prev ? { ...prev, name: trimmedName, section: trimmedSection || undefined } : prev
      );
      hapticSuccess();
      playTapSound();
      showToast(`Registered ${trimmedName}. Now select coin load.`, true);
      setStep("load");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdateSection(newSec: string) {
    if (!card) return;
    setSectionSaving(true);
    try {
      const clean = newSec.trim();
      await updateCardSection(card.id, clean);
      setCard((prev) => (prev ? { ...prev, section: clean || undefined } : prev));
      setSection(clean);
      setEditingSection(false);
      hapticSuccess();
      showToast(clean ? `Section updated to ${clean}` : "Section cleared", true);
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Failed to update section", false);
    } finally {
      setSectionSaving(false);
    }
  }

  async function handleRecharge() {
    if (actionLockRef.current) return;
    const amount = Math.max(0, parseFloat(pesos));
    if (!amount || amount <= 0) return;
    actionLockRef.current = true;
    setLoading(true);
    // Reuse the previous request id when the last attempt failed, so a retry after
    // a time-out can never load the same cash payment twice.
    const previous = pendingRechargeRef.current;
    const requestId =
      previous && previous.cardId === cardId.trim() && previous.pesos === amount
        ? previous.id
        : newRequestId();
    pendingRechargeRef.current = { id: requestId, cardId: cardId.trim(), pesos: amount };
    try {
      const { newBalance: bal, duplicate } = await rechargeCard(cardId.trim(), amount, {
        requestId,
      });
      pendingRechargeRef.current = null;
      if (duplicate) {
        setNewBalance(bal);
        setCard((prev) => (prev ? { ...prev, coins: bal } : prev));
        showToast("This payment was already loaded — no second load applied.", true);
        setStep("done");
        return;
      }
      const addedCoins = Math.round(amount * 50);
      setNewBalance(bal);
      setCard((prev) => (prev ? { ...prev, coins: bal } : prev));
      setLastReceipt({ pesos: amount, coins: addedCoins, balance: bal });
      playCoinSound();
      hapticSuccess();

      setRechargeLog((prev) =>
        [
          {
            name: card?.name ?? "Player",
            pesos: amount,
            coins: addedCoins,
            cardId: cardId.trim(),
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
          },
          ...prev,
        ].slice(0, 50)
      );

      showToast(`Loaded ${addedCoins} coins. Balance: ${bal}.`, true);
      setStep("done");
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : "Unknown error", false);
    } finally {
      actionLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleRedeemPromo() {
    if (!card || !promoCode.trim()) return;
    setPromoLoading(true);
    try {
      const res = await redeemPromoCode(card.id, promoCode);
      setCard((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          coins: res.newCoins,
          tickets: res.newTickets,
          vouchers: res.vouchers.length > 0 ? [...(prev.vouchers ?? []), ...res.vouchers] : prev.vouchers,
          redeemedPromos: [...(prev.redeemedPromos ?? []), res.code],
        };
      });
      if (res.addedCoins > 0) {
        setNewBalance(res.newCoins);
      }
      setPromoCode("");
      playCoinSound();
      hapticSuccess();
      showToast(`🎟️ Promo ${res.code} applied! ${res.summary || formatRewardSummary(res)}`, true);
    } catch (e: unknown) {
      hapticError();
      showToast(e instanceof Error ? e.message : "Failed to redeem promo code", false);
    } finally {
      setPromoLoading(false);
    }
  }

  async function handleRenamePlayer() {
    if (!card || !renameValue.trim()) return;
    setRenameSaving(true);
    try {
      await renameCard(card.id, renameValue);
      setCard((prev) => (prev ? { ...prev, name: renameValue.trim() } : prev));
      hapticSuccess();
      showToast(`Player renamed to "${renameValue.trim()}".`, true);
      setRenamingPlayer(false);
      setRenameValue("");
    } catch (e: unknown) {
      hapticError();
      showToast(e instanceof Error ? e.message : "Rename failed", false);
    } finally {
      setRenameSaving(false);
    }
  }

  const coins = Math.round((parseFloat(pesos) || 0) * 50);
  const stepIndex = CASHIER_STEPS.findIndex((s) => s.key === step);
  const lowItems = (rewardsData as { id: string; name: string; icon: string; stock?: number }[])
    .map((p) => ({ ...p, rem: inventory[p.id] ?? p.stock ?? 0 }))
    .filter((p) => p.rem <= 3);

  return (
    <HostLock screenTitle="Cashier" screenKey="cashier">
      <div
        className="min-h-dvh flex flex-col relative"
        style={{
          backgroundImage:
            "radial-gradient(ellipse 80% 40% at 50% 0%, rgba(245, 166, 35, 0.14), transparent 70%)",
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

        {/* POS Header */}
        <header
          className="page-header sticky page-header-offset z-30 border-b backdrop-blur-md"
          style={{
            background: "rgba(253, 244, 227, 0.95)",
            borderColor: "rgba(245, 166, 35, 0.35)",
            minHeight: "var(--crew-h)",
          }}
        >
          <div className="header-row max-w-4xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-2">
            <Link
              href="/"
              className="btn btn-secondary header-back text-xs px-3.5 py-1.5"
              id="cashier-back"
            >
              ← Hub
            </Link>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: "var(--coin)", boxShadow: "0 0 8px var(--coin)" }}
              />
              <span className="font-arcade text-base sm:text-lg text-text truncate tracking-wide">
                COIN <span style={{ color: "var(--coin-text)" }}>REGISTER</span>
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playTapSound();
                  setDrawerOpen(true);
                }}
                className="header-action px-3 py-1 rounded-lg font-mono font-bold shrink-0 cursor-pointer active:scale-[0.96]"
                style={{
                  background: "rgba(245, 166, 35, 0.12)",
                  border: "1px solid rgba(245, 166, 35, 0.35)",
                  color: "var(--coin-text)",
                }}
              >
                📊 Shift {rechargeLog.length > 0 ? `(${rechargeLog.length})` : ""}
              </button>
              {step !== "scan" && (
                <button
                  id="cashier-reset"
                  className="btn btn-danger header-action px-3 active:scale-[0.96]"
                  onClick={() => reset(false)}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col px-4 sm:px-6 md:px-8 py-6 max-w-4xl w-full mx-auto gap-6 animate-panel-in">
          {/* POS Register LED Rail */}
          <div className="max-w-lg w-full mx-auto flex items-center justify-between gap-2 px-1">
            {CASHIER_STEPS.map((s, idx) => {
              const isComplete = idx < stepIndex;
              const isActive = idx === stepIndex;
              return (
                <div key={s.key} className="flex items-center flex-1 last:flex-none gap-2">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      className="w-7 h-7 rounded-md flex items-center justify-center font-mono text-xs font-bold transition-[background-color,border-color,color,box-shadow]"
                      style={{
                        background: isActive
                          ? "var(--coin)"
                          : isComplete
                          ? "rgba(46, 125, 50, 0.18)"
                          : "var(--surface)",
                        border: `1px solid ${
                          isActive
                            ? "var(--coin)"
                            : isComplete
                            ? "var(--ok)"
                            : "rgba(200, 150, 62, 0.12)"
                        }`,
                        color: isActive ? "var(--bg)" : isComplete ? "var(--ok)" : "var(--dim-text)",
                        boxShadow: isActive ? "0 0 14px -2px rgba(245, 166, 35, 0.65)" : "none",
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
                  {idx < CASHIER_STEPS.length - 1 && (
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
            <section
              className="rounded-2xl overflow-hidden max-w-md w-full mx-auto my-auto shadow-2xl animate-panel-in"
              style={{
                background: "linear-gradient(180deg, var(--surface-2) 0%, var(--surface) 100%)",
                border: "1px solid rgba(245, 166, 35, 0.4)",
                boxShadow: "0 20px 50px -20px rgba(245, 166, 35, 0.25)",
              }}
            >
              <div
                className="px-5 py-3 flex items-center justify-between border-b"
                style={{
                  background: "rgba(245, 166, 35, 0.09)",
                  borderColor: "rgba(245, 166, 35, 0.25)",
                }}
              >
                <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                  🪙 POS Terminal · ₱1 = 50c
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
                    background: keepCameraOpen ? "rgba(245, 166, 35, 0.2)" : "rgba(200, 150, 62, 0.05)",
                    color: keepCameraOpen ? "var(--coin)" : "var(--muted)",
                    border: `1px solid ${keepCameraOpen ? "var(--coin)" : "rgba(200, 150, 62, 0.12)"}`,
                  }}
                >
                  {keepCameraOpen ? "📷 Always-On: ON" : "📷 Keep Camera Open"}
                </button>
              </div>

              <div className="p-5 sm:p-6 flex flex-col gap-4">
                <div className="text-center">
                  <h2 className="font-arcade text-xl text-text">Scan Player Card</h2>
                  <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                    Register new passes or top up coins from cash.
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
                      handleScan(code);
                    }}
                    title="Cashier — Always-On Scanner"
                  />
                ) : (
                  <button
                    id="cashier-camera-btn"
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setIsCameraOpen(true);
                    }}
                    className="w-full rounded-xl py-4 px-5 font-arcade text-base font-bold flex items-center justify-center gap-2 cursor-pointer active:scale-[0.96]"
                    style={{
                      minHeight: "58px",
                      background: "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                      color: "var(--bg)",
                      borderBottom: "4px solid var(--muted)",
                      boxShadow: "0 10px 25px -8px rgba(245, 166, 35, 0.45)",
                    }}
                  >
                    <span>📷 Scan QR with Camera</span>
                  </button>
                )}

                <div className="flex items-center gap-3">
                  <div className="flex-1 h-px" style={{ background: "rgba(200, 150, 62, 0.08)" }} />
                  <span className="label-caps" style={{ color: "var(--dim-text)" }}>
                    or enter manually
                  </span>
                  <div className="flex-1 h-px" style={{ background: "rgba(200, 150, 62, 0.08)" }} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cashier-card-id" className="label-caps" style={{ color: "var(--muted)" }}>
                    Card ID
                  </label>
                  <input
                    id="cashier-card-id"
                    type="text"
                    value={cardId}
                    onChange={(e) => setCardId(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleScan()}
                    placeholder="Scan QR or type card ID"
                    autoFocus
                    className="w-full px-4 py-3 text-base font-mono"
                  />
                </div>

                <button
                  id="cashier-scan-btn"
                  className="btn btn-secondary w-full active:scale-[0.96]"
                  onClick={() => handleScan()}
                  disabled={loading || !cardId.trim()}
                  style={{ minHeight: "48px" }}
                >
                  {loading ? "Looking up…" : "Look Up Card ID"}
                </button>
              </div>
            </section>
          )}

          {/* STEP 2: IDENTITY */}
          {step === "identity" && (
            <section
              className="rounded-2xl overflow-hidden max-w-md w-full mx-auto shadow-2xl animate-panel-in"
              style={{
                background: "linear-gradient(180deg, var(--surface-2) 0%, var(--surface) 100%)",
                border: "1px solid rgba(245, 166, 35, 0.4)",
              }}
            >
              <div
                className="px-5 py-3 flex items-center justify-between gap-2 border-b"
                style={{ background: "rgba(245, 166, 35, 0.09)", borderColor: "rgba(245, 166, 35, 0.25)" }}
              >
                <div>
                  <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                    New Pass Registration
                  </span>
                  <h2 className="font-arcade text-lg text-text">Player Identity</h2>
                </div>
                <button
                  type="button"
                  id="cashier-cancel-register"
                  onClick={() => reset(false)}
                  className="label-caps px-2.5 py-1 rounded cursor-pointer active:scale-[0.96]"
                  style={{
                    fontSize: "9px",
                    background: "rgba(183, 28, 28, 0.14)",
                    color: "var(--err)",
                    border: "1px solid rgba(183, 28, 28, 0.4)",
                  }}
                >
                  ✕ Cancel
                </button>
              </div>

              <div className="p-5 sm:p-6 flex flex-col gap-4">
                <p className="text-xs font-mono" style={{ color: "var(--muted)" }}>
                  CARD #{cardId.slice(0, 8).toUpperCase()}
                </p>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cashier-name" className="label-caps" style={{ color: "var(--muted)" }}>
                    Player Name
                  </label>
                  <input
                    id="cashier-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleRegisterIdentity()}
                    placeholder="Full name"
                    autoFocus
                    className="w-full px-4 py-3 text-base"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="cashier-section" className="label-caps" style={{ color: "var(--muted)" }}>
                      Section (Optional)
                    </label>
                    {sectionsList.length > 0 && (
                      <span className="text-[10px]" style={{ color: "var(--dim-text)" }}>
                        {sectionsList.length} saved
                      </span>
                    )}
                  </div>
                  {sectionsList.length > 0 && (
                    <select
                      aria-label="Choose existing section"
                      value={sectionsList.includes(section) ? section : ""}
                      onChange={(e) => setSection(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm rounded"
                      style={{
                        background: "var(--bg)",
                        border: "1px solid var(--border)",
                        color: "var(--text)",
                      }}
                    >
                      <option value="">— Pick from saved sections (or type below) —</option>
                      {sectionsList.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    id="cashier-section"
                    type="text"
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleRegisterIdentity()}
                    placeholder="Type new section (e.g. 10-Newton)"
                    className="w-full px-4 py-2.5 text-sm"
                  />
                </div>

                <button
                  id="cashier-register-btn"
                  className="w-full rounded-xl py-3.5 font-arcade text-base font-bold cursor-pointer active:scale-[0.96] disabled:opacity-45"
                  onClick={handleRegisterIdentity}
                  disabled={loading || !name.trim()}
                  style={{
                    minHeight: "52px",
                    background: "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                    color: "var(--bg)",
                    borderBottom: "4px solid var(--muted)",
                  }}
                >
                  {loading ? "Saving…" : "Continue to Register →"}
                </button>
              </div>
            </section>
          )}

          {/* STEP 3: POS REGISTER (LOAD + PROMO) */}
          {step === "load" && card && (
            <div className="flex flex-col gap-4 max-w-lg w-full mx-auto animate-panel-in">
              {/* POS LCD Customer Display */}
              <section
                className="rounded-2xl p-4 sm:p-5 flex flex-col gap-3 shadow-xl"
                style={{
                  background: "linear-gradient(135deg, var(--surface-2) 0%, var(--surface) 100%)",
                  border: "1px solid rgba(245, 166, 35, 0.45)",
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="label-caps block" style={{ fontSize: "9px", color: "var(--coin-text)" }}>
                      Customer Display
                    </span>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <p className="font-arcade text-xl text-text truncate">{card.name}</p>
                      {card.section && (
                        <span
                          className="px-2 py-0.5 rounded text-[11px] font-bold"
                          style={{
                            background: "rgba(245, 166, 35, 0.14)",
                            border: "1px solid rgba(245, 166, 35, 0.4)",
                            color: "var(--primary-text)",
                          }}
                        >
                          🏫 {card.section}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setEditingSection((v) => !v);
                        }}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        {editingSection ? "Done" : "Edit section"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setRenamingPlayer((v) => !v);
                          setRenameValue(card.name || "");
                        }}
                        className="text-[11px] underline cursor-pointer"
                        style={{ color: "var(--muted)" }}
                      >
                        {renamingPlayer ? "Cancel rename" : "✏️ Rename"}
                      </button>
                    </div>
                    {renamingPlayer && (
                      <div className="flex items-center gap-1.5 mt-2">
                        <input
                          type="text"
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleRenamePlayer();
                            if (e.key === "Escape") { setRenamingPlayer(false); setRenameValue(""); }
                          }}
                          autoFocus
                          placeholder="New player name…"
                          className="px-2 py-1 text-sm rounded flex-1 min-w-0"
                          style={{ background: "var(--bg)", border: "1px solid var(--coin)", color: "var(--text)" }}
                        />
                        <button
                          type="button"
                          onClick={handleRenamePlayer}
                          disabled={renameSaving || !renameValue.trim()}
                          className="btn text-xs px-3 py-1 shrink-0"
                          style={{ minHeight: "32px", background: "rgba(46, 125, 50, 0.14)", color: "var(--ok)", border: "1px solid rgba(46, 125, 50, 0.35)" }}
                        >
                          {renameSaving ? "…" : "Save"}
                        </button>
                      </div>
                    )}
                    <p className="text-xs font-mono mt-0.5" style={{ color: "var(--dim-text)" }}>
                      ID #{cardId.slice(0, 8).toUpperCase()}
                    </p>
                  </div>

                  <div
                    className="px-3.5 py-2 rounded-xl flex items-center gap-3 shrink-0 font-mono"
                    style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                  >
                    <div className="text-right">
                      <span className="font-bold text-xl block leading-none" style={{ color: "var(--coin-text)" }}>
                        {newBalance ?? card.coins}
                      </span>
                      <span className="label-caps" style={{ fontSize: "8px", color: "var(--muted)" }}>
                        Coins
                      </span>
                    </div>
                    <div className="w-px h-7 bg-surface/10" />
                    <div className="text-right">
                      <span className="font-bold text-xl block leading-none" style={{ color: "var(--secondary-text)" }}>
                        {card.tickets}
                      </span>
                      <span className="label-caps" style={{ fontSize: "8px", color: "var(--muted)" }}>
                        Tix
                      </span>
                    </div>
                  </div>
                </div>

                {editingSection && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t" style={{ borderColor: "rgba(200, 150, 62, 0.08)" }}>
                    {sectionsList.length > 0 && (
                      <select
                        aria-label="Select section"
                        value={sectionsList.includes(section) ? section : ""}
                        onChange={(e) => {
                          if (e.target.value) handleUpdateSection(e.target.value);
                        }}
                        disabled={sectionSaving}
                        className="px-2 py-1 text-xs rounded max-w-[150px]"
                        style={{
                          background: "var(--bg)",
                          border: "1px solid var(--border)",
                          color: "var(--text)",
                        }}
                      >
                        <option value="">Pick section…</option>
                        {sectionsList.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={section}
                      onChange={(e) => setSection(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleUpdateSection(section)}
                      placeholder="Set/change section"
                      className="flex-1 min-w-0 px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateSection(section)}
                      disabled={sectionSaving || section.trim() === (card.section || "")}
                      className="px-3 py-1 rounded text-xs font-bold cursor-pointer disabled:opacity-40 active:scale-[0.96]"
                      style={{
                        background: "rgba(245, 166, 35, 0.15)",
                        border: "1px solid rgba(245, 166, 35, 0.4)",
                        color: "var(--primary-text)",
                      }}
                    >
                      {sectionSaving ? "…" : "Save"}
                    </button>
                  </div>
                )}
              </section>

              {/* Metallic Peso Keypad Register */}
              <section
                className="rounded-2xl p-5 flex flex-col gap-4 shadow-2xl"
                style={{
                  background: "linear-gradient(180deg, var(--surface) 0%, var(--surface) 100%)",
                  border: "1px solid rgba(200, 150, 62, 0.12)",
                }}
              >
                <div className="flex items-center justify-between">
                  <label htmlFor="cashier-pesos" className="label-caps" style={{ color: "var(--muted)" }}>
                    Cash Denomination (₱)
                  </label>
                  <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                    ₱1 = 50 coins
                  </span>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[5, 10, 20, 50, 100, 200].map((preset) => {
                    const active = pesos === String(preset);
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          playTapSound();
                          setPesos(String(preset));
                        }}
                        className="py-3 px-1 rounded-xl text-sm font-mono font-bold transition-[transform,background-color,border-color,color] cursor-pointer active:scale-[0.96]"
                        style={{
                          background: active ? "rgba(245, 166, 35, 0.22)" : "var(--bg)",
                          border: `1px solid ${active ? "var(--coin)" : "rgba(200, 150, 62, 0.1)"}`,
                          borderBottom: `4px solid ${active ? "var(--coin)" : "var(--bg)"}`,
                          color: active ? "var(--coin)" : "var(--text)",
                        }}
                      >
                        ₱{preset}
                      </button>
                    );
                  })}
                </div>

                <input
                  id="cashier-pesos"
                  type="number"
                  min={1}
                  value={pesos}
                  onChange={(e) => setPesos(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !loading && handleRecharge()}
                  placeholder="Custom ₱ amount (e.g. 50)"
                  autoFocus
                  className="w-full px-4 py-3 text-base font-mono"
                />

                <div
                  className="flex items-center justify-between px-4 py-3 rounded-xl"
                  style={{ background: "var(--bg)", border: "1px solid rgba(245, 166, 35, 0.28)" }}
                >
                  <span className="label-caps" style={{ color: "var(--muted)" }}>
                    Coin Tray Output
                  </span>
                  <span className="font-mono font-bold text-2xl" style={{ color: "var(--coin-text)" }}>
                    +{coins} COINS
                  </span>
                </div>

                <button
                  id="cashier-load-btn"
                  className="w-full rounded-xl py-4 font-arcade text-base font-bold cursor-pointer active:scale-[0.96] disabled:opacity-45"
                  onClick={handleRecharge}
                  disabled={loading || !pesos || parseFloat(pesos) <= 0}
                  style={{
                    minHeight: "54px",
                    background: "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                    color: "var(--bg)",
                    borderBottom: "4px solid var(--muted)",
                  }}
                >
                  {loading ? "Dispensing…" : "Insert Coins →"}
                </button>
              </section>

              {/* Voucher / Promo Slot */}
              <section
                className="rounded-2xl p-4 flex flex-col gap-2"
                style={{ background: "var(--surface)", border: "1px dashed rgba(200, 150, 62, 0.14)" }}
              >
                <span className="label-caps" style={{ fontSize: "9px", color: "var(--primary-text)" }}>
                  🎟️ Promo / Voucher Slot
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => e.key === "Enter" && handleRedeemPromo()}
                    placeholder="Enter voucher code"
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono uppercase"
                  />
                  <button
                    type="button"
                    onClick={handleRedeemPromo}
                    disabled={promoLoading || !promoCode.trim()}
                    className="btn btn-secondary px-4 text-xs shrink-0 active:scale-[0.96]"
                    style={{ minHeight: "38px" }}
                  >
                    {promoLoading ? "..." : "Apply"}
                  </button>
                </div>
                {(card.vouchers ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(card.vouchers ?? []).map((v) => (
                      <span
                        key={v.id}
                        className="px-2 py-0.5 rounded text-[11px] font-semibold"
                        style={{
                          background: "rgba(245, 166, 35, 0.12)",
                          color: "var(--primary-text)",
                          border: "1px solid rgba(245, 166, 35, 0.3)",
                        }}
                      >
                        🎟️ {v.label}
                      </span>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* STEP 4: THERMAL POS RECEIPT */}
          {step === "done" && card && (
            <section
              className="rounded-2xl overflow-hidden max-w-md w-full mx-auto my-auto shadow-2xl animate-panel-in"
              style={{
                background: "var(--surface)",
                border: "1px solid rgba(245, 166, 35, 0.4)",
              }}
            >
              <div
                className="px-6 py-5 flex flex-col items-center text-center gap-2 border-b border-dashed"
                style={{
                  background: "linear-gradient(180deg, rgba(245, 166, 35, 0.12) 0%, transparent 100%)",
                  borderColor: "rgba(200, 150, 62, 0.16)",
                }}
              >
                <div
                  className="w-14 h-14 rounded-full flex items-center justify-center text-2xl font-bold"
                  style={{
                    background: "rgba(46, 125, 50, 0.16)",
                    color: "var(--ok)",
                    border: "1px solid var(--ok)",
                  }}
                >
                  ✓
                </div>
                <span
                  className="label-caps px-3 py-1 rounded-full"
                  style={{
                    background: "rgba(46, 125, 50, 0.14)",
                    color: "var(--ok)",
                  }}
                >
                  PAID · RECEIPT
                </span>
                <p className="font-arcade text-xl text-text">Recharge Complete</p>
              </div>

              <div className="p-6 flex flex-col gap-4">
                <div
                  className="w-full rounded-xl p-4 flex flex-col gap-2.5 text-sm font-mono"
                  style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.08)" }}
                >
                  <div className="flex justify-between">
                    <span style={{ color: "var(--muted)" }}>Player</span>
                    <span className="text-text font-bold">{card.name}</span>
                  </div>
                  {lastReceipt && (
                    <>
                      <div className="flex justify-between">
                        <span style={{ color: "var(--muted)" }}>Cash Paid</span>
                        <span style={{ color: "var(--ok)" }}>₱{lastReceipt.pesos}</span>
                      </div>
                      <div className="flex justify-between">
                        <span style={{ color: "var(--muted)" }}>Coins Loaded</span>
                        <span style={{ color: "var(--coin-text)" }}>+{lastReceipt.coins}c</span>
                      </div>
                    </>
                  )}
                  <div
                    className="flex justify-between pt-2 border-t border-dashed"
                    style={{ borderColor: "rgba(200, 150, 62, 0.12)" }}
                  >
                    <span style={{ color: "var(--muted)" }}>New Coin Balance</span>
                    <span className="font-bold text-text">{newBalance ?? card.coins}c</span>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 w-full">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
                    <button
                      type="button"
                      id="cashier-scan-next-btn"
                      className="rounded-xl py-3.5 font-arcade text-sm font-bold cursor-pointer active:scale-[0.96]"
                      onClick={() => reset(true)}
                      style={{
                        minHeight: "50px",
                        background: "linear-gradient(135deg, var(--coin) 0%, var(--secondary) 100%)",
                        color: "var(--bg)",
                        borderBottom: "4px solid var(--muted)",
                      }}
                    >
                      📷 Scan Next
                    </button>
                    <button
                      id="cashier-new-btn"
                      className="btn btn-primary w-full active:scale-[0.96]"
                      onClick={() => reset(false)}
                      style={{ minHeight: "50px" }}
                    >
                      Next Card
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playTapSound();
                      setPesos("");
                      setStep("load");
                    }}
                    className="btn btn-secondary w-full text-xs active:scale-[0.96]"
                    style={{ minHeight: "40px" }}
                  >
                    Load More for {card.name}
                  </button>
                </div>
              </div>
            </section>
          )}
        </main>

        {/* Shift Telemetry & Session Log Drawer */}
        {drawerOpen && (
          <div
            className="fixed inset-0 z-50 flex flex-col overflow-y-auto p-4 sm:p-6 animate-panel-in"
            style={{ background: "rgba(253, 244, 227, 0.96)", backdropFilter: "blur(10px)" }}
          >
            <div className="max-w-3xl w-full mx-auto flex flex-col gap-5 py-2">
              <div
                className="flex items-center justify-between gap-3 border-b pb-4"
                style={{ borderColor: "var(--border)" }}
              >
                <div>
                  <span className="label-caps" style={{ color: "var(--coin-text)" }}>
                    Register Operations
                  </span>
                  <h2 className="font-arcade text-xl text-text mt-0.5">
                    Shift Summary &amp; Telemetry
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playTapSound();
                    setDrawerOpen(false);
                  }}
                  className="btn btn-secondary text-xs px-4 active:scale-[0.96]"
                  style={{ minHeight: "38px" }}
                >
                  ✕ Close
                </button>
              </div>

              {lowItems.length > 0 && (
                <div
                  className="rounded-lg px-3.5 py-2.5 flex flex-wrap items-center gap-2 border text-xs"
                  style={{ background: "rgba(245, 166, 35, 0.08)", borderColor: "rgba(245, 166, 35, 0.35)" }}
                >
                  <span className="label-caps" style={{ fontSize: "9px", color: "var(--coin-text)" }}>
                    ⚠️ Prize Counter Low Stock:
                  </span>
                  {lowItems.map((p) => (
                    <span key={p.id} className="font-mono" style={{ color: p.rem === 0 ? "var(--err)" : "var(--coin)" }}>
                      {p.icon} {p.name} ({p.rem === 0 ? "OUT" : `${p.rem} left`})
                    </span>
                  ))}
                </div>
              )}

              <div className="card p-4 grid grid-cols-2 md:grid-cols-3 gap-3">
                {[
                  { label: "Cash Collected", value: `₱${Math.round((analytics.totalRechargedCoins ?? 0) / 50)}`, color: "var(--ok)" },
                  { label: "Coins Loaded", value: analytics.totalRechargedCoins ?? 0, color: "var(--coin-text)" },
                  { label: "Total Plays", value: analytics.totalPlays ?? 0, color: "var(--primary-text)" },
                  { label: "Coins Spent", value: analytics.totalCoinsSpent ?? 0, color: "var(--coin-text)" },
                  { label: "Tickets Awarded", value: analytics.totalTicketsAwarded ?? 0, color: "var(--secondary-text)" },
                  { label: "Tickets Redeemed", value: analytics.totalTicketsRedeemed ?? 0, color: "var(--err)" },
                ].map(({ label, value, color }) => (
                  <div
                    key={label}
                    className="flex flex-col gap-0.5 p-3 rounded-lg"
                    style={{ background: "var(--bg)", border: "1px solid rgba(200, 150, 62, 0.06)" }}
                  >
                    <span className="font-mono font-bold text-lg sm:text-xl" style={{ color }}>
                      {value}
                    </span>
                    <span className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
                      {label}
                    </span>
                  </div>
                ))}
              </div>

              <div className="card p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="label-caps" style={{ color: "var(--muted)" }}>
                      Session Log
                    </span>
                    {rechargeLog.length > 0 && (
                      <>
                        <span
                          className="font-mono text-xs px-2 py-0.5 rounded-full"
                          style={{ background: "rgba(46, 125, 50, 0.14)", color: "var(--ok)" }}
                        >
                          ₱{rechargeLog.reduce((s, e) => s + e.pesos, 0).toLocaleString()}
                        </span>
                        <span
                          className="font-mono text-xs px-2 py-0.5 rounded-full"
                          style={{ background: "rgba(245, 166, 35, 0.14)", color: "var(--coin-text)" }}
                        >
                          +{rechargeLog.reduce((s, e) => s + e.coins, 0).toLocaleString()}c
                        </span>
                      </>
                    )}
                  </div>
                  {rechargeLog.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRechargeLog([])}
                      className="label-caps px-2 py-1 rounded cursor-pointer"
                      style={{ color: "var(--err)" }}
                    >
                      Clear Log
                    </button>
                  )}
                </div>

                {rechargeLog.length === 0 ? (
                  <p className="text-xs italic py-4 text-center" style={{ color: "var(--dim-text)" }}>
                    No recharges recorded yet this session.
                  </p>
                ) : (
                  <ul className="divide-y max-h-72 overflow-y-auto" style={{ borderColor: "rgba(200, 150, 62, 0.06)" }}>
                    {rechargeLog.map((entry, idx) => (
                      <li key={idx} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="flex flex-col gap-0.5 min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-text truncate">{entry.name}</span>
                            <span className="font-mono text-[10px] shrink-0" style={{ color: "var(--dim-text)" }}>
                              #{entry.cardId.slice(0, 8).toUpperCase()}
                            </span>
                          </div>
                          <span className="text-[10px] font-mono" style={{ color: "var(--dim-text)" }}>
                            {entry.time}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 font-mono shrink-0">
                          <span className="font-bold" style={{ color: "var(--ok)" }}>
                            ₱{entry.pesos}
                          </span>
                          <span className="font-bold" style={{ color: "var(--coin-text)" }}>
                            +{entry.coins}c
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        <QrCameraScanner
          isOpen={isCameraOpen}
          onClose={() => setIsCameraOpen(false)}
          onScan={(code) => handleScan(code)}
          title="Cashier — Scan Player Card"
        />
      </div>
    </HostLock>
  );
}



