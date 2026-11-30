"use client";

import gamesData from "@/data/games.json";
import { RewardSpec, RewardType, VoucherUnit } from "@/lib/cards";

interface RewardSelectorProps {
  value: RewardSpec;
  onChange: (next: RewardSpec) => void;
  /** Restrict to voucher types only (e.g., for Flash Bounty bonus perk) */
  vouchersOnly?: boolean;
  compact?: boolean;
}

const ALL_TYPES: { value: RewardType; label: string }[] = [
  { value: "coins", label: "Coins (+coins)" },
  { value: "tickets", label: "Tickets (+tickets)" },
  { value: "free_play", label: "Free Play Pass (0 coins)" },
  { value: "play_discount", label: "Cheap / Discount Play" },
  { value: "prize_discount", label: "Prize Counter Discount" },
  { value: "ticket_boost", label: "Ticket Multiplier Boost" },
  { value: "free_crate", label: "Free Mystery Crate Spin" },
];

export function RewardSelector({
  value,
  onChange,
  vouchersOnly = false,
  compact = false,
}: RewardSelectorProps) {
  const options = vouchersOnly
    ? ALL_TYPES.filter((t) => t.value !== "coins" && t.value !== "tickets")
    : ALL_TYPES;

  const isDiscount = value.type === "play_discount" || value.type === "prize_discount";
  const isBoothScoped =
    value.type === "free_play" || value.type === "play_discount" || value.type === "ticket_boost";
  const isSingleUseCount = value.type === "free_play" || value.type === "free_crate";

  const handleTypeChange = (nextType: RewardType) => {
    let defaultAmount = value.amount;
    let defaultUnit: VoucherUnit | undefined = undefined;
    if (nextType === "coins" || nextType === "tickets") defaultAmount = 50;
    else if (nextType === "free_play" || nextType === "free_crate") {
      defaultAmount = 1;
      defaultUnit = "uses";
    } else if (nextType === "play_discount" || nextType === "prize_discount") {
      defaultAmount = 50;
      defaultUnit = "percent";
    } else if (nextType === "ticket_boost") {
      defaultAmount = 2;
      defaultUnit = "multiplier";
    }
    onChange({
      ...value,
      type: nextType,
      amount: defaultAmount,
      unit: defaultUnit,
    });
  };

  return (
    <div className={`grid gap-2 ${compact ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-3"}`}>
      <div className="flex flex-col gap-1">
        <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
          Reward Type
        </label>
        <select
          value={value.type}
          onChange={(e) => handleTypeChange(e.target.value as RewardType)}
          className="px-3 py-2 text-xs"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {!isSingleUseCount && (
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            {value.type === "ticket_boost"
              ? "Multiplier (e.g. 2)"
              : isDiscount
              ? value.unit === "flat"
                ? "Discount Amount"
                : "Discount (%)"
              : "Amount"}
          </label>
          <div className="flex gap-1.5">
            <input
              type="number"
              min={value.type === "ticket_boost" ? 1.5 : 1}
              step={value.type === "ticket_boost" ? 0.5 : 1}
              max={isDiscount && value.unit !== "flat" ? 100 : undefined}
              value={value.amount}
              onChange={(e) =>
                onChange({ ...value, amount: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full min-w-0 px-3 py-2 text-xs font-mono"
            />
            {isDiscount && (
              <select
                value={value.unit ?? "percent"}
                onChange={(e) =>
                  onChange({ ...value, unit: e.target.value as VoucherUnit })
                }
                className="px-2 py-2 text-xs shrink-0"
              >
                <option value="percent">% Off</option>
                <option value="flat">Flat Off</option>
              </select>
            )}
          </div>
        </div>
      )}

      {isBoothScoped && (
        <div className="flex flex-col gap-1">
          <label className="label-caps" style={{ fontSize: "9px", color: "var(--muted)" }}>
            Booth Scope
          </label>
          <select
            value={value.gameId || "any"}
            onChange={(e) => {
              const gid = e.target.value;
              const g = gamesData.find((item) => item.id === gid);
              onChange({
                ...value,
                gameId: gid === "any" ? undefined : gid,
                gameName: g ? g.name : undefined,
              });
            }}
            className="px-3 py-2 text-xs"
          >
            <option value="any">Any Booth</option>
            {gamesData.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
