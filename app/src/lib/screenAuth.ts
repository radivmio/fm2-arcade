export type ScreenKey = "cashier" | "booth" | "prizes" | "cards" | "admin";

export interface ScreenAuthConfig {
  key: ScreenKey;
  label: string;
  pin: string;
  token: string;
  accentColor: string;
}

/**
 * Per-screen PINs and Crew Pass tokens.
 * Can be overridden via NEXT_PUBLIC_PIN_* / NEXT_PUBLIC_TOKEN_* env vars.
 * Each crew only needs the PIN (or Crew Pass link) for their assigned station.
 */
export const MASTER_PIN = process.env.NEXT_PUBLIC_PIN_MASTER || "9416";

export const SCREEN_AUTH_CONFIG: Record<ScreenKey, ScreenAuthConfig> = {
  cashier: {
    key: "cashier",
    label: "Cashier",
    pin: process.env.NEXT_PUBLIC_PIN_CASHIER || "4829",
    token: process.env.NEXT_PUBLIC_TOKEN_CASHIER || "crew-cashier-4829",
    accentColor: "var(--coin-text)",
  },
  booth: {
    key: "booth",
    label: "Game Booth",
    pin: process.env.NEXT_PUBLIC_PIN_BOOTH || "7391",
    token: process.env.NEXT_PUBLIC_TOKEN_BOOTH || "crew-booth-7391",
    accentColor: "var(--primary-text)",
  },
  prizes: {
    key: "prizes",
    label: "Prize Counter",
    pin: process.env.NEXT_PUBLIC_PIN_PRIZES || "6154",
    token: process.env.NEXT_PUBLIC_TOKEN_PRIZES || "crew-prizes-6154",
    accentColor: "var(--primary-text)",
  },
  cards: {
    key: "cards",
    label: "Card Generator",
    pin: process.env.NEXT_PUBLIC_PIN_CARDS || "2947",
    token: process.env.NEXT_PUBLIC_TOKEN_CARDS || "crew-cards-2947",
    accentColor: "var(--ok)",
  },
  admin: {
    key: "admin",
    label: "Admin Console",
    pin: process.env.NEXT_PUBLIC_PIN_ADMIN || "8503",
    token: process.env.NEXT_PUBLIC_TOKEN_ADMIN || "crew-admin-8503",
    accentColor: "var(--cocoa)",
  },
};

const TITLE_TO_KEY: Record<string, ScreenKey> = {
  Cashier: "cashier",
  "Game Booth": "booth",
  "Prize Counter": "prizes",
  "Card Generator": "cards",
  "Admin Console": "admin",
};

export function resolveScreenKey(screenKey?: ScreenKey, screenTitle?: string): ScreenKey {
  if (screenKey && SCREEN_AUTH_CONFIG[screenKey]) return screenKey;
  if (screenTitle && TITLE_TO_KEY[screenTitle]) return TITLE_TO_KEY[screenTitle];
  return "admin";
}

export function getStorageKey(screenKey: ScreenKey): string {
  return `arcade_unlocked_${screenKey}`;
}

export const MASTER_STORAGE_KEY = "arcade_unlocked_master";

export function verifyScreenPin(
  screenKey: ScreenKey,
  enteredPin: string
): { valid: boolean; isMaster: boolean } {
  if (enteredPin === MASTER_PIN) {
    return { valid: true, isMaster: true };
  }
  const config = SCREEN_AUTH_CONFIG[screenKey];
  if (config && enteredPin === config.pin) {
    return { valid: true, isMaster: false };
  }
  return { valid: false, isMaster: false };
}

export function verifyScreenToken(screenKey: ScreenKey, token: string): boolean {
  const config = SCREEN_AUTH_CONFIG[screenKey];
  return Boolean(config && token === config.token);
}
