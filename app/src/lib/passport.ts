import gamesData from "@/data/games.json";
import type { ArcadeCard } from "@/lib/cards";

export interface PassportStamp {
  id: string;
  name: string;
  mathConcept: string;
  color: string;
}

export interface PassportMilestone {
  key: "halfway" | "complete";
  label: string;
  requiredStamps: number;
  bonusTickets: number;
}

/** All games in games.json that feature a probability/combinatorics math concept. */
export const PASSPORT_STAMPS: PassportStamp[] = gamesData
  .filter((g): g is typeof g & { mathConcept: string } => Boolean((g as { mathConcept?: string }).mathConcept))
  .map((g) => ({
    id: g.id,
    name: g.name,
    mathConcept: g.mathConcept,
    color: g.color,
  }));

export const PASSPORT_MILESTONES: PassportMilestone[] = [
  {
    key: "halfway",
    label: "Math Explorer (Halfway)",
    requiredStamps: Math.ceil(PASSPORT_STAMPS.length / 2),
    bonusTickets: 50,
  },
  {
    key: "complete",
    label: "Math Master (Full Passport)",
    requiredStamps: PASSPORT_STAMPS.length,
    bonusTickets: 150,
  },
];

export interface PassportProgress {
  collectedIds: string[];
  collectedCount: number;
  totalCount: number;
  unlockedMilestones: string[];
  nextMilestone: PassportMilestone | null;
}

/** Compute a card's Math Passport stamp progress and milestone status. */
export function getPassportProgress(card: Pick<ArcadeCard, "playedGames" | "passportMilestones"> | null | undefined): PassportProgress {
  const playedSet = new Set(card?.playedGames ?? []);
  const collectedIds = PASSPORT_STAMPS.filter((s) => playedSet.has(s.id)).map((s) => s.id);
  const unlockedMilestones = card?.passportMilestones ?? [];
  const nextMilestone =
    PASSPORT_MILESTONES.find((m) => collectedIds.length < m.requiredStamps) ?? null;

  return {
    collectedIds,
    collectedCount: collectedIds.length,
    totalCount: PASSPORT_STAMPS.length,
    unlockedMilestones,
    nextMilestone,
  };
}
