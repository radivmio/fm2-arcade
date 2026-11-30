"use client";

import { useEffect, useMemo, useState } from "react";
import gamesData from "@/data/games.json";
import rewardsData from "@/data/rewards.json";
import { CatalogOverrides, subscribeCatalogOverrides } from "@/lib/cards";

export interface BaseGame {
  id: string;
  name: string;
  slug: string;
  description: string;
  cost: number;
  rewards: {
    grand: number;
    minor: number;
    loss: number;
  };
  color: string;
  mathConcept?: string;
  multipliers?: number[];
  oncePerCard?: boolean;
}
export type BaseReward = (typeof rewardsData)[number];

export function useCatalog() {
  const [overrides, setOverrides] = useState<CatalogOverrides>({});

  useEffect(() => {
    const unsub = subscribeCatalogOverrides(setOverrides);
    return () => unsub();
  }, []);

  const games = useMemo<BaseGame[]>(() => {
    const gameOverrides = overrides.games ?? {};
    return (gamesData as BaseGame[]).map((g) => {
      const ov = gameOverrides[g.id];
      if (!ov) return g;
      return {
        ...g,
        ...(ov.name !== undefined ? { name: ov.name } : {}),
        ...(ov.cost !== undefined ? { cost: ov.cost } : {}),
        ...(ov.description !== undefined ? { description: ov.description } : {}),
        ...(ov.mathConcept !== undefined ? { mathConcept: ov.mathConcept } : {}),
        ...(ov.oncePerCard !== undefined ? { oncePerCard: ov.oncePerCard } : {}),
        rewards: {
          ...g.rewards,
          ...(ov.rewards?.grand !== undefined ? { grand: ov.rewards.grand } : {}),
          ...(ov.rewards?.minor !== undefined ? { minor: ov.rewards.minor } : {}),
          ...(ov.rewards?.loss !== undefined ? { loss: ov.rewards.loss } : {}),
        },
      };
    });
  }, [overrides.games]);

  const rewards = useMemo(() => {
    const rewardOverrides = overrides.rewards ?? {};
    return rewardsData.map((r) => {
      const ov = rewardOverrides[r.id];
      if (!ov) return r;
      return {
        ...r,
        ...(ov.name !== undefined ? { name: ov.name } : {}),
        ...(ov.cost !== undefined ? { cost: ov.cost } : {}),
        ...(ov.icon !== undefined ? { icon: ov.icon } : {}),
        ...(ov.category !== undefined ? { category: ov.category } : {}),
        ...(ov.description !== undefined ? { description: ov.description } : {}),
      };
    });
  }, [overrides.rewards]);

  return { games, rewards, overrides };
}
