"use client";

import { useEffect, useState } from "react";
import {
  saveGameOverride,
  saveRewardOverride,
  resetCatalogOverrides,
} from "@/lib/cards";
import { useCatalog, BaseGame, BaseReward } from "@/lib/useCatalog";

function GameEditRow({
  game,
  hasOverride,
  onToast,
}: {
  game: BaseGame;
  hasOverride: boolean;
  onToast: (msg: string, ok: boolean) => void;
}) {
  const [name, setName] = useState(game.name);
  const [cost, setCost] = useState(String(game.cost));
  const [grand, setGrand] = useState(String(game.rewards.grand));
  const [minor, setMinor] = useState(String(game.rewards.minor));
  const [loss, setLoss] = useState(String(game.rewards.loss));
  const [oncePerCard, setOncePerCard] = useState(Boolean((game as { oncePerCard?: boolean }).oncePerCard));
  const [description, setDescription] = useState(game.description);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(game.name);
    setCost(String(game.cost));
    setGrand(String(game.rewards.grand));
    setMinor(String(game.rewards.minor));
    setLoss(String(game.rewards.loss));
    setOncePerCard(Boolean((game as { oncePerCard?: boolean }).oncePerCard));
    setDescription(game.description);
  }, [game]);

  async function handleSave() {
    setSaving(true);
    try {
      await saveGameOverride(game.id, {
        name: name.trim() || game.name,
        cost: Math.max(0, Math.floor(Number(cost) || 0)),
        description: description.trim(),
        oncePerCard,
        rewards: {
          grand: Math.max(0, Math.floor(Number(grand) || 0)),
          minor: Math.max(0, Math.floor(Number(minor) || 0)),
          loss: Math.max(0, Math.floor(Number(loss) || 0)),
        },
      });
      onToast(`Saved "${name.trim() || game.name}" properties!`, true);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : "Failed to save game", false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="rounded-xl p-4 border flex flex-col gap-3"
      style={{
        background: "rgba(253, 244, 227, 0.72)",
        borderColor: hasOverride ? "rgba(245, 166, 35, 0.45)" : "rgba(200, 150, 62, 0.08)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ background: game.color }}
          />
          <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
            {game.id}
          </span>
          {hasOverride && (
            <span
              className="label-caps px-1.5 py-0.5 rounded"
              style={{ fontSize: "9px", background: "rgba(245, 166, 35, 0.16)", color: "var(--primary-text)" }}
            >
              Modified
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer" style={{ color: "var(--muted)" }}>
            <input
              type="checkbox"
              checked={oncePerCard}
              onChange={(e) => setOncePerCard(e.target.checked)}
            />
            Once per card
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="btn btn-primary text-xs px-3.5"
            style={{ minHeight: "32px" }}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
        <div className="sm:col-span-2 flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            Game Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="px-2.5 py-1.5 text-xs"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--coin-text)" }}>
            Entry (Coins)
          </label>
          <input
            type="number"
            min="0"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--ok)" }}>
            Grand (Tix)
          </label>
          <input
            type="number"
            min="0"
            value={grand}
            onChange={(e) => setGrand(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--primary-text)" }}>
            Minor (Tix)
          </label>
          <input
            type="number"
            min="0"
            value={minor}
            onChange={(e) => setMinor(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            Loss (Tix)
          </label>
          <input
            type="number"
            min="0"
            value={loss}
            onChange={(e) => setLoss(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
          Description
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="px-2.5 py-1.5 text-xs"
        />
      </div>
    </div>
  );
}

function RewardEditRow({
  reward,
  hasOverride,
  onToast,
}: {
  reward: BaseReward;
  hasOverride: boolean;
  onToast: (msg: string, ok: boolean) => void;
}) {
  const [icon, setIcon] = useState(reward.icon);
  const [name, setName] = useState(reward.name);
  const [cost, setCost] = useState(String(reward.cost));
  const [category, setCategory] = useState(reward.category);
  const [description, setDescription] = useState(reward.description);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setIcon(reward.icon);
    setName(reward.name);
    setCost(String(reward.cost));
    setCategory(reward.category);
    setDescription(reward.description);
  }, [reward]);

  async function handleSave() {
    setSaving(true);
    try {
      await saveRewardOverride(reward.id, {
        icon: icon.trim() || reward.icon,
        name: name.trim() || reward.name,
        cost: Math.max(0, Math.floor(Number(cost) || 0)),
        category: category.trim() || reward.category,
        description: description.trim(),
      });
      onToast(`Saved "${name.trim() || reward.name}" prize!`, true);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : "Failed to save prize", false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="rounded-xl p-4 border flex flex-col gap-3"
      style={{
        background: "rgba(253, 244, 227, 0.72)",
        borderColor: hasOverride ? "rgba(46, 125, 50, 0.45)" : "rgba(200, 150, 62, 0.08)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-lg">{icon}</span>
          <span className="font-mono text-xs" style={{ color: "var(--muted)" }}>
            {reward.id}
          </span>
          {hasOverride && (
            <span
              className="label-caps px-1.5 py-0.5 rounded"
              style={{ fontSize: "9px", background: "rgba(46, 125, 50, 0.16)", color: "var(--ok)" }}
            >
              Modified
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="btn btn-ok text-xs px-3.5"
          style={{ minHeight: "32px" }}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            Icon
          </label>
          <input
            type="text"
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
            className="px-2.5 py-1.5 text-xs text-center"
          />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            Prize Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="px-2.5 py-1.5 text-xs"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--secondary-text)" }}>
            Cost (Tickets)
          </label>
          <input
            type="number"
            min="0"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            className="px-2.5 py-1.5 text-xs font-mono"
          />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            Category
          </label>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-2.5 py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
          Description
        </label>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="px-2.5 py-1.5 text-xs"
        />
      </div>
    </div>
  );
}

export default function CatalogEditor({
  onToast,
}: {
  onToast: (msg: string, ok: boolean) => void;
}) {
  const { games, rewards, overrides } = useCatalog();
  const [section, setSection] = useState<"games" | "prizes">("games");
  const [resetting, setResetting] = useState(false);

  async function handleResetAll() {
    if (!window.confirm("Reset all Game and Prize property overrides back to default JSON values?")) return;
    setResetting(true);
    try {
      await resetCatalogOverrides();
      onToast("All game & prize overrides reset to defaults.", true);
    } catch (e: unknown) {
      onToast(e instanceof Error ? e.message : "Failed to reset catalog", false);
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 animate-panel-in">
      <section className="card-elevated p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="label-caps" style={{ color: "var(--coin-text)" }}>
              Live Game &amp; Prize Properties
            </span>
            <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
              Edit coin costs, ticket payouts, names, descriptions, or prize ticket prices live across Booths, Prizes, Games, and TV.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSection("games")}
              className={`btn text-xs px-3.5 ${section === "games" ? "btn-primary" : "btn-secondary"}`}
              style={{ minHeight: "34px" }}
            >
              🎮 Games ({games.length})
            </button>
            <button
              type="button"
              onClick={() => setSection("prizes")}
              className={`btn text-xs px-3.5 ${section === "prizes" ? "btn-ok" : "btn-secondary"}`}
              style={{ minHeight: "34px" }}
            >
              🎁 Prizes ({rewards.length})
            </button>
            <button
              type="button"
              disabled={resetting}
              onClick={handleResetAll}
              className="btn btn-danger text-xs px-3"
              style={{ minHeight: "34px" }}
            >
              Reset Defaults
            </button>
          </div>
        </div>

        {section === "games" ? (
          <div className="flex flex-col gap-3">
            {games.map((g) => (
              <GameEditRow
                key={g.id}
                game={g}
                hasOverride={Boolean(overrides.games?.[g.id])}
                onToast={onToast}
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {rewards.map((r) => (
              <RewardEditRow
                key={r.id}
                reward={r}
                hasOverride={Boolean(overrides.rewards?.[r.id])}
                onToast={onToast}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}


