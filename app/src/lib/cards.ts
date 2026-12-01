import { db } from "@/lib/firebase";
import rewardsData from "@/data/rewards.json";
import { PASSPORT_MILESTONES, PASSPORT_STAMPS } from "@/lib/passport";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
  collection,
  query,
  onSnapshot,
  increment,
  arrayUnion,
  runTransaction,
  writeBatch,
} from "firebase/firestore";

// ─── Test Mode (Isolated Mock Collections) ────────────────────────
const TEST_MODE_KEY = "arcade_test_mode";

export function isTestMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(TEST_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setTestMode(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) window.localStorage.setItem(TEST_MODE_KEY, "1");
    else window.localStorage.removeItem(TEST_MODE_KEY);
  } catch {}
  window.location.reload();
}

type CollectionName = "cards" | "system" | "promos" | "drops";

function colName(name: CollectionName): string {
  return isTestMode() ? `test_${name}` : name;
}

/**
 * The card collection belonging to the OTHER dataset (live <-> test).
 * Used only to explain a miss, never to read balances across datasets.
 */
function siblingCardsCollection(): string {
  return isTestMode() ? "cards" : "test_cards";
}

// ─── Types ────────────────────────────────────────────────────────

export interface GameAnalyticsItem {
  plays: number;
  coinsSpent: number;
  ticketsAwarded: number;
}

export interface ArcadeAnalytics {
  totalRechargedPesos: number;
  totalRechargedCoins: number;
  totalPlays: number;
  totalCoinsSpent: number;
  totalTicketsAwarded: number;
  totalTicketsRedeemed: number;
  games: Record<string, GameAnalyticsItem>;
}

/**
 * Resolve per-game analytics from `system/analytics`, supporting both nested
 * `games[key]` objects and legacy dotted top-level keys (`"games.<key>.plays"`).
 */
export function getGameAnalytics(
  analytics: Partial<ArcadeAnalytics>,
  game: { id: string; name: string }
): GameAnalyticsItem {
  const games = analytics.games ?? {};
  const raw = analytics as Record<string, unknown>;
  const nameKey = game.name.replace(/[.#$/[\]]/g, "_");
  const idKey = game.id.replace(/[.#$/[\]]/g, "_");
  const nested = games[nameKey] ?? games[idKey];

  const legacyNum = (field: keyof GameAnalyticsItem): number => {
    const byName = raw[`games.${nameKey}.${field}`];
    const byId = raw[`games.${idKey}.${field}`];
    return (typeof byName === "number" ? byName : 0) + (typeof byId === "number" ? byId : 0);
  };

  return {
    plays: (nested?.plays ?? 0) + legacyNum("plays"),
    coinsSpent: (nested?.coinsSpent ?? 0) + legacyNum("coinsSpent"),
    ticketsAwarded: (nested?.ticketsAwarded ?? 0) + legacyNum("ticketsAwarded"),
  };
}

export type RewardType =
  | "coins"
  | "tickets"
  | "free_play"
  | "play_discount"
  | "prize_discount"
  | "ticket_boost"
  | "free_crate";

export type VoucherUnit = "percent" | "flat" | "multiplier" | "uses";

export interface CardVoucher {
  id: string;
  type: Exclude<RewardType, "coins" | "tickets">;
  label: string;
  value: number;
  unit?: VoucherUnit;
  gameId?: string;
  gameName?: string;
  source: string;
  createdAt: string;
}

export interface RewardSpec {
  type: RewardType;
  amount: number;
  unit?: VoucherUnit;
  label?: string;
  gameId?: string;
  gameName?: string;
}

/**
 * Format any RewardSpec (or legacy currency/amount promo/drop) into a concise human-readable label.
 */
export function formatRewardSummary(spec: {
  rewardType?: RewardType;
  type?: RewardType;
  currency?: "coins" | "tickets";
  amount?: number;
  value?: number;
  unit?: VoucherUnit;
  gameId?: string;
  gameName?: string;
  rewards?: RewardSpec[];
}): string {
  if (spec.rewards && spec.rewards.length > 0) {
    return spec.rewards.map((r) => formatRewardSummary(r)).join(" + ");
  }
  const rType: RewardType = spec.rewardType ?? spec.type ?? spec.currency ?? "coins";
  const val = Math.max(0, spec.amount ?? spec.value ?? 0);
  const scope = spec.gameId && spec.gameId !== "any" ? ` (${spec.gameName || spec.gameId})` : "";

  switch (rType) {
    case "coins":
      return `+${val} coins`;
    case "tickets":
      return `+${val} tickets`;
    case "free_play":
      return `${val > 1 ? `${val} Free Plays` : "1 Free Play"}${scope}`;
    case "play_discount":
      return spec.unit === "flat"
        ? `-${val} coins off Play${scope}`
        : `${val}% Off Play${scope}`;
    case "prize_discount":
      return spec.unit === "flat"
        ? `-${val} tix off Prize`
        : `${val}% Off Prize`;
    case "ticket_boost":
      return `${val}× Ticket Boost${scope}`;
    case "free_crate":
      return val > 1 ? `${val} Free Crate Spins` : "1 Free Crate Spin";
  }
}

export function buildVoucherFromSpec(spec: RewardSpec, source: string): CardVoucher {
  if (spec.type === "coins" || spec.type === "tickets") {
    throw new Error("Currency rewards cannot be converted into vouchers.");
  }
  const cleanVal = Math.max(1, Number.isFinite(spec.amount) ? spec.amount : 1);
  const voucher: CardVoucher = {
    id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: spec.type,
    label: (spec.label || "").trim() || formatRewardSummary(spec),
    value: cleanVal,
    source,
    createdAt: new Date().toISOString(),
  };
  if (spec.unit) voucher.unit = spec.unit;
  if (spec.gameId && spec.gameId !== "any") {
    voucher.gameId = spec.gameId;
    if (spec.gameName) voucher.gameName = spec.gameName;
  }
  return voucher;
}

/**
 * Compute discounted coin/ticket cost given a percentage (0-100) or flat discount.
 */
export function computeDiscountedCost(
  baseCost: number,
  discount: { percent?: number; flat?: number }
): number {
  let cost = Math.max(0, Math.round(baseCost));
  if (discount.percent && discount.percent > 0) {
    const pct = Math.min(100, discount.percent);
    cost = Math.max(0, Math.round(cost * (1 - pct / 100)));
  }
  if (discount.flat && discount.flat > 0) {
    cost = Math.max(0, cost - Math.round(discount.flat));
  }
  return cost;
}

export interface CardLog {
  id: string;
  type: "recharge" | "charge" | "win" | "loss" | "redeem" | "refund" | "voucher";
  currency: "coins" | "tickets";
  delta: number;
  balanceAfter: number;
  label: string;
  timestamp: string; // ISO timestamp
}

export interface ArcadeCard {
  id: string;           // UUID — also the Firestore document ID
  name: string | null;  // null = unregistered (blank card)
  section?: string;     // Student section / class (e.g. "10-Newton")
  coins: number;
  tickets: number;
  frozen?: boolean;
  stealth?: boolean;     // Admin/staff stealth card: hidden from leaderboards & skips logs/analytics/stock/promo-uses
  playedGames?: string[]; // IDs of single-play games this card has already played
  passportMilestones?: string[]; // Unlocked Math Passport milestone keys
  redeemedPromos?: string[]; // Uppercase promo codes already claimed by this card
  claimedQuests?: string[]; // Quest IDs already claimed by this card
  vouchers?: CardVoucher[]; // Active perks/vouchers (free plays, discounts, boosts, crate spins)
  createdAt: Timestamp | null;
  registeredAt: Timestamp | null;
  recentLogs?: CardLog[];
  requestIds?: string[]; // Recent money-action request IDs (double-tap / retry guard)
}

// ─── Helpers ──────────────────────────────────────────────────────

function makeLog(log: Omit<CardLog, "id">): CardLog {
  return {
    ...log,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
}

function appendLog(
  existingLogs: CardLog[] | undefined,
  log: Omit<CardLog, "id"> | CardLog
): CardLog[] {
  const newLog: CardLog = "id" in log ? log : makeLog(log);
  const list = [newLog, ...(existingLogs || [])];
  return list.slice(0, 15); // keep latest 15 actions to remain ultra-lightweight (< 2KB)
}

/** The only characters an arcade card ID may contain (test cards use TEST-01). */
const CARD_ID_PATTERN = /^[A-Z0-9-]+$/;

/**
 * Canonical form of a card code: trimmed, uppercased, inner whitespace removed.
 * Printed cards, hand-typed entry and QR payloads all converge on this form so a
 * code can never resolve to one document ID and then be written to another.
 */
export function normalizeCardId(raw: string): string {
  return (raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

/** True when a code can safely be used as a card document ID. */
export function isValidCardId(raw: string): boolean {
  return CARD_ID_PATTERN.test(normalizeCardId(raw));
}

/** How many recent money-action request IDs a card remembers. */
const REQUEST_ID_LIMIT = 8;

/**
 * Unique ID for one money action. Replaying the same ID is a no-op, so a double
 * tap or a retry after a slow/timed-out acknowledgement can never charge twice.
 */
export function newRequestId(): string {
  try {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === "function") return c.randomUUID();
  } catch {
    // Older browsers or non-secure contexts: fall through to a local unique ID.
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Candidate document IDs for a scanned/typed code, most canonical first.
 * Older batches may have been stored with lowercase letters or punctuation, so
 * the literal text is tried last before a card is declared missing.
 */
function cardIdCandidates(raw: string): string[] {
  const canonical = normalizeCardId(raw);
  if (!canonical) return [];
  const alnum = canonical.replace(/[^A-Z0-9]/g, "");
  const literal = (raw ?? "").trim();
  return Array.from(new Set([canonical, alnum, canonical.toLowerCase(), literal])).filter(Boolean);
}

/**
 * Convert a Firestore snapshot into a card.
 * The stored data is spread FIRST so a legacy `id` field inside a document can
 * never shadow the real document ID that every later write depends on.
 */
function toCard(snapshot: { id: string; data: () => unknown }): ArcadeCard {
  const data = (snapshot.data() ?? {}) as Record<string, unknown>;
  return { ...data, id: snapshot.id } as ArcadeCard;
}

/** Fetch a card by ID from Firestore (tolerates legacy casing and whitespace). */
export async function getCard(id: string): Promise<ArcadeCard | null> {
  for (const candidate of cardIdCandidates(id)) {
    const snap = await getDoc(doc(db, colName("cards"), candidate));
    if (snap.exists()) return toCard(snap);
  }
  return null;
}

/** Canonical Firestore document ID for whatever was scanned, typed or stored. */
export async function resolveCardId(id: string): Promise<string> {
  return (await getCard(id))?.id ?? normalizeCardId(id);
}

/** A document reference for a card, resolved to its real document ID. */
async function cardRefFor(rawId: string) {
  const id = await resolveCardId(rawId);
  return doc(db, colName("cards"), id);
}

/** Which dataset a code lives in, when the ACTIVE dataset has no such card. */
export async function findCardInOtherDataset(
  id: string
): Promise<"live" | "test" | null> {
  const collectionName = siblingCardsCollection();
  for (const candidate of cardIdCandidates(id)) {
    try {
      const snap = await getDoc(doc(db, collectionName, candidate));
      if (snap.exists()) return isTestMode() ? "live" : "test";
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Operator-facing reason a card lookup missed.
 * Never a bare "not found" when the card actually exists somewhere: a card
 * registered in Test Mode (or in the real dataset) is called out explicitly.
 */
export async function cardLookupFailureMessage(id: string): Promise<string> {
  const elsewhere = await findCardInOtherDataset(id);
  if (elsewhere === "test") {
    return "Card is TEST MODE data (test_cards). Switch Test Mode ON to use it.";
  }
  if (elsewhere === "live") {
    return "That is a REAL player card. Turn Test Mode OFF to use it.";
  }
  return "Card not found. Check the QR and scan again.";
}

/**
 * Create a blank (unregistered) card document in Firestore.
 * Refuses to touch an existing document so a colliding ID can never wipe a
 * registered player's name and balance. Returns false when nothing was written.
 */
export async function createBlankCard(id: string): Promise<boolean> {
  const cleanId = normalizeCardId(id);
  if (!cleanId) throw new Error("Card ID is required.");
  if (!CARD_ID_PATTERN.test(cleanId)) {
    throw new Error(
      `Card ID "${cleanId}" has characters that are not allowed. Use A-Z, 0-9 and dashes only.`
    );
  }
  if (isTestMode() && !cleanId.startsWith("TEST-")) {
    throw new Error(
      "Test Mode cards must start with TEST- so they can never be mixed up with real player cards."
    );
  }
  const cardRef = doc(db, colName("cards"), cleanId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (snap.exists()) return false;
    tx.set(cardRef, {
      name: null,
      coins: 0,
      tickets: 0,
      createdAt: serverTimestamp(),
      registeredAt: null,
      recentLogs: [],
    });
    return true;
  });
}

/**
 * Register an unregistered card — attach a player name (and optional section).
 * Throws if the card doesn't exist or is already registered.
 */
export async function registerCard(id: string, name: string, section?: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Player name is required.");
  const card = await getCard(id);
  const cardId = card ? card.id : id.trim();
  if (!card) throw new Error("Card not found. Check the QR and scan again.");
  if (typeof card.name === "string" && card.name.trim())
    throw new Error(`Card already registered to ${card.name}.`);
  const cleanSection = section?.trim() || "";
  const payload: Record<string, unknown> = {
    name: trimmed,
    registeredAt: serverTimestamp(),
  };
  if (cleanSection) {
    payload.section = cleanSection;
  }
  await updateDoc(doc(db, colName("cards"), cardId), payload);
  if (cleanSection) {
    await addSectionToList(cleanSection);
  }
}

/**
 * Rename a player card's display name.
 */
export async function renameCard(id: string, newName: string): Promise<void> {
  const clean = newName.trim();
  if (!clean) throw new Error("Name cannot be empty.");
  await updateDoc(await cardRefFor(id), { name: clean });
}

/**
 * Toggle Stealth (Admin) mode on a card.
 * Stealth cards are excluded from leaderboards/draws and skip logs, analytics, stock, and promo usage counters.
 */
export async function setCardStealth(id: string, stealth: boolean): Promise<void> {
  await updateDoc(await cardRefFor(id), { stealth });
}

/**
 * Update a card's section (and ensure it's in the persistent sections list).
 */
export async function updateCardSection(id: string, section: string): Promise<void> {
  const cleanSection = section.trim();
  await updateDoc(await cardRefFor(id), { section: cleanSection });
  if (cleanSection) {
    await addSectionToList(cleanSection);
  }
}

/**
 * Add a section name to the persistent `system/sections` list.
 */
export async function addSectionToList(section: string): Promise<void> {
  const clean = section.trim();
  if (!clean) return;
  await setDoc(doc(db, colName("system"), "sections"), { list: arrayUnion(clean) }, { merge: true });
}

/**
 * Subscribe to the continuously growing list of sections in `system/sections`.
 */
export function subscribeSections(onUpdate: (sections: string[]) => void): () => void {
  return onSnapshot(
    doc(db, colName("system"), "sections"),
    (snap) => {
      if (!snap.exists()) {
        onUpdate([]);
        return;
      }
      const raw = snap.data().list;
      const list = Array.isArray(raw)
        ? Array.from(new Set(raw.map((s) => String(s).trim()).filter(Boolean))).sort((a, b) =>
            a.localeCompare(b)
          )
        : [];
      onUpdate(list);
    },
    (err) => {
      console.warn("Sections subscription error:", err);
      onUpdate([]);
    }
  );
}

/**
 * Add coins to a card (recharge) atomically.
 * pesoAmount is converted at ₱1 = 50 coins.
 */
export async function rechargeCard(
  id: string,
  pesoAmount: number,
  opts?: { silent?: boolean; requestId?: string }
): Promise<{ newBalance: number; duplicate?: boolean }> {
  if (!Number.isFinite(pesoAmount) || pesoAmount <= 0) {
    throw new Error("Peso amount must be greater than 0.");
  }
  const coins = Math.round(pesoAmount * 50);
  const cardRef = await cardRefFor(id);
  const requestId = opts?.requestId;

  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = toCard(snap);
    if (card.frozen) throw new Error("This card is frozen and cannot be recharged.");

    // A replayed request (double tap or retry after a slow ack) must never load
    // the same payment twice.
    if (requestId && (card.requestIds ?? []).includes(requestId)) {
      return {
        newBalance: card.coins,
        isStealth: Boolean(card.stealth || opts?.silent),
        duplicate: true,
      };
    }

    const stealth = Boolean(card.stealth || opts?.silent);
    const nextBalance = card.coins + coins;
    const payload: Record<string, unknown> = { coins: nextBalance };
    if (!stealth) {
      const log = makeLog({
        type: "recharge",
        currency: "coins",
        delta: coins,
        balanceAfter: nextBalance,
        label: `Cashier reload (₱${pesoAmount})`,
        timestamp: new Date().toISOString(),
      });
      payload.recentLogs = appendLog(card.recentLogs, log);
    }
    if (requestId) {
      payload.requestIds = [...(card.requestIds ?? []), requestId].slice(-REQUEST_ID_LIMIT);
    }
    tx.update(cardRef, payload);
    return { newBalance: nextBalance, isStealth: stealth, duplicate: false };
  });

  // Update real-time system analytics (skipped for stealth/silent actions and replays)
  if (!result.isStealth && !result.duplicate) {
    try {
      await setDoc(
        doc(db, colName("system"), "analytics"),
        {
          totalRechargedPesos: increment(pesoAmount),
          totalRechargedCoins: increment(coins),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn("Analytics recharge log error:", err);
    }
  }

  return { newBalance: result.newBalance, duplicate: result.duplicate || undefined };
}

export interface PassportBonusAward {
  label: string;
  tickets: number;
  stamps: number;
  totalStamps: number;
}

/**
 * Deduct coins for a play.
 * Throws if the card has insufficient coins.
 * Automatically awards Math Passport milestone tickets when stamp thresholds are newly reached.
 */
export async function chargePlay(
  id: string,
  cost: number,
  gameName?: string,
  gameId?: string,
  opts?: { requestId?: string }
): Promise<{ newBalance: number; passportBonus?: PassportBonusAward; duplicate?: boolean }> {
  if (!Number.isFinite(cost) || cost <= 0) {
    throw new Error("Play cost must be greater than 0.");
  }
  const requestId = opts?.requestId;
  const cardRef = await cardRefFor(id);

  // One transaction: the balance is read and written from the same snapshot, so
  // a stalled first request and a second tap can never both deduct the full cost.
  const charge = await runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = toCard(snap);
    if (card.frozen) throw new Error("This card is frozen and cannot be charged.");

    // A replayed request (double tap, retry after a slow ack) is a no-op.
    if (requestId && (card.requestIds ?? []).includes(requestId)) {
      return {
        newBalance: card.coins,
        passportBonus: undefined,
        duplicate: true,
        isStealth: Boolean(card.stealth),
        bonusTicketsTotal: 0,
      };
    }

    if (card.coins < cost)
      throw new Error(
        `Not enough coins. Needs ${cost}, has ${card.coins}. Send to Cashier.`
      );

    const isStealth = Boolean(card.stealth);
    const newBalance = card.coins - cost;
    let recentLogs = card.recentLogs ?? [];
    if (!isStealth) {
      const log = makeLog({
        type: "charge",
        currency: "coins",
        delta: -cost,
        balanceAfter: newBalance,
        label: gameName ? `${gameName} Play` : "Game Entry",
        timestamp: new Date().toISOString(),
      });
      recentLogs = appendLog(card.recentLogs, log);
    }

    const updatePayload: Record<string, unknown> = isStealth
      ? { coins: newBalance }
      : { coins: newBalance, recentLogs };
    let passportBonus: PassportBonusAward | undefined;
    let bonusTicketsTotal = 0;

    if (gameId) {
      updatePayload.playedGames = arrayUnion(gameId);

      const updatedPlayed = new Set(card.playedGames ?? []);
      updatedPlayed.add(gameId);
      const stampIds = new Set(PASSPORT_STAMPS.map((s) => s.id));
      let collectedStamps = 0;
      for (const playedId of updatedPlayed) {
        if (stampIds.has(playedId)) collectedStamps++;
      }

      const existingMilestones = new Set(card.passportMilestones ?? []);
      const newlyUnlocked = PASSPORT_MILESTONES.filter(
        (m) => collectedStamps >= m.requiredStamps && !existingMilestones.has(m.key)
      );

      if (newlyUnlocked.length > 0) {
        let runningTickets = card.tickets;
        for (const m of newlyUnlocked) {
          runningTickets += m.bonusTickets;
          bonusTicketsTotal += m.bonusTickets;
          if (!isStealth) {
            recentLogs = appendLog(
              recentLogs,
              makeLog({
                type: "win",
                currency: "tickets",
                delta: m.bonusTickets,
                balanceAfter: runningTickets,
                label: `Passport Bonus: ${m.label}`,
                timestamp: new Date().toISOString(),
              })
            );
          }
        }
        updatePayload.tickets = runningTickets;
        if (!isStealth) {
          updatePayload.recentLogs = recentLogs;
        }
        updatePayload.passportMilestones = arrayUnion(...newlyUnlocked.map((m) => m.key));

        const topMilestone = newlyUnlocked[newlyUnlocked.length - 1];
        passportBonus = {
          label: topMilestone.label,
          tickets: bonusTicketsTotal,
          stamps: collectedStamps,
          totalStamps: PASSPORT_STAMPS.length,
        };
      }
    }

    if (requestId) {
      updatePayload.requestIds = [...(card.requestIds ?? []), requestId].slice(-REQUEST_ID_LIMIT);
    }

    tx.update(cardRef, updatePayload);
    return { newBalance, passportBonus, duplicate: false, isStealth, bonusTicketsTotal };
  });

  // Update real-time system analytics (skipped for stealth cards and replays)
  if (!charge.duplicate && !charge.isStealth) {
    try {
      const gameKey = (gameName || "General").replace(/[.#$/[\\]]/g, "_");
      const analyticsUpdate: Record<string, unknown> = {
        totalPlays: increment(1),
        totalCoinsSpent: increment(cost),
        [`games.${gameKey}.plays`]: increment(1),
        [`games.${gameKey}.coinsSpent`]: increment(cost),
      };
      if (charge.bonusTicketsTotal > 0) {
        analyticsUpdate.totalTicketsAwarded = increment(charge.bonusTicketsTotal);
      }
      await updateDoc(doc(db, colName("system"), "analytics"), analyticsUpdate);
    } catch (err) {
      console.warn("Analytics charge log error:", err);
    }
  }

  return {
    newBalance: charge.newBalance,
    passportBonus: charge.passportBonus,
    duplicate: charge.duplicate || undefined,
  };
}

/**
 * Add tickets (win) or deduct tickets (redemption).
 */
export async function adjustTickets(
  id: string,
  delta: number,
  label?: string,
  opts?: { silent?: boolean; requestId?: string }
): Promise<{ newBalance: number; duplicate?: boolean }> {
  const cardRef = await cardRefFor(id);
  const requestId = opts?.requestId;

  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = toCard(snap);

    // A replayed request (double tap, retry after a slow ack) is a no-op.
    if (requestId && (card.requestIds ?? []).includes(requestId)) {
      return {
        newBalance: card.tickets,
        isStealth: Boolean(card.stealth || opts?.silent),
        duplicate: true,
      };
    }

    const isStealth = Boolean(card.stealth || opts?.silent);
    const newBalance = Math.max(0, card.tickets + delta);
    const payload: Record<string, unknown> = { tickets: newBalance };

    if (!isStealth) {
      const logType = delta > 0 ? "win" : delta === 0 ? "loss" : "redeem";
      const log = makeLog({
        type: logType,
        currency: "tickets",
        delta,
        balanceAfter: newBalance,
        label:
          label ||
          (delta > 0
            ? `Won ${delta} tickets`
            : delta === 0
            ? "No tickets won"
            : `Redeemed ${Math.abs(delta)} tickets`),
        timestamp: new Date().toISOString(),
      });
      payload.recentLogs = appendLog(card.recentLogs, log);
    }
    if (requestId) {
      payload.requestIds = [...(card.requestIds ?? []), requestId].slice(-REQUEST_ID_LIMIT);
    }

    tx.update(cardRef, payload);
    return { newBalance, isStealth, duplicate: false };
  });

  // Update real-time system analytics for ticket changes (skipped for replays)
  if (!result.duplicate && !result.isStealth && delta > 0) {
    try {
      const gameKey = (label || "General").replace(/[.#$/[\]]/g, "_").split(":")[0].trim();
      await updateDoc(
        doc(db, colName("system"), "analytics"),
        {
          totalTicketsAwarded: increment(delta),
          [`games.${gameKey}.ticketsAwarded`]: increment(delta),
        }
      );
    } catch (err) {
      console.warn("Analytics ticket award log error:", err);
    }
  } else if (!result.duplicate && !result.isStealth && delta < 0) {
    try {
      await setDoc(
        doc(db, colName("system"), "analytics"),
        { totalTicketsRedeemed: increment(Math.abs(delta)) },
        { merge: true }
      );
    } catch (err) {
      console.warn("Analytics redemption log error:", err);
    }
  }

  return { newBalance: result.newBalance, duplicate: result.duplicate || undefined };
}

/**
 * Add or deduct coins directly (used for undo/refunds).
 */
export async function adjustCoins(
  id: string,
  delta: number,
  label?: string,
  opts?: { silent?: boolean; requestId?: string }
): Promise<{ newBalance: number; duplicate?: boolean }> {
  const cardRef = await cardRefFor(id);
  const requestId = opts?.requestId;

  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = toCard(snap);

    // A replayed request (double tap, retry after a slow ack) is a no-op, so a
    // refund can never be paid out twice.
    if (requestId && (card.requestIds ?? []).includes(requestId)) {
      return {
        newBalance: card.coins,
        isStealth: Boolean(card.stealth || opts?.silent),
        duplicate: true,
      };
    }

    const isStealth = Boolean(card.stealth || opts?.silent);
    const newBalance = Math.max(0, card.coins + delta);
    const payload: Record<string, unknown> = { coins: newBalance };

    if (!isStealth) {
      const log = makeLog({
        type: delta >= 0 ? "refund" : "charge",
        currency: "coins",
        delta,
        balanceAfter: newBalance,
        label:
          label || (delta >= 0 ? `Refunded ${delta} coins` : `Deducted ${Math.abs(delta)} coins`),
        timestamp: new Date().toISOString(),
      });
      payload.recentLogs = appendLog(card.recentLogs, log);
    }
    if (requestId) {
      payload.requestIds = [...(card.requestIds ?? []), requestId].slice(-REQUEST_ID_LIMIT);
    }

    tx.update(cardRef, payload);
    return { newBalance, isStealth, duplicate: false };
  });

  return { newBalance: result.newBalance, duplicate: result.duplicate || undefined };
}

/**
 * Real-time subscription to registered arcade cards for the Leaderboard.
 * Fetches all cards so blank cards never crowd out registered players,
 * then returns registered players (optionally capped after sorting).
 */
export function subscribeLeaderboard(
  onUpdate: (cards: ArcadeCard[]) => void,
  maxResults = 100
): () => void {
  const q = query(collection(db, colName("cards")));
  return onSnapshot(
    q,
    (snapshot) => {
      const registered: ArcadeCard[] = [];
      snapshot.forEach((snap) => {
        const card = { ...(snap.data() as ArcadeCard), id: snap.id };
        if (card.name && card.name.trim().length > 0 && !card.frozen && !card.stealth) {
          registered.push(card);
        }
      });
      registered.sort((a, b) => (b.tickets || 0) - (a.tickets || 0) || (b.coins || 0) - (a.coins || 0));
      onUpdate(registered.slice(0, maxResults));
    },
    (err) => {
      console.warn("Leaderboard subscription error:", err);
      onUpdate([]);
    }
  );
}

/**
 * Real-time subscription to prize inventory.
 * If the inventory document does not exist yet in Firestore,
 * initializes it with default values from rewards.json.
 */
export function subscribeInventory(
  onUpdate: (inventory: Record<string, number>) => void
): () => void {
  const invRef = doc(db, colName("system"), "inventory");
  return onSnapshot(
    invRef,
    async (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as Record<string, number>);
      } else {
        const defaultInv: Record<string, number> = {};
        for (const prize of rewardsData) {
          defaultInv[prize.id] = (prize as { stock?: number }).stock ?? 0;
        }
        try {
          await setDoc(invRef, defaultInv);
        } catch {
          // Fallback if offline
        }
        onUpdate(defaultInv);
      }
    },
    (err) => {
      console.warn("Inventory subscription error:", err);
      const fallback: Record<string, number> = {};
      for (const prize of rewardsData) {
        fallback[prize.id] = (prize as { stock?: number }).stock ?? 0;
      }
      onUpdate(fallback);
    }
  );
}

/**
 * Atomically redeem a prize: checks card balance + prize stock in a single transaction.
 */
export async function redeemPrizeAtomic(
  cardId: string,
  prizeId: string,
  cost: number,
  label: string,
  defaultStock = 0,
  quantity = 1,
  opts?: { requestId?: string }
): Promise<{ newBalance: number; newStock: number; duplicate?: boolean }> {
  if (!Number.isFinite(cost) || cost <= 0) {
    throw new Error("Ticket cost must be greater than 0.");
  }
  const qty = Math.max(1, Math.floor(quantity));
  if (!Number.isFinite(quantity) || quantity < 1) {
    throw new Error("Quantity must be at least 1.");
  }
  const requestId = opts?.requestId;
  const cardRef = await cardRefFor(cardId);
  const invRef = doc(db, colName("system"), "inventory");

  const result = await runTransaction(db, async (tx) => {
    // Both reads happen before any write, so the replay check can answer with a
    // truthful ticket and stock count without a second round trip.
    const [cardSnap, invSnap] = await Promise.all([tx.get(cardRef), tx.get(invRef)]);
    if (!cardSnap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = toCard(cardSnap);
    const invData = invSnap.exists() ? (invSnap.data() as Record<string, number>) : {};
    const currentStock = invData[prizeId] ?? defaultStock;

    // A replayed request (double tap, retry after a slow ack) is a no-op: the
    // tickets and stock were already moved by the first attempt.
    if (requestId && (card.requestIds ?? []).includes(requestId)) {
      return {
        newBalance: card.tickets,
        newStock: currentStock,
        isStealth: Boolean(card.stealth),
        duplicate: true,
      };
    }

    if (card.frozen) throw new Error("This card is frozen and cannot redeem prizes.");
    if (card.tickets < cost) {
      throw new Error(`Not enough tickets. Needs ${cost}, has ${card.tickets}.`);
    }
    if (currentStock <= 0) {
      throw new Error("OUT OF STOCK!");
    }
    if (currentStock < qty) {
      throw new Error(`Only ${currentStock} left in stock — reduce the quantity.`);
    }

    const stealth = Boolean(card.stealth);
    const nextBalance = card.tickets - cost;
    const nextStock = stealth ? currentStock : currentStock - qty;

    if (stealth) {
      const payload: Record<string, unknown> = { tickets: nextBalance };
      if (requestId) {
        payload.requestIds = [...(card.requestIds ?? []), requestId].slice(-REQUEST_ID_LIMIT);
      }
      tx.update(cardRef, payload);
    } else {
      const log = makeLog({
        type: "redeem",
        currency: "tickets",
        delta: -cost,
        balanceAfter: nextBalance,
        label,
        timestamp: new Date().toISOString(),
      });
      const recentLogs = appendLog(card.recentLogs, log);
      const payload: Record<string, unknown> = { tickets: nextBalance, recentLogs };
      if (requestId) {
        payload.requestIds = [...(card.requestIds ?? []), requestId].slice(-REQUEST_ID_LIMIT);
      }

      tx.update(cardRef, payload);
      tx.set(invRef, { [prizeId]: nextStock }, { merge: true });
    }

    return { newBalance: nextBalance, newStock: nextStock, isStealth: stealth, duplicate: false };
  });

  if (!result.duplicate && !result.isStealth) {
    try {
      await setDoc(
        doc(db, colName("system"), "analytics"),
        { totalTicketsRedeemed: increment(cost) },
        { merge: true }
      );
    } catch (err) {
      console.warn("Analytics redemption log error:", err);
    }
  }

  return {
    newBalance: result.newBalance,
    newStock: result.newStock,
    duplicate: result.duplicate || undefined,
  };
}

/**
 * Decrement prize stock count by delta (default 1). Clamped to 0.
 */
export async function decrementStock(prizeId: string, delta = 1): Promise<number> {
  const invRef = doc(db, colName("system"), "inventory");
  const snap = await getDoc(invRef);
  let currentStock = 0;
  let fullData: Record<string, number> = {};

  if (snap.exists()) {
    fullData = snap.data() as Record<string, number>;
    currentStock = fullData[prizeId] ?? 0;
  } else {
    for (const prize of rewardsData) {
      fullData[prize.id] = (prize as { stock?: number }).stock ?? 0;
    }
    currentStock = fullData[prizeId] ?? 0;
  }

  const newStock = Math.max(0, currentStock - delta);
  fullData[prizeId] = newStock;
  await setDoc(invRef, fullData, { merge: true });
  return newStock;
}

/**
 * Set exact prize stock count. Clamped to minimum 0.
 */
export async function setPrizeStock(prizeId: string, newStock: number): Promise<number> {
  const invRef = doc(db, colName("system"), "inventory");
  const snap = await getDoc(invRef);
  let fullData: Record<string, number> = {};

  if (snap.exists()) {
    fullData = snap.data() as Record<string, number>;
  } else {
    for (const prize of rewardsData) {
      fullData[prize.id] = (prize as { stock?: number }).stock ?? 0;
    }
  }

  const clampedStock = Math.max(0, Math.floor(newStock));
  fullData[prizeId] = clampedStock;
  await setDoc(invRef, fullData, { merge: true });
  return clampedStock;
}

/**
 * Restock a prize by adding amount.
 */
export async function restockPrize(prizeId: string, amount: number): Promise<number> {
  const invRef = doc(db, colName("system"), "inventory");
  const snap = await getDoc(invRef);
  let fullData: Record<string, number> = {};

  if (snap.exists()) {
    fullData = snap.data() as Record<string, number>;
  } else {
    for (const prize of rewardsData) {
      fullData[prize.id] = (prize as { stock?: number }).stock ?? 0;
    }
  }

  const currentStock = fullData[prizeId] ?? 0;
  const newStock = Math.max(0, currentStock + amount);
  fullData[prizeId] = newStock;
  await setDoc(invRef, fullData, { merge: true });
  return newStock;
}

/**
 * Real-time subscription to the system analytics document.
 */
export function subscribeAnalytics(
  onUpdate: (analytics: Partial<ArcadeAnalytics>) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "analytics"),
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as Partial<ArcadeAnalytics>);
      } else {
        onUpdate({});
      }
    },
    (err) => {
      console.warn("Analytics subscription error:", err);
      onUpdate({});
    }
  );
}

/**
 * Real-time counts of total cards in Firestore and registered cards (name !== null).
 */
export function subscribeCardCounts(
  onUpdate: (counts: { total: number; registered: number }) => void
): () => void {
  return onSnapshot(
    collection(db, colName("cards")),
    (snapshot) => {
      let registered = 0;
      snapshot.forEach((doc) => {
        const data = doc.data();
        if (data.name && String(data.name).trim().length > 0) registered++;
      });
      onUpdate({ total: snapshot.size, registered });
    },
    (err) => {
      console.warn("Card counts subscription error:", err);
      onUpdate({ total: 0, registered: 0 });
    }
  );
}

/** Freeze a card (prevent use at booth/prizes/player). */
export async function freezeCard(id: string): Promise<void> {
  await updateDoc(await cardRefFor(id), { frozen: true });
}

/** Unfreeze a previously frozen card. */
export async function unfreezeCard(id: string): Promise<void> {
  await updateDoc(await cardRefFor(id), { frozen: false });
}

/**
 * Real-time subscription to ALL cards (registered + blank) for admin view.
 * Returns cards sorted by registeredAt desc (registered first, then blanks).
 */
export function subscribeAllCards(
  onUpdate: (cards: ArcadeCard[]) => void
): () => void {
  return onSnapshot(
    collection(db, colName("cards")),
    (snapshot) => {
      const cards: ArcadeCard[] = [];
      snapshot.forEach((snap) => {
        cards.push(toCard(snap));
      });
      // Registered first, then blank; within each group newest first
      cards.sort((a, b) => {
        if (a.name && !b.name) return -1;
        if (!a.name && b.name) return 1;
        const ta = a.registeredAt?.seconds ?? a.createdAt?.seconds ?? 0;
        const tb = b.registeredAt?.seconds ?? b.createdAt?.seconds ?? 0;
        return tb - ta;
      });
      onUpdate(cards);
    },
    (err) => {
      console.warn("All cards subscription error:", err);
      onUpdate([]);
    }
  );
}


// ─── Dynamic Promo / Voucher Codes ───────────────────────────────

export interface PromoCode {
  code: string;
  label: string;
  currency: "coins" | "tickets";
  rewardType?: RewardType;
  amount: number;
  unit?: VoucherUnit;
  gameId?: string;
  gameName?: string;
  rewards?: RewardSpec[];
  maxUses: number | null;
  uses: number;
  active: boolean;
  createdAt: Timestamp | null;
}

export interface CreatePromoInput {
  code: string;
  label?: string;
  currency?: "coins" | "tickets";
  rewardType?: RewardType;
  amount: number;
  unit?: VoucherUnit;
  gameId?: string;
  gameName?: string;
  rewards?: RewardSpec[];
  maxUses?: number | null;
}

/** Real-time subscription to all dynamic promo codes in Firestore. */
export function subscribePromos(onUpdate: (promos: PromoCode[]) => void): () => void {
  return onSnapshot(
    collection(db, colName("promos")),
    (snapshot) => {
      const list: PromoCode[] = [];
      snapshot.forEach((snap) => {
        list.push({ ...(snap.data() as PromoCode), code: snap.id });
      });
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      onUpdate(list);
    },
    (err) => {
      console.warn("Promos subscription error:", err);
      onUpdate([]);
    }
  );
}

/** Create a new dynamic promo/voucher code in Firestore (supports single or combo bundle rewards). */
export async function createPromoCode(input: CreatePromoInput): Promise<void> {
  const normalized = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!normalized || normalized.length < 3) {
    throw new Error("Promo code must be at least 3 alphanumeric characters.");
  }

  const rawRewards: RewardSpec[] =
    input.rewards && input.rewards.length > 0
      ? input.rewards
      : [
          {
            type: input.rewardType ?? input.currency ?? "coins",
            amount: input.amount,
            unit: input.unit,
            gameId: input.gameId,
            gameName: input.gameName,
          },
        ];

  const sanitizedRewards: RewardSpec[] = rawRewards.map((r) => {
    const rType: RewardType = r.type ?? "coins";
    const amt =
      Number.isFinite(r.amount) && r.amount > 0
        ? rType === "ticket_boost"
          ? Number(r.amount)
          : Math.floor(r.amount)
        : 0;
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error("Every reward amount must be greater than 0.");
    }
    const clean: RewardSpec = { type: rType, amount: amt };
    if (r.unit) clean.unit = r.unit;
    if (r.gameId && r.gameId !== "any") {
      clean.gameId = r.gameId;
      if (r.gameName) clean.gameName = r.gameName;
    }
    return clean;
  });

  const primary = sanitizedRewards[0];
  const rewardType = primary.type;
  const amount = primary.amount;

  const maxUses =
    input.maxUses && Number.isFinite(input.maxUses) && input.maxUses > 0
      ? Math.floor(input.maxUses)
      : null;

  const promoRef = doc(db, colName("promos"), normalized);
  const existing = await getDoc(promoRef);
  if (existing.exists()) {
    throw new Error(`Promo code "${normalized}" already exists.`);
  }

  const currency: "coins" | "tickets" =
    rewardType === "tickets" || rewardType === "prize_discount" || rewardType === "ticket_boost" || rewardType === "free_crate"
      ? "tickets"
      : "coins";

  const payload: Record<string, unknown> = {
    code: normalized,
    label:
      (input.label ?? "").trim() ||
      sanitizedRewards.map((r) => formatRewardSummary(r)).join(" + "),
    currency,
    rewardType,
    amount,
    maxUses,
    uses: 0,
    active: true,
    createdAt: serverTimestamp(),
  };
  if (primary.unit) payload.unit = primary.unit;
  if (primary.gameId && primary.gameId !== "any") {
    payload.gameId = primary.gameId;
    if (primary.gameName) payload.gameName = primary.gameName;
  }
  if (sanitizedRewards.length > 1) {
    payload.rewards = sanitizedRewards;
  }

  await setDoc(promoRef, payload);
}

/** Toggle a promo code active/paused. */
export async function togglePromoActive(code: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, colName("promos"), code), { active });
}

/** Delete a promo code permanently. */
export async function deletePromoCode(code: string): Promise<void> {
  await deleteDoc(doc(db, colName("promos"), code));
}

/**
 * Atomically redeem a dynamic promo code onto a player's card.
 * Supports both straight-up coins/tickets AND vouchers (free play, discounts, boosts, free crate).
 * Prevents double-redemption per card and enforces maxUses & active status.
 */
export async function redeemPromoCode(
  cardId: string,
  rawCode: string,
  opts?: { silent?: boolean }
): Promise<{
  code: string;
  label: string;
  rewardType: RewardType;
  currency: "coins" | "tickets";
  amount: number;
  unit?: VoucherUnit;
  gameId?: string;
  gameName?: string;
  voucher?: CardVoucher;
  vouchers: CardVoucher[];
  newBalance: number;
  newCoins: number;
  newTickets: number;
  addedCoins: number;
  addedTickets: number;
  summary: string;
}> {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!normalized) throw new Error("Enter a promo code first.");

  const promoRef = doc(db, colName("promos"), normalized);
  const cardRef = await cardRefFor(cardId);

  const result = await runTransaction(db, async (tx) => {
    const promoSnap = await tx.get(promoRef);
    if (!promoSnap.exists()) {
      throw new Error(`Promo code "${normalized}" not found.`);
    }
    const promo = promoSnap.data() as PromoCode;
    if (!promo.active && !opts?.silent) {
      throw new Error(`Promo code "${normalized}" is currently paused.`);
    }

    const cardSnap = await tx.get(cardRef);
    if (!cardSnap.exists()) {
      throw new Error("Card not found.");
    }
    const card = toCard(cardSnap);
    if (card.name === null && !opts?.silent) {
      throw new Error("Unregistered card — register at Cashier first.");
    }
    if (card.frozen) {
      throw new Error("This card is frozen and cannot redeem promo codes.");
    }

    const isStealth = Boolean(card.stealth || opts?.silent);
    if (!isStealth) {
      if (promo.maxUses !== null && promo.uses >= promo.maxUses) {
        throw new Error(`Promo code "${normalized}" has reached its maximum uses.`);
      }
      if (card.redeemedPromos?.includes(normalized)) {
        throw new Error(`"${normalized}" has already been redeemed on this card.`);
      }
    }

    const items: RewardSpec[] =
      promo.rewards && promo.rewards.length > 0
        ? promo.rewards
        : [
            {
              type: promo.rewardType ?? promo.currency ?? "coins",
              amount: promo.amount,
              unit: promo.unit,
              label: promo.label,
              gameId: promo.gameId,
              gameName: promo.gameName,
            },
          ];

    let nextCoins = card.coins;
    let nextTickets = card.tickets;
    let addedCoins = 0;
    let addedTickets = 0;
    let recentLogs = card.recentLogs ?? [];
    const nextVouchers = [...(card.vouchers ?? [])];
    const addedVouchers: CardVoucher[] = [];
    const nowIso = new Date().toISOString();

    for (const item of items) {
      const rType: RewardType = item.type ?? "coins";
      if (rType === "coins") {
        nextCoins += item.amount;
        addedCoins += item.amount;
        recentLogs = appendLog(
          recentLogs,
          makeLog({
            type: "recharge",
            currency: "coins",
            delta: item.amount,
            balanceAfter: nextCoins,
            label: `Promo ${normalized}: +${item.amount} coins`,
            timestamp: nowIso,
          })
        );
      } else if (rType === "tickets") {
        nextTickets += item.amount;
        addedTickets += item.amount;
        recentLogs = appendLog(
          recentLogs,
          makeLog({
            type: "win",
            currency: "tickets",
            delta: item.amount,
            balanceAfter: nextTickets,
            label: `Promo ${normalized}: +${item.amount} tickets`,
            timestamp: nowIso,
          })
        );
      } else {
        const voucher = buildVoucherFromSpec(item, `Promo ${normalized}`);
        nextVouchers.push(voucher);
        addedVouchers.push(voucher);
        recentLogs = appendLog(
          recentLogs,
          makeLog({
            type: "voucher",
            currency: "coins",
            delta: 0,
            balanceAfter: nextCoins,
            label: `Promo ${normalized}: ${voucher.label}`,
            timestamp: nowIso,
          })
        );
      }
    }

    if (!isStealth) {
      tx.update(promoRef, { uses: increment(1) });
      tx.update(cardRef, {
        coins: nextCoins,
        tickets: nextTickets,
        vouchers: nextVouchers,
        recentLogs,
        redeemedPromos: arrayUnion(normalized),
      });
    } else {
      tx.update(cardRef, {
        coins: nextCoins,
        tickets: nextTickets,
        vouchers: nextVouchers,
      });
    }

    const primary = items[0];
    const primaryType: RewardType = primary?.type ?? promo.rewardType ?? promo.currency ?? "coins";
    const primaryCurrency: "coins" | "tickets" =
      primaryType === "tickets" || primaryType === "prize_discount" || primaryType === "ticket_boost" || primaryType === "free_crate"
        ? "tickets"
        : "coins";

    return {
      code: normalized,
      label: promo.label,
      rewardType: primaryType,
      currency: primaryCurrency,
      amount: primary?.amount ?? promo.amount,
      unit: primary?.unit ?? promo.unit,
      gameId: primary?.gameId ?? promo.gameId,
      gameName: primary?.gameName ?? promo.gameName,
      voucher: addedVouchers[0],
      vouchers: addedVouchers,
      newBalance: primaryCurrency === "tickets" ? nextTickets : nextCoins,
      newCoins: nextCoins,
      newTickets: nextTickets,
      addedCoins,
      addedTickets,
      summary: items.map((i) => formatRewardSummary(i)).join(" + "),
      isStealth,
    };
  });

  if (!result.isStealth && (result.addedCoins > 0 || result.addedTickets > 0)) {
    try {
      const analyticsPatch: Record<string, unknown> = {};
      if (result.addedCoins > 0) analyticsPatch.totalRechargedCoins = increment(result.addedCoins);
      if (result.addedTickets > 0) analyticsPatch.totalTicketsAwarded = increment(result.addedTickets);
      await setDoc(doc(db, colName("system"), "analytics"), analyticsPatch, { merge: true });
    } catch (err) {
      console.warn("Analytics promo log error:", err);
    }
  }

  return result;
}

// ─── Dynamic Bulk Drops ──────────────────────────────────────────

export type BulkDropTarget = "all" | "low_coins" | "zero_tickets" | "top_n";

export interface BulkDropRecord {
  id: string;
  label: string;
  target: BulkDropTarget;
  currency: "coins" | "tickets";
  rewardType?: RewardType;
  amount: number;
  unit?: VoucherUnit;
  gameId?: string;
  gameName?: string;
  recipientCount: number;
  createdAt: Timestamp | null;
}

/** Real-time subscription to recent Bulk Drops history. */
export function subscribeBulkDrops(onUpdate: (drops: BulkDropRecord[]) => void): () => void {
  return onSnapshot(
    collection(db, colName("drops")),
    (snapshot) => {
      const list: BulkDropRecord[] = [];
      snapshot.forEach((snap) => {
        list.push({ ...(snap.data() as Omit<BulkDropRecord, "id">), id: snap.id });
      });
      list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
      onUpdate(list.slice(0, 20));
    },
    (err) => {
      console.warn("Drops subscription error:", err);
      onUpdate([]);
    }
  );
}

/** Filter cards matching a Bulk Drop target audience. */
export function selectBulkDropRecipients(
  cards: ArcadeCard[],
  target: BulkDropTarget,
  topN = 5
): ArcadeCard[] {
  const active = cards.filter((c) => c.name && c.name.trim().length > 0 && !c.frozen && !c.stealth);
  if (target === "all") return active;
  if (target === "low_coins") return active.filter((c) => (c.coins || 0) < 50);
  if (target === "zero_tickets") return active.filter((c) => (c.tickets || 0) === 0);
  return [...active]
    .sort((a, b) => (b.tickets || 0) - (a.tickets || 0) || (b.coins || 0) - (a.coins || 0))
    .slice(0, Math.max(1, topN));
}

/** Execute a Bulk Drop of coins, tickets, or vouchers across all selected cards. */
export async function executeBulkDrop(
  recipients: ArcadeCard[],
  options: {
    label: string;
    target: BulkDropTarget;
    currency?: "coins" | "tickets";
    rewardType?: RewardType;
    amount: number;
    unit?: VoucherUnit;
    gameId?: string;
    gameName?: string;
  }
): Promise<{ recipientCount: number }> {
  const rewardType: RewardType = options.rewardType ?? options.currency ?? "coins";
  const amount = rewardType === "ticket_boost" ? Number(options.amount) : Math.floor(options.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Drop amount must be greater than 0.");
  }
  if (recipients.length === 0) {
    throw new Error("No eligible players match this drop target.");
  }

  const dropLabel = options.label.trim() || "Arcade Bonus Drop";
  const nowIso = new Date().toISOString();
  const isCurrency = rewardType === "coins" || rewardType === "tickets";
  const fallbackCurrency: "coins" | "tickets" =
    rewardType === "tickets" || rewardType === "prize_discount" || rewardType === "ticket_boost" || rewardType === "free_crate"
      ? "tickets"
      : "coins";

  // Chunk into batches of 400 to stay safely below Firestore's 500-op batch limit
  for (let i = 0; i < recipients.length; i += 400) {
    const chunk = recipients.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const card of chunk) {
      if (isCurrency) {
        const currentBal = rewardType === "coins" ? card.coins : card.tickets;
        const newBalance = currentBal + amount;
        const log = makeLog({
          type: rewardType === "coins" ? "recharge" : "win",
          currency: rewardType,
          delta: amount,
          balanceAfter: newBalance,
          label: `Drop: ${dropLabel}`,
          timestamp: nowIso,
        });
        batch.update(doc(db, colName("cards"), card.id), {
          [rewardType]: newBalance,
          recentLogs: appendLog(card.recentLogs, log),
        });
      } else {
        const voucher = buildVoucherFromSpec(
          {
            type: rewardType,
            amount,
            unit: options.unit,
            label: options.label.trim() || undefined,
            gameId: options.gameId,
            gameName: options.gameName,
          },
          `Drop: ${dropLabel}`
        );
        const log = makeLog({
          type: "voucher",
          currency: fallbackCurrency,
          delta: 0,
          balanceAfter: card.coins,
          label: `Drop: ${voucher.label}`,
          timestamp: nowIso,
        });
        batch.update(doc(db, colName("cards"), card.id), {
          vouchers: [...(card.vouchers ?? []), voucher],
          recentLogs: appendLog(card.recentLogs, log),
        });
      }
    }
    await batch.commit();
  }

  const dropId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const dropDoc: Record<string, unknown> = {
    label: dropLabel,
    target: options.target,
    currency: fallbackCurrency,
    rewardType,
    amount,
    recipientCount: recipients.length,
    createdAt: serverTimestamp(),
  };
  if (options.unit) dropDoc.unit = options.unit;
  if (options.gameId && options.gameId !== "any") {
    dropDoc.gameId = options.gameId;
    if (options.gameName) dropDoc.gameName = options.gameName;
  }
  await setDoc(doc(db, colName("drops"), dropId), dropDoc);

  if (isCurrency) {
    try {
      const totalAmount = amount * recipients.length;
      await setDoc(
        doc(db, colName("system"), "analytics"),
        rewardType === "coins"
          ? { totalRechargedCoins: increment(totalAmount) }
          : { totalTicketsAwarded: increment(totalAmount) },
        { merge: true }
      );
    } catch (err) {
      console.warn("Analytics drop log error:", err);
    }
  }

  return { recipientCount: recipients.length };
}

/**
 * Atomically grant any RewardSpec (coins, tickets, or voucher) to a single card.
 * Used by Lucky Draw, Trivia Winner, and Host Admin quick-grants.
 */
export async function grantCardReward(
  cardId: string,
  spec: RewardSpec,
  source: string,
  opts?: { silent?: boolean }
): Promise<{ voucher?: CardVoucher; newCoins?: number; newTickets?: number }> {
  const cardRef = await cardRefFor(cardId);
  const res = await runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found.");
    const card = toCard(snap);
    const isStealth = Boolean(card.stealth || opts?.silent);

    if (spec.type === "coins") {
      const next = card.coins + Math.round(spec.amount);
      if (isStealth) {
        tx.update(cardRef, { coins: next });
      } else {
        const logs = appendLog(card.recentLogs, {
          type: "refund",
          currency: "coins",
          delta: Math.round(spec.amount),
          balanceAfter: next,
          label: `${source}: +${Math.round(spec.amount)} coins`,
          timestamp: new Date().toISOString(),
        });
        tx.update(cardRef, { coins: next, recentLogs: logs });
      }
      return { newCoins: next };
    }

    if (spec.type === "tickets") {
      const next = card.tickets + Math.round(spec.amount);
      if (isStealth) {
        tx.update(cardRef, { tickets: next });
      } else {
        const logs = appendLog(card.recentLogs, {
          type: "win",
          currency: "tickets",
          delta: Math.round(spec.amount),
          balanceAfter: next,
          label: `${source}: +${Math.round(spec.amount)} tickets`,
          timestamp: new Date().toISOString(),
        });
        tx.update(cardRef, { tickets: next, recentLogs: logs });
      }
      return { newTickets: next };
    }

    const voucher = buildVoucherFromSpec(spec, source);
    if (isStealth) {
      tx.update(cardRef, {
        vouchers: [...(card.vouchers ?? []), voucher],
      });
    } else {
      const logs = appendLog(card.recentLogs, {
        type: "voucher",
        currency: "coins",
        delta: 0,
        balanceAfter: card.coins,
        label: `${source}: ${voucher.label}`,
        timestamp: new Date().toISOString(),
      });
      tx.update(cardRef, {
        vouchers: [...(card.vouchers ?? []), voucher],
        recentLogs: logs,
      });
    }
    return { voucher };
  });

  if (spec.type === "coins" || spec.type === "tickets") {
    try {
      await setDoc(
        doc(db, colName("system"), "analytics"),
        spec.type === "coins"
          ? { totalRechargedCoins: increment(Math.round(spec.amount)) }
          : { totalTicketsAwarded: increment(Math.round(spec.amount)) },
        { merge: true }
      );
    } catch {
      // non-fatal
    }
  }

  return res;
}

/**
 * Atomically consume (remove) a voucher from a card after it is applied at Booth or Prizes.
 */
export async function consumeCardVoucher(
  cardId: string,
  voucherId: string,
  usedLabel?: string
): Promise<CardVoucher[]> {
  const cardRef = await cardRefFor(cardId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found.");
    const card = toCard(snap);
    const existing = card.vouchers ?? [];
    const target = existing.find((v) => v.id === voucherId);
    if (!target) throw new Error("Voucher not found or already used.");

    const remaining = existing.filter((v) => v.id !== voucherId);
    const logs = appendLog(card.recentLogs, {
      type: "voucher",
      currency: "coins",
      delta: 0,
      balanceAfter: card.coins,
      label: usedLabel || `Used Voucher: ${target.label}`,
      timestamp: new Date().toISOString(),
    });
    tx.update(cardRef, { vouchers: remaining, recentLogs: logs });
    return remaining;
  });
}

// ─── Live Event Banner & Lucky Draw ──────────────────────────────

export type BannerAccent = "primary" | "coin" | "secondary" | "ok";

export interface EventBanner {
  active: boolean;
  title: string;
  subtitle: string;
  accent: BannerAccent;
  ticketMultiplier?: number; // 1, 1.5, or 2 (Happy Hour boost)
  playDiscountPercent?: number; // 0, 25, 50, or 100 (Free Play Event!)
  prizeDiscountPercent?: number; // 0, 25, or 50 (Prize Sale!)
  communityGoalTarget?: number; // e.g., 500 total plays
  communityGoalReward?: string; // e.g., "Unlocks 2× Tickets!"
  tickerText?: string; // Custom scrolling shoutout on Jumbotron
  triviaQuestion?: string; // Live Trivia / Challenge of the Hour on Jumbotron
  triviaHint?: string; // Reward / promo hint for Trivia
  triviaWinnerName?: string; // Highlighted Trivia Winner on Jumbotron
  triviaWinnerReward?: string; // e.g. "+50 coins" or "+100 tickets"
  triviaWonAtIso?: string;
  flashLabel?: string; // Timed Flash Event title
  flashEndsAtIso?: string; // ISO timestamp when Flash Event ends
  awardsMode?: boolean; // Closing Ceremony Awards Mode on Jumbotron
  tvSound?: boolean; // Jumbotron arcade sound effects (controlled from Admin)
  autoCycle?: boolean; // Jumbotron auto-cycle between views (controlled from Admin)
}

export type BoothStatus = "open" | "busy" | "break";

export function subscribeBoothStatuses(
  onUpdate: (statuses: Record<string, BoothStatus>) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "boothStatus"),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as Record<string, BoothStatus>) : {});
    },
    (err) => {
      console.warn("Booth status subscription error:", err);
      onUpdate({});
    }
  );
}

export async function setBoothStatus(gameId: string, status: BoothStatus): Promise<void> {
  await setDoc(doc(db, colName("system"), "boothStatus"), { [gameId]: status }, { merge: true });
}

export function subscribeEventBanner(onUpdate: (banner: EventBanner | null) => void): () => void {
  return onSnapshot(
    doc(db, colName("system"), "eventBanner"),
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as EventBanner);
      } else {
        onUpdate(null);
      }
    },
    (err) => {
      console.warn("Event banner subscription error:", err);
      onUpdate(null);
    }
  );
}

export async function setEventBanner(banner: EventBanner): Promise<void> {
  await setDoc(
    doc(db, colName("system"), "eventBanner"),
    {
      ...banner,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export interface LuckyDrawState {
  active: boolean;
  winnerId: string;
  winnerName: string;
  prizeNote: string;
  filterLabel?: string;
  drawnAtIso: string;
}

export function subscribeLuckyDraw(onUpdate: (draw: LuckyDrawState | null) => void): () => void {
  return onSnapshot(
    doc(db, colName("system"), "luckyDraw"),
    (snap) => {
      if (snap.exists()) {
        onUpdate(snap.data() as LuckyDrawState);
      } else {
        onUpdate(null);
      }
    },
    (err) => {
      console.warn("Lucky draw subscription error:", err);
      onUpdate(null);
    }
  );
}

export async function triggerLuckyDraw(
  winner: ArcadeCard,
  prizeNote = "",
  filterLabel = ""
): Promise<LuckyDrawState> {
  const payload: LuckyDrawState = {
    active: true,
    winnerId: winner.id,
    winnerName: winner.name || `#${winner.id.slice(0, 6).toUpperCase()}`,
    prizeNote: prizeNote.trim() || "Lucky Draw Winner!",
    ...(filterLabel.trim() ? { filterLabel: filterLabel.trim() } : {}),
    drawnAtIso: new Date().toISOString(),
  };
  await setDoc(doc(db, colName("system"), "luckyDraw"), payload);
  return payload;
}

export async function clearLuckyDraw(): Promise<void> {
  await setDoc(doc(db, colName("system"), "luckyDraw"), {
    active: false,
    winnerId: "",
    winnerName: "",
    prizeNote: "",
    drawnAtIso: new Date().toISOString(),
  });
}

export interface PlayerBadge {
  id: string;
  icon: string;
  name: string;
  description: string;
  color: string;
  unlocked: boolean;
}

/**
 * Compute achievement badges for a player card from its logs, played booths, and balances.
 */
export function computePlayerBadges(card: ArcadeCard): PlayerBadge[] {
  const logs = card.recentLogs ?? [];
  let plays = 0;
  let wins = 0;
  let redeems = 0;
  let bestStreak = 0;
  let curStreak = 0;

  for (const log of logs) {
    if (log.type === "charge") plays++;
    else if (log.type === "win") {
      wins++;
      curStreak++;
      if (curStreak > bestStreak) bestStreak = curStreak;
    } else if (log.type === "loss") {
      curStreak = 0;
    } else if (log.type === "redeem") {
      redeems++;
    }
  }

  const boothsCount = (card.playedGames ?? []).length;
  const passportComplete = (card.passportMilestones ?? []).includes("complete");

  return [
    { id: "first-play", icon: "🕹️", name: "First Play", description: "Played your first arcade booth", color: "var(--primary)", unlocked: plays >= 1 || boothsCount >= 1 },
    { id: "first-win", icon: "🏆", name: "First Win", description: "Won tickets at any booth", color: "var(--ok)", unlocked: wins >= 1 },
    { id: "hot-streak", icon: "🔥", name: "Hot Streak", description: "3+ wins in a row", color: "var(--coin)", unlocked: bestStreak >= 3 },
    { id: "high-roller", icon: "💎", name: "High Roller", description: "Hold 300+ tickets", color: "var(--secondary)", unlocked: (card.tickets || 0) >= 300 },
    { id: "booth-hopper", icon: "🧭", name: "Booth Hopper", description: "Try 5+ different booths", color: "var(--primary)", unlocked: boothsCount >= 5 },
    { id: "math-master", icon: "🎓", name: "Math Master", description: "Complete the Math Passport", color: "var(--ok)", unlocked: passportComplete },
    { id: "prize-hunter", icon: "🎁", name: "Prize Hunter", description: "Redeem a prize at the counter", color: "var(--secondary)", unlocked: redeems >= 1 },
  ];
}


// ─── v2.0: Booth Queue Status ────────────────────────────────────

export type BoothQueue = "empty" | "short" | "long";

export function subscribeBoothQueues(
  onUpdate: (queues: Record<string, BoothQueue>) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "boothQueue"),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as Record<string, BoothQueue>) : {});
    },
    (err) => {
      console.warn("Booth queue subscription error:", err);
      onUpdate({});
    }
  );
}

export async function setBoothQueue(gameId: string, queue: BoothQueue): Promise<void> {
  await setDoc(doc(db, colName("system"), "boothQueue"), { [gameId]: queue }, { merge: true });
}

// ─── v2.0: Live Ticket Auction ───────────────────────────────────

export interface LiveAuctionState {
  active: boolean;
  itemName: string;
  itemIcon: string;
  prizeId?: string;
  startingBid: number;
  currentBid: number;
  highestBidderId: string;
  highestBidderName: string;
  highestBidderSection?: string;
  endsAtIso: string;
  settled?: boolean;
  bidCount: number;
}

export function subscribeLiveAuction(
  onUpdate: (auction: LiveAuctionState | null) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "auction"),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as LiveAuctionState) : null);
    },
    (err) => {
      console.warn("Auction subscription error:", err);
      onUpdate(null);
    }
  );
}

export async function startLiveAuction(opts: {
  itemName: string;
  itemIcon?: string;
  prizeId?: string;
  startingBid: number;
  durationSeconds: number;
}): Promise<void> {
  const start = Math.max(10, Math.round(opts.startingBid));
  const endsAtIso = new Date(Date.now() + Math.max(15, opts.durationSeconds) * 1000).toISOString();
  const payload: LiveAuctionState = {
    active: true,
    itemName: opts.itemName.trim() || "Mystery Grand Item",
    itemIcon: opts.itemIcon || "🔨",
    ...(opts.prizeId ? { prizeId: opts.prizeId } : {}),
    startingBid: start,
    currentBid: start,
    highestBidderId: "",
    highestBidderName: "",
    endsAtIso,
    settled: false,
    bidCount: 0,
  };
  await setDoc(doc(db, colName("system"), "auction"), payload);
}

export async function placeAuctionBid(
  cardId: string,
  bidAmount: number
): Promise<{ bidderName: string; bidAmount: number }> {
  const cleanBid = Math.round(bidAmount);
  if (!Number.isFinite(cleanBid) || cleanBid <= 0) {
    throw new Error("Bid must be greater than 0.");
  }

  const cardRef = await cardRefFor(cardId);
  const auctionRef = doc(db, colName("system"), "auction");

  return runTransaction(db, async (tx) => {
    const [cardSnap, auctionSnap] = await Promise.all([tx.get(cardRef), tx.get(auctionRef)]);
    if (!cardSnap.exists()) throw new Error("Player card not found.");
    if (!auctionSnap.exists()) throw new Error("No active auction.");

    const card = toCard(cardSnap);
    const auction = auctionSnap.data() as LiveAuctionState;

    if (!auction.active || auction.settled) throw new Error("Auction is no longer active.");
    if (new Date(auction.endsAtIso).getTime() <= Date.now()) {
      throw new Error("Auction timer has already ended!");
    }
    if (card.frozen) throw new Error("This card is frozen.");
    if (!card.name) throw new Error("Card is unregistered.");

    const minAllowed = auction.highestBidderId ? auction.currentBid + 10 : auction.startingBid;
    if (cleanBid < minAllowed) {
      throw new Error(`Bid must be at least ${minAllowed} tickets.`);
    }
    if ((card.tickets || 0) < cleanBid) {
      throw new Error(`Insufficient tickets (${card.tickets} tix available).`);
    }

    const bidderName = card.name;
    tx.update(auctionRef, {
      currentBid: cleanBid,
      highestBidderId: card.id,
      highestBidderName: bidderName,
      highestBidderSection: card.section || "",
      bidCount: (auction.bidCount || 0) + 1,
    });

    return { bidderName, bidAmount: cleanBid };
  });
}

export async function settleLiveAuction(): Promise<{ winnerName: string; amount: number }> {
  const auctionRef = doc(db, colName("system"), "auction");
  const invRef = doc(db, colName("system"), "inventory");

  return runTransaction(db, async (tx) => {
    const auctionSnap = await tx.get(auctionRef);
    if (!auctionSnap.exists()) throw new Error("No auction found.");
    const auction = auctionSnap.data() as LiveAuctionState;
    if (auction.settled) throw new Error("Auction already settled.");
    if (!auction.highestBidderId) {
      tx.update(auctionRef, { active: false, settled: true });
      return { winnerName: "No bids", amount: 0 };
    }

    const cardRef = doc(db, colName("cards"), auction.highestBidderId);
    const cardSnap = await tx.get(cardRef);
    if (!cardSnap.exists()) throw new Error("Winning player card not found.");
    const card = toCard(cardSnap);

    if ((card.tickets || 0) < auction.currentBid) {
      throw new Error(
        `${card.name || "Winner"} only has ${card.tickets} tix left (needs ${auction.currentBid}).`
      );
    }

    const invSnap = auction.prizeId ? await tx.get(invRef) : null;

    const newBalance = card.tickets - auction.currentBid;
    const log = makeLog({
      type: "redeem",
      currency: "tickets",
      delta: -auction.currentBid,
      balanceAfter: newBalance,
      label: `Auction Won: ${auction.itemName}`,
      timestamp: new Date().toISOString(),
    });
    tx.update(cardRef, {
      tickets: newBalance,
      recentLogs: appendLog(card.recentLogs, log),
    });

    if (auction.prizeId && invSnap?.exists()) {
      const invData = invSnap.data() as Record<string, number>;
      const curStock = invData[auction.prizeId] ?? 0;
      if (curStock > 0) {
        tx.update(invRef, { [auction.prizeId]: curStock - 1 });
      }
    }

    tx.update(auctionRef, { active: false, settled: true });

    try {
      await setDoc(
        doc(db, colName("system"), "analytics"),
        { totalTicketsRedeemed: increment(auction.currentBid) },
        { merge: true }
      );
    } catch {
      // non-fatal
    }

    return { winnerName: auction.highestBidderName, amount: auction.currentBid };
  });
}

export async function cancelLiveAuction(): Promise<void> {
  await setDoc(
    doc(db, colName("system"), "auction"),
    { active: false, settled: true },
    { merge: true }
  );
}

// ─── v2.0: Mystery Crate / Gacha ─────────────────────────────────

export interface MysteryCrateConfig {
  costTickets: number;
  mode: "all" | "selected";
  selectedPrizeIds: string[];
}

export interface MysteryPoolItem {
  type: "prize" | "tickets" | "coins";
  prizeId?: string;
  label: string;
  icon: string;
  amount?: number;
}

export function subscribeMysteryConfig(
  onUpdate: (cfg: MysteryCrateConfig) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "mysteryCrate"),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() as Partial<MysteryCrateConfig>;
        onUpdate({
          costTickets: d.costTickets ?? 100,
          mode: d.mode === "selected" ? "selected" : "all",
          selectedPrizeIds: Array.isArray(d.selectedPrizeIds) ? d.selectedPrizeIds : [],
        });
      } else {
        onUpdate({ costTickets: 100, mode: "all", selectedPrizeIds: [] });
      }
    },
    (err) => {
      console.warn("Mystery crate config error:", err);
      onUpdate({ costTickets: 100, mode: "all", selectedPrizeIds: [] });
    }
  );
}

export async function saveMysteryConfig(cfg: MysteryCrateConfig): Promise<void> {
  await setDoc(doc(db, colName("system"), "mysteryCrate"), {
    costTickets: Math.max(10, Math.round(cfg.costTickets)),
    mode: cfg.mode,
    selectedPrizeIds: cfg.selectedPrizeIds,
  });
}

export async function openMysteryCrate(
  cardId: string,
  costTickets: number,
  pool: MysteryPoolItem[],
  freeVoucherId?: string
): Promise<{ reward: MysteryPoolItem; newTickets: number; newCoins: number; remainingVouchers?: CardVoucher[] }> {
  if (pool.length === 0) {
    throw new Error("Mystery pool is empty. Select at least one prize or reward.");
  }
  const picked = pool[Math.floor(Math.random() * pool.length)];
  const cardRef = await cardRefFor(cardId);
  const invRef = doc(db, colName("system"), "inventory");

  const effectiveCost = freeVoucherId ? 0 : costTickets;

  const result = await runTransaction(db, async (tx) => {
    const [cardSnap, invSnap] = await Promise.all([
      tx.get(cardRef),
      picked.type === "prize" && picked.prizeId ? tx.get(invRef) : Promise.resolve(null),
    ]);
    if (!cardSnap.exists()) throw new Error("Card not found.");
    const card = toCard(cardSnap);
    if (card.frozen) throw new Error("This card is frozen.");

    let remainingVouchers = card.vouchers ?? [];
    if (freeVoucherId) {
      const foundVoucher = remainingVouchers.find((v) => v.id === freeVoucherId && v.type === "free_crate");
      if (!foundVoucher) {
        throw new Error("Free Mystery Crate voucher not found or already used.");
      }
      remainingVouchers = remainingVouchers.filter((v) => v.id !== freeVoucherId);
    } else if ((card.tickets || 0) < effectiveCost) {
      throw new Error(`Not enough tickets (needs ${effectiveCost}, has ${card.tickets}).`);
    }

    const isStealth = Boolean(card.stealth);
    let nextTickets = card.tickets - effectiveCost;
    let nextCoins = card.coins;
    let logs = isStealth
      ? (card.recentLogs ?? [])
      : appendLog(card.recentLogs, {
          type: freeVoucherId ? "voucher" : "redeem",
          currency: "tickets",
          delta: -effectiveCost,
          balanceAfter: nextTickets,
          label: freeVoucherId
            ? `Free Crate Spin (${picked.label})`
            : `Mystery Crate (${picked.label})`,
          timestamp: new Date().toISOString(),
        });

    if (picked.type === "tickets" && (picked.amount ?? 0) > 0) {
      const amt = picked.amount!;
      nextTickets += amt;
      if (!isStealth) {
        logs = appendLog(logs, {
          type: "win",
          currency: "tickets",
          delta: amt,
          balanceAfter: nextTickets,
          label: `Mystery Crate Bonus: ${picked.label}`,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (picked.type === "coins" && (picked.amount ?? 0) > 0) {
      const amt = picked.amount!;
      nextCoins += amt;
      if (!isStealth) {
        logs = appendLog(logs, {
          type: "refund",
          currency: "coins",
          delta: amt,
          balanceAfter: nextCoins,
          label: `Mystery Crate Bonus: ${picked.label}`,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (picked.type === "prize" && picked.prizeId && invSnap?.exists()) {
      const invData = invSnap.data() as Record<string, number>;
      const curStock = invData[picked.prizeId] ?? 0;
      if (curStock <= 0) {
        throw new Error(`${picked.label} just went out of stock — try spinning again!`);
      }
      if (!isStealth) {
        tx.update(invRef, { [picked.prizeId]: curStock - 1 });
      }
    }

    const updateFields: Record<string, unknown> = isStealth
      ? { tickets: nextTickets, coins: nextCoins }
      : { tickets: nextTickets, coins: nextCoins, recentLogs: logs };
    if (freeVoucherId) {
      updateFields.vouchers = remainingVouchers;
    }

    tx.update(cardRef, updateFields);

    return {
      reward: picked,
      newTickets: nextTickets,
      newCoins: nextCoins,
      isStealth,
      ...(freeVoucherId ? { remainingVouchers } : {}),
    };
  });

  if (!result.isStealth && effectiveCost > 0) {
    try {
      await setDoc(
        doc(db, colName("system"), "analytics"),
        { totalTicketsRedeemed: increment(effectiveCost) },
        { merge: true }
      );
    } catch {
      // non-fatal
    }
  }

  return result;
}

// ─── v2.0: Player Quests (Rewarding Coins + Tickets) ─────────────

export interface PlayerQuest {
  id: string;
  icon: string;
  title: string;
  description: string;
  progress: number;
  target: number;
  rewardCoins: number;
  rewardTickets: number;
  completed: boolean;
  claimed: boolean;
}

export function computePlayerQuests(card: ArcadeCard): PlayerQuest[] {
  const logs = card.recentLogs ?? [];
  let plays = 0;
  let wins = 0;
  let coinsSpent = 0;
  let maxWin = 0;
  let redeems = 0;
  let bestStreak = 0;
  let curStreak = 0;

  for (const log of logs) {
    if (log.type === "charge") {
      plays++;
      coinsSpent += Math.abs(log.delta);
    } else if (log.type === "win") {
      wins++;
      if (log.delta > maxWin) maxWin = log.delta;
      curStreak++;
      if (curStreak > bestStreak) bestStreak = curStreak;
    } else if (log.type === "loss") {
      curStreak = 0;
    } else if (log.type === "redeem") {
      redeems++;
    }
  }

  const boothsCount = (card.playedGames ?? []).length;
  const passportComplete = (card.passportMilestones ?? []).includes("complete") ? 1 : 0;
  const claimedSet = new Set(card.claimedQuests ?? []);

  const defs = [
    {
      id: "q-first-play",
      icon: "🕹️",
      title: "Warm Up",
      description: "Play your first arcade booth",
      progress: Math.max(plays, boothsCount),
      target: 1,
      rewardCoins: 20,
      rewardTickets: 25,
    },
    {
      id: "q-first-win",
      icon: "🎯",
      title: "First Blood",
      description: "Win tickets at any booth",
      progress: wins,
      target: 1,
      rewardCoins: 25,
      rewardTickets: 30,
    },
    {
      id: "q-3-booths",
      icon: "🧭",
      title: "Booth Explorer",
      description: "Try 3 different math booths",
      progress: boothsCount,
      target: 3,
      rewardCoins: 40,
      rewardTickets: 60,
    },
    {
      id: "q-3-wins",
      icon: "🏅",
      title: "Hat Trick",
      description: "Win 3 games across any booths",
      progress: wins,
      target: 3,
      rewardCoins: 35,
      rewardTickets: 50,
    },
    {
      id: "q-5-booths",
      icon: "🗺️",
      title: "Concept Collector",
      description: "Play 5 different math booths",
      progress: boothsCount,
      target: 5,
      rewardCoins: 60,
      rewardTickets: 100,
    },
    {
      id: "q-spend-200",
      icon: "🪙",
      title: "High Roller",
      description: "Spend 200+ coins at booths",
      progress: coinsSpent,
      target: 200,
      rewardCoins: 50,
      rewardTickets: 75,
    },
    {
      id: "q-streak-3",
      icon: "🔥",
      title: "On Fire",
      description: "Get a 3-win streak",
      progress: bestStreak,
      target: 3,
      rewardCoins: 40,
      rewardTickets: 80,
    },
    {
      id: "q-big-win",
      icon: "💥",
      title: "Jackpot Shot",
      description: "Win 150+ tickets in a single play",
      progress: maxWin,
      target: 150,
      rewardCoins: 50,
      rewardTickets: 100,
    },
    {
      id: "q-passport",
      icon: "🎓",
      title: "Math Master",
      description: "Complete all Math Passport booths",
      progress: passportComplete,
      target: 1,
      rewardCoins: 100,
      rewardTickets: 150,
    },
    {
      id: "q-prize",
      icon: "🎁",
      title: "Prize Shopper",
      description: "Redeem any prize at the counter",
      progress: redeems,
      target: 1,
      rewardCoins: 30,
      rewardTickets: 40,
    },
  ];

  return defs.map((q) => ({
    ...q,
    progress: Math.min(q.progress, q.target),
    completed: q.progress >= q.target,
    claimed: claimedSet.has(q.id),
  }));
}

export async function claimPlayerQuest(
  cardId: string,
  questId: string
): Promise<{ rewardCoins: number; rewardTickets: number; title: string }> {
  const cardRef = await cardRefFor(cardId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found.");
    const card = toCard(snap);
    if (card.frozen) throw new Error("This card is frozen.");

    const quests = computePlayerQuests(card);
    const quest = quests.find((q) => q.id === questId);
    if (!quest) throw new Error("Quest not found.");
    if (!quest.completed) throw new Error("Quest is not completed yet.");
    if (quest.claimed) throw new Error("Quest reward already claimed!");

    const nextCoins = card.coins + quest.rewardCoins;
    const nextTickets = card.tickets + quest.rewardTickets;

    let logs = card.recentLogs ?? [];
    if (quest.rewardCoins > 0) {
      logs = appendLog(logs, {
        type: "refund",
        currency: "coins",
        delta: quest.rewardCoins,
        balanceAfter: nextCoins,
        label: `Quest: ${quest.title}`,
        timestamp: new Date().toISOString(),
      });
    }
    if (quest.rewardTickets > 0) {
      logs = appendLog(logs, {
        type: "win",
        currency: "tickets",
        delta: quest.rewardTickets,
        balanceAfter: nextTickets,
        label: `Quest: ${quest.title}`,
        timestamp: new Date().toISOString(),
      });
    }

    tx.update(cardRef, {
      coins: nextCoins,
      tickets: nextTickets,
      claimedQuests: arrayUnion(questId),
      recentLogs: logs,
    });

    return {
      rewardCoins: quest.rewardCoins,
      rewardTickets: quest.rewardTickets,
      title: quest.title,
    };
  });
}

// ─── v2.0: Timed Flash Bounties ──────────────────────────────────

export interface FlashBounty {
  active: boolean;
  gameId: string; // "any" or specific game.id
  gameName: string;
  bonusTickets: number;
  bonusCoins: number;
  bonusVoucher?: RewardSpec;
  remainingClaims: number;
  totalClaims: number;
  endsAtIso: string;
}

export function subscribeFlashBounty(
  onUpdate: (bounty: FlashBounty | null) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "flashBounty"),
    (snap) => {
      onUpdate(snap.exists() ? (snap.data() as FlashBounty) : null);
    },
    (err) => {
      console.warn("Flash bounty subscription error:", err);
      onUpdate(null);
    }
  );
}

export async function startFlashBounty(opts: {
  gameId: string;
  gameName: string;
  bonusTickets: number;
  bonusCoins: number;
  bonusVoucher?: RewardSpec;
  totalClaims: number;
  durationMinutes: number;
}): Promise<void> {
  const claims = Math.max(1, Math.round(opts.totalClaims));
  const endsAtIso = new Date(
    Date.now() + Math.max(1, opts.durationMinutes) * 60 * 1000
  ).toISOString();
  const payload: Record<string, unknown> = {
    active: true,
    gameId: opts.gameId,
    gameName: opts.gameName,
    bonusTickets: Math.max(0, Math.round(opts.bonusTickets)),
    bonusCoins: Math.max(0, Math.round(opts.bonusCoins)),
    remainingClaims: claims,
    totalClaims: claims,
    endsAtIso,
  };
  if (opts.bonusVoucher && opts.bonusVoucher.type !== "coins" && opts.bonusVoucher.type !== "tickets") {
    payload.bonusVoucher = opts.bonusVoucher;
  }
  await setDoc(doc(db, colName("system"), "flashBounty"), payload);
}

export async function clearFlashBounty(): Promise<void> {
  await setDoc(doc(db, colName("system"), "flashBounty"), {
    active: false,
    gameId: "",
    gameName: "",
    bonusTickets: 0,
    bonusCoins: 0,
    remainingClaims: 0,
    totalClaims: 0,
    endsAtIso: new Date().toISOString(),
  });
}

export async function tryClaimFlashBounty(
  cardId: string,
  gameId: string
): Promise<{
  claimed: boolean;
  bonusTickets: number;
  bonusCoins: number;
  bonusVoucherLabel?: string;
  gameName: string;
} | null> {
  const bountyRef = doc(db, colName("system"), "flashBounty");
  const cardRef = await cardRefFor(cardId);

  return runTransaction(db, async (tx) => {
    const [bSnap, cSnap] = await Promise.all([tx.get(bountyRef), tx.get(cardRef)]);
    if (!bSnap.exists() || !cSnap.exists()) return null;

    const bounty = bSnap.data() as FlashBounty;
    if (!bounty.active || bounty.remainingClaims <= 0) return null;
    if (new Date(bounty.endsAtIso).getTime() <= Date.now()) return null;
    if (bounty.gameId !== "any" && bounty.gameId !== gameId) return null;

    const card = toCard(cSnap);
    if (card.stealth) return null;
    const nextTickets = card.tickets + (bounty.bonusTickets || 0);
    const nextCoins = card.coins + (bounty.bonusCoins || 0);
    let logs = card.recentLogs ?? [];

    if (bounty.bonusTickets > 0) {
      logs = appendLog(logs, {
        type: "win",
        currency: "tickets",
        delta: bounty.bonusTickets,
        balanceAfter: nextTickets,
        label: `Flash Bounty: ${bounty.gameName}`,
        timestamp: new Date().toISOString(),
      });
    }
    if (bounty.bonusCoins > 0) {
      logs = appendLog(logs, {
        type: "refund",
        currency: "coins",
        delta: bounty.bonusCoins,
        balanceAfter: nextCoins,
        label: `Flash Bounty: ${bounty.gameName}`,
        timestamp: new Date().toISOString(),
      });
    }

    const cardUpdate: Record<string, unknown> = {
      tickets: nextTickets,
      coins: nextCoins,
      recentLogs: logs,
    };

    let bonusVoucherLabel: string | undefined;
    if (
      bounty.bonusVoucher &&
      bounty.bonusVoucher.type !== "coins" &&
      bounty.bonusVoucher.type !== "tickets"
    ) {
      const voucher = buildVoucherFromSpec(
        bounty.bonusVoucher,
        `Flash Bounty: ${bounty.gameName}`
      );
      bonusVoucherLabel = voucher.label;
      logs = appendLog(logs, {
        type: "voucher",
        currency: "coins",
        delta: 0,
        balanceAfter: nextCoins,
        label: `Flash Bounty Perk: ${voucher.label}`,
        timestamp: new Date().toISOString(),
      });
      cardUpdate.recentLogs = logs;
      cardUpdate.vouchers = [...(card.vouchers ?? []), voucher];
    }

    const nextClaims = bounty.remainingClaims - 1;
    tx.update(cardRef, cardUpdate);
    tx.update(bountyRef, {
      remainingClaims: nextClaims,
      active: nextClaims > 0,
    });

    return {
      claimed: true,
      bonusTickets: bounty.bonusTickets || 0,
      bonusCoins: bounty.bonusCoins || 0,
      ...(bonusVoucherLabel ? { bonusVoucherLabel } : {}),
      gameName: bounty.gameName,
    };
  });
}

// ─── Test Mode Mock Data Seeder ───────────────────────────────────

export async function seedTestMockData(): Promise<number> {
  if (!isTestMode()) {
    throw new Error("Mock data can only be seeded while Test Mode is active.");
  }
  const samples = [
    { id: "TEST-01", name: "Mock Alice", section: "10-Euler", coins: 400, tickets: 620 },
    { id: "TEST-02", name: "Mock Bob", section: "10-Gauss", coins: 250, tickets: 310 },
    { id: "TEST-03", name: "Mock Charlie", section: "10-Pascal", coins: 520, tickets: 950 },
    { id: "TEST-04", name: "Mock Dana", section: "10-Euler", coins: 180, tickets: 140 },
    { id: "TEST-05", name: "Mock Eli", section: "10-Gauss", coins: 300, tickets: 480 },
  ];
  const nowIso = new Date().toISOString();
  const batch = writeBatch(db);
  for (const s of samples) {
    batch.set(
      doc(db, colName("cards"), s.id),
      {
        id: s.id,
        name: s.name,
        section: s.section,
        coins: s.coins,
        tickets: s.tickets,
        vouchers: [],
        recentLogs: [
          makeLog({
            type: "recharge",
            currency: "coins",
            delta: s.coins,
            balanceAfter: s.coins,
            label: "Mock starter coins",
            timestamp: nowIso,
          }),
        ],
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
  await batch.commit();
  return samples.length;
}

// ─── Dynamic Game & Prize Catalog Overrides ───────────────────────

export interface GameOverride {
  name?: string;
  cost?: number;
  description?: string;
  mathConcept?: string;
  oncePerCard?: boolean;
  rewards?: {
    grand?: number;
    minor?: number;
    loss?: number;
  };
}

export interface RewardOverride {
  name?: string;
  cost?: number;
  icon?: string;
  category?: string;
  description?: string;
}

export interface CatalogOverrides {
  games?: Record<string, GameOverride>;
  rewards?: Record<string, RewardOverride>;
}

export function subscribeCatalogOverrides(
  onUpdate: (overrides: CatalogOverrides) => void
): () => void {
  return onSnapshot(
    doc(db, colName("system"), "catalog"),
    (snap) => {
      if (snap.exists()) {
        onUpdate((snap.data() as CatalogOverrides) ?? {});
      } else {
        onUpdate({});
      }
    },
    (err) => {
      console.warn("Catalog overrides subscription error:", err);
      onUpdate({});
    }
  );
}

export async function saveGameOverride(
  gameId: string,
  override: GameOverride
): Promise<void> {
  await setDoc(
    doc(db, colName("system"), "catalog"),
    { games: { [gameId]: override } },
    { merge: true }
  );
}

export async function saveRewardOverride(
  rewardId: string,
  override: RewardOverride
): Promise<void> {
  await setDoc(
    doc(db, colName("system"), "catalog"),
    { rewards: { [rewardId]: override } },
    { merge: true }
  );
}

export async function resetCatalogOverrides(): Promise<void> {
  await setDoc(doc(db, colName("system"), "catalog"), { games: {}, rewards: {} });
}
