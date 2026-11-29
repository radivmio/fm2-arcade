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

export interface CardLog {
  id: string;
  type: "recharge" | "charge" | "win" | "loss" | "redeem" | "refund";
  currency: "coins" | "tickets";
  delta: number;
  balanceAfter: number;
  label: string;
  timestamp: string; // ISO timestamp
}

export interface ArcadeCard {
  id: string;           // UUID — also the Firestore document ID
  name: string | null;  // null = unregistered (blank card)
  coins: number;
  tickets: number;
  frozen?: boolean;
  playedGames?: string[]; // IDs of single-play games this card has already played
  passportMilestones?: string[]; // Unlocked Math Passport milestone keys
  redeemedPromos?: string[]; // Uppercase promo codes already claimed by this card
  createdAt: Timestamp | null;
  registeredAt: Timestamp | null;
  recentLogs?: CardLog[];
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

/** Fetch a card by ID from Firestore. */
export async function getCard(id: string): Promise<ArcadeCard | null> {
  const snap = await getDoc(doc(db, "cards", id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as ArcadeCard;
}

/**
 * Create a blank (unregistered) card document in Firestore.
 */
export async function createBlankCard(id: string): Promise<void> {
  await setDoc(doc(db, "cards", id), {
    name: null,
    coins: 0,
    tickets: 0,
    createdAt: serverTimestamp(),
    registeredAt: null,
    recentLogs: [],
  });
}

/**
 * Register an unregistered card — attach a player name.
 * Throws if the card doesn't exist or is already registered.
 */
export async function registerCard(id: string, name: string): Promise<void> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Player name is required.");
  const card = await getCard(id);
  if (!card) throw new Error("Card not found. Check the QR and scan again.");
  if (card.name !== null) throw new Error(`Card already registered to ${card.name}.`);
  await updateDoc(doc(db, "cards", id), {
    name: trimmed,
    registeredAt: serverTimestamp(),
  });
}

/**
 * Add coins to a card (recharge) atomically.
 * pesoAmount is converted at ₱1 = 50 coins.
 */
export async function rechargeCard(
  id: string,
  pesoAmount: number
): Promise<{ newBalance: number }> {
  if (!Number.isFinite(pesoAmount) || pesoAmount <= 0) {
    throw new Error("Peso amount must be greater than 0.");
  }
  const coins = Math.round(pesoAmount * 50);
  const cardRef = doc(db, "cards", id);
  const { newBalance } = await runTransaction(db, async (tx) => {
    const snap = await tx.get(cardRef);
    if (!snap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = { id: snap.id, ...snap.data() } as ArcadeCard;
    if (card.frozen) throw new Error("This card is frozen and cannot be recharged.");
    const nextBalance = card.coins + coins;
    const log = makeLog({
      type: "recharge",
      currency: "coins",
      delta: coins,
      balanceAfter: nextBalance,
      label: `Cashier reload (₱${pesoAmount})`,
      timestamp: new Date().toISOString(),
    });
    const recentLogs = appendLog(card.recentLogs, log);
    tx.update(cardRef, { coins: nextBalance, recentLogs });
    return { newBalance: nextBalance };
  });

  // Update real-time system analytics
  try {
    await setDoc(
      doc(db, "system", "analytics"),
      {
        totalRechargedPesos: increment(pesoAmount),
        totalRechargedCoins: increment(coins),
      },
      { merge: true }
    );
  } catch (err) {
    console.warn("Analytics recharge log error:", err);
  }

  return { newBalance };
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
  gameId?: string
): Promise<{ newBalance: number; passportBonus?: PassportBonusAward }> {
  if (!Number.isFinite(cost) || cost <= 0) {
    throw new Error("Play cost must be greater than 0.");
  }
  const card = await getCard(id);
  if (!card) throw new Error("Card not found. Check the QR and scan again.");
  if (card.frozen) throw new Error("This card is frozen and cannot be charged.");
  if (card.coins < cost)
    throw new Error(
      `Not enough coins. Needs ${cost}, has ${card.coins}. Send to Cashier.`
    );
  const newBalance = card.coins - cost;
  const log = makeLog({
    type: "charge",
    currency: "coins",
    delta: -cost,
    balanceAfter: newBalance,
    label: gameName ? `${gameName} Play` : "Game Entry",
    timestamp: new Date().toISOString(),
  });
  let recentLogs = appendLog(card.recentLogs, log);

  const updatePayload: Record<string, unknown> = { coins: newBalance, recentLogs };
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
      updatePayload.tickets = runningTickets;
      updatePayload.recentLogs = recentLogs;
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

  await updateDoc(doc(db, "cards", id), updatePayload);

  // Update real-time system analytics
  try {
    const gameKey = (gameName || "General").replace(/[.#$/[\]]/g, "_");
    const analyticsUpdate: Record<string, unknown> = {
      totalPlays: increment(1),
      totalCoinsSpent: increment(cost),
      [`games.${gameKey}.plays`]: increment(1),
      [`games.${gameKey}.coinsSpent`]: increment(cost),
    };
    if (bonusTicketsTotal > 0) {
      analyticsUpdate.totalTicketsAwarded = increment(bonusTicketsTotal);
    }
    await updateDoc(doc(db, "system", "analytics"), analyticsUpdate);
  } catch (err) {
    console.warn("Analytics charge log error:", err);
  }

  return { newBalance, passportBonus };
}

/**
 * Add tickets (win) or deduct tickets (redemption).
 */
export async function adjustTickets(
  id: string,
  delta: number,
  label?: string
): Promise<{ newBalance: number }> {
  const card = await getCard(id);
  if (!card) throw new Error("Card not found. Check the QR and scan again.");
  const newBalance = Math.max(0, card.tickets + delta);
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
  const recentLogs = appendLog(card.recentLogs, log);

  await updateDoc(doc(db, "cards", id), { tickets: newBalance, recentLogs });

  // Update real-time system analytics for ticket changes
  if (delta > 0) {
    try {
      const gameKey = (label || "General").replace(/[.#$/[\]]/g, "_").split(":")[0].trim();
      await updateDoc(
        doc(db, "system", "analytics"),
        {
          totalTicketsAwarded: increment(delta),
          [`games.${gameKey}.ticketsAwarded`]: increment(delta),
        }
      );
    } catch (err) {
      console.warn("Analytics ticket award log error:", err);
    }
  } else if (delta < 0) {
    try {
      await setDoc(
        doc(db, "system", "analytics"),
        { totalTicketsRedeemed: increment(Math.abs(delta)) },
        { merge: true }
      );
    } catch (err) {
      console.warn("Analytics redemption log error:", err);
    }
  }

  return { newBalance };
}

/**
 * Add or deduct coins directly (used for undo/refunds).
 */
export async function adjustCoins(
  id: string,
  delta: number,
  label?: string
): Promise<{ newBalance: number }> {
  const card = await getCard(id);
  if (!card) throw new Error("Card not found. Check the QR and scan again.");
  const newBalance = Math.max(0, card.coins + delta);
  const log = makeLog({
    type: delta >= 0 ? "refund" : "charge",
    currency: "coins",
    delta,
    balanceAfter: newBalance,
    label: label || (delta >= 0 ? `Refunded ${delta} coins` : `Deducted ${Math.abs(delta)} coins`),
    timestamp: new Date().toISOString(),
  });
  const recentLogs = appendLog(card.recentLogs, log);

  await updateDoc(doc(db, "cards", id), { coins: newBalance, recentLogs });

  return { newBalance };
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
  const q = query(collection(db, "cards"));
  return onSnapshot(
    q,
    (snapshot) => {
      const registered: ArcadeCard[] = [];
      snapshot.forEach((snap) => {
        const card = { ...(snap.data() as ArcadeCard), id: snap.id };
        if (card.name && card.name.trim().length > 0 && !card.frozen) {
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
  const invRef = doc(db, "system", "inventory");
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
  defaultStock = 0
): Promise<{ newBalance: number; newStock: number }> {
  if (!Number.isFinite(cost) || cost <= 0) {
    throw new Error("Ticket cost must be greater than 0.");
  }
  const cardRef = doc(db, "cards", cardId);
  const invRef = doc(db, "system", "inventory");

  const { newBalance, newStock } = await runTransaction(db, async (tx) => {
    const cardSnap = await tx.get(cardRef);
    if (!cardSnap.exists()) throw new Error("Card not found. Check the QR and scan again.");
    const card = { id: cardSnap.id, ...cardSnap.data() } as ArcadeCard;
    if (card.frozen) throw new Error("This card is frozen and cannot redeem prizes.");
    if (card.tickets < cost) {
      throw new Error(`Not enough tickets. Needs ${cost}, has ${card.tickets}.`);
    }

    const invSnap = await tx.get(invRef);
    const invData = invSnap.exists() ? (invSnap.data() as Record<string, number>) : {};
    const currentStock = invData[prizeId] ?? defaultStock;
    if (currentStock <= 0) {
      throw new Error("OUT OF STOCK!");
    }

    const nextBalance = card.tickets - cost;
    const nextStock = currentStock - 1;
    const log = makeLog({
      type: "redeem",
      currency: "tickets",
      delta: -cost,
      balanceAfter: nextBalance,
      label,
      timestamp: new Date().toISOString(),
    });
    const recentLogs = appendLog(card.recentLogs, log);

    tx.update(cardRef, { tickets: nextBalance, recentLogs });
    tx.set(invRef, { [prizeId]: nextStock }, { merge: true });

    return { newBalance: nextBalance, newStock: nextStock };
  });

  try {
    await setDoc(
      doc(db, "system", "analytics"),
      { totalTicketsRedeemed: increment(cost) },
      { merge: true }
    );
  } catch (err) {
    console.warn("Analytics redemption log error:", err);
  }

  return { newBalance, newStock };
}

/**
 * Decrement prize stock count by delta (default 1). Clamped to 0.
 */
export async function decrementStock(prizeId: string, delta = 1): Promise<number> {
  const invRef = doc(db, "system", "inventory");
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
  const invRef = doc(db, "system", "inventory");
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
  const invRef = doc(db, "system", "inventory");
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
    doc(db, "system", "analytics"),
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
    collection(db, "cards"),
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
  await updateDoc(doc(db, "cards", id), { frozen: true });
}

/** Unfreeze a previously frozen card. */
export async function unfreezeCard(id: string): Promise<void> {
  await updateDoc(doc(db, "cards", id), { frozen: false });
}

/**
 * Real-time subscription to ALL cards (registered + blank) for admin view.
 * Returns cards sorted by registeredAt desc (registered first, then blanks).
 */
export function subscribeAllCards(
  onUpdate: (cards: ArcadeCard[]) => void
): () => void {
  return onSnapshot(
    collection(db, "cards"),
    (snapshot) => {
      const cards: ArcadeCard[] = [];
      snapshot.forEach((snap) => {
        cards.push({ id: snap.id, ...snap.data() } as ArcadeCard);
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
  amount: number;
  maxUses: number | null;
  uses: number;
  active: boolean;
  createdAt: Timestamp | null;
}

export interface CreatePromoInput {
  code: string;
  label?: string;
  currency: "coins" | "tickets";
  amount: number;
  maxUses?: number | null;
}

/** Real-time subscription to all dynamic promo codes in Firestore. */
export function subscribePromos(onUpdate: (promos: PromoCode[]) => void): () => void {
  return onSnapshot(
    collection(db, "promos"),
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

/** Create a new dynamic promo/voucher code in Firestore. */
export async function createPromoCode(input: CreatePromoInput): Promise<void> {
  const normalized = input.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!normalized || normalized.length < 3) {
    throw new Error("Promo code must be at least 3 alphanumeric characters.");
  }
  const amount = Math.floor(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Reward amount must be greater than 0.");
  }
  const maxUses =
    input.maxUses && Number.isFinite(input.maxUses) && input.maxUses > 0
      ? Math.floor(input.maxUses)
      : null;

  const promoRef = doc(db, "promos", normalized);
  const existing = await getDoc(promoRef);
  if (existing.exists()) {
    throw new Error(`Promo code "${normalized}" already exists.`);
  }

  await setDoc(promoRef, {
    code: normalized,
    label: (input.label ?? "").trim() || `${normalized} Bonus`,
    currency: input.currency,
    amount,
    maxUses,
    uses: 0,
    active: true,
    createdAt: serverTimestamp(),
  });
}

/** Toggle a promo code active/paused. */
export async function togglePromoActive(code: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, "promos", code), { active });
}

/** Delete a promo code permanently. */
export async function deletePromoCode(code: string): Promise<void> {
  await deleteDoc(doc(db, "promos", code));
}

/**
 * Atomically redeem a dynamic promo code onto a player's card.
 * Prevents double-redemption per card and enforces maxUses & active status.
 */
export async function redeemPromoCode(
  cardId: string,
  rawCode: string
): Promise<{ code: string; label: string; currency: "coins" | "tickets"; amount: number; newBalance: number }> {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!normalized) throw new Error("Enter a promo code first.");

  const promoRef = doc(db, "promos", normalized);
  const cardRef = doc(db, "cards", cardId);

  const result = await runTransaction(db, async (tx) => {
    const promoSnap = await tx.get(promoRef);
    if (!promoSnap.exists()) {
      throw new Error(`Promo code "${normalized}" not found.`);
    }
    const promo = promoSnap.data() as PromoCode;
    if (!promo.active) {
      throw new Error(`Promo code "${normalized}" is currently paused.`);
    }
    if (promo.maxUses !== null && promo.uses >= promo.maxUses) {
      throw new Error(`Promo code "${normalized}" has reached its maximum uses.`);
    }

    const cardSnap = await tx.get(cardRef);
    if (!cardSnap.exists()) {
      throw new Error("Card not found.");
    }
    const card = { id: cardSnap.id, ...cardSnap.data() } as ArcadeCard;
    if (card.name === null) {
      throw new Error("Unregistered card — register at Cashier first.");
    }
    if (card.frozen) {
      throw new Error("This card is frozen and cannot redeem promo codes.");
    }
    if (card.redeemedPromos?.includes(normalized)) {
      throw new Error(`"${normalized}" has already been redeemed on this card.`);
    }

    const currentBal = promo.currency === "coins" ? card.coins : card.tickets;
    const newBalance = currentBal + promo.amount;
    const log = makeLog({
      type: promo.currency === "coins" ? "recharge" : "win",
      currency: promo.currency,
      delta: promo.amount,
      balanceAfter: newBalance,
      label: `Promo ${normalized}: ${promo.label}`,
      timestamp: new Date().toISOString(),
    });
    const recentLogs = appendLog(card.recentLogs, log);

    tx.update(promoRef, { uses: increment(1) });
    tx.update(cardRef, {
      [promo.currency]: newBalance,
      recentLogs,
      redeemedPromos: arrayUnion(normalized),
    });

    return {
      code: normalized,
      label: promo.label,
      currency: promo.currency,
      amount: promo.amount,
      newBalance,
    };
  });

  try {
    await setDoc(
      doc(db, "system", "analytics"),
      result.currency === "coins"
        ? { totalRechargedCoins: increment(result.amount) }
        : { totalTicketsAwarded: increment(result.amount) },
      { merge: true }
    );
  } catch (err) {
    console.warn("Analytics promo log error:", err);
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
  amount: number;
  recipientCount: number;
  createdAt: Timestamp | null;
}

/** Real-time subscription to recent Bulk Drops history. */
export function subscribeBulkDrops(onUpdate: (drops: BulkDropRecord[]) => void): () => void {
  return onSnapshot(
    collection(db, "drops"),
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
  const active = cards.filter((c) => c.name && c.name.trim().length > 0 && !c.frozen);
  if (target === "all") return active;
  if (target === "low_coins") return active.filter((c) => (c.coins || 0) < 50);
  if (target === "zero_tickets") return active.filter((c) => (c.tickets || 0) === 0);
  return [...active]
    .sort((a, b) => (b.tickets || 0) - (a.tickets || 0) || (b.coins || 0) - (a.coins || 0))
    .slice(0, Math.max(1, topN));
}

/** Execute a Bulk Drop of coins or tickets across all selected cards. */
export async function executeBulkDrop(
  recipients: ArcadeCard[],
  options: {
    label: string;
    target: BulkDropTarget;
    currency: "coins" | "tickets";
    amount: number;
  }
): Promise<{ recipientCount: number }> {
  const amount = Math.floor(options.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Drop amount must be greater than 0.");
  }
  if (recipients.length === 0) {
    throw new Error("No eligible players match this drop target.");
  }

  const dropLabel = options.label.trim() || "Arcade Bonus Drop";
  const nowIso = new Date().toISOString();

  // Chunk into batches of 400 to stay safely below Firestore's 500-op batch limit
  for (let i = 0; i < recipients.length; i += 400) {
    const chunk = recipients.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const card of chunk) {
      const currentBal = options.currency === "coins" ? card.coins : card.tickets;
      const newBalance = currentBal + amount;
      const log = makeLog({
        type: options.currency === "coins" ? "recharge" : "win",
        currency: options.currency,
        delta: amount,
        balanceAfter: newBalance,
        label: `Drop: ${dropLabel}`,
        timestamp: nowIso,
      });
      batch.update(doc(db, "cards", card.id), {
        [options.currency]: newBalance,
        recentLogs: appendLog(card.recentLogs, log),
      });
    }
    await batch.commit();
  }

  const dropId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  await setDoc(doc(db, "drops", dropId), {
    label: dropLabel,
    target: options.target,
    currency: options.currency,
    amount,
    recipientCount: recipients.length,
    createdAt: serverTimestamp(),
  });

  try {
    const totalAmount = amount * recipients.length;
    await setDoc(
      doc(db, "system", "analytics"),
      options.currency === "coins"
        ? { totalRechargedCoins: increment(totalAmount) }
        : { totalTicketsAwarded: increment(totalAmount) },
      { merge: true }
    );
  } catch (err) {
    console.warn("Analytics drop log error:", err);
  }

  return { recipientCount: recipients.length };
}

// ─── Live Event Banner & Lucky Draw ──────────────────────────────

export type BannerAccent = "primary" | "coin" | "secondary" | "ok";

export interface EventBanner {
  active: boolean;
  title: string;
  subtitle: string;
  accent: BannerAccent;
  ticketMultiplier?: number; // 1, 1.5, or 2 (Happy Hour boost)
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
}

export type BoothStatus = "open" | "busy" | "break";

export function subscribeBoothStatuses(
  onUpdate: (statuses: Record<string, BoothStatus>) => void
): () => void {
  return onSnapshot(
    doc(db, "system", "boothStatus"),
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
  await setDoc(doc(db, "system", "boothStatus"), { [gameId]: status }, { merge: true });
}

export function subscribeEventBanner(onUpdate: (banner: EventBanner | null) => void): () => void {
  return onSnapshot(
    doc(db, "system", "eventBanner"),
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
    doc(db, "system", "eventBanner"),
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
    doc(db, "system", "luckyDraw"),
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
  await setDoc(doc(db, "system", "luckyDraw"), payload);
  return payload;
}

export async function clearLuckyDraw(): Promise<void> {
  await setDoc(doc(db, "system", "luckyDraw"), {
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
