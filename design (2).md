# Probability Arcade: Design Guide

The single reference for how the site looks, sounds, and behaves. If a choice isn't covered here, pick the option that is clearer to a host working fast under pressure.

---

## 1. Concept

**Neon night arcade.** A near-black indigo background, glowing accents, chunky pixel headings. It should feel like walking into an arcade, while every screen stays easy to read and operate.

Two rules sit above everything else:

1. **Neon is for accents, not for reading.** Body text, tables, and forms stay calm and legible.
2. **Hosts come first.** Cashier, booth, and prize-counter screens are used quickly, one-handed, on phones. Big targets, clear words, no guessing.

---

## 2. Color palette

### Core

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#0B0630` | Page background |
| `--surface` | `#1A1050` | Cards, panels, inputs |
| `--raised` | `#2A1B7A` | Hover, active rows, selected state |
| `--text` | `#F4F1FF` | Body text |
| `--muted` | `#A99FE0` | Labels, hints, secondary text |
| `--border` | `#3B2A9E` | Dividers, outlines |

### Currency (never swap these)

| Token | Hex | Use |
|---|---|---|
| `--coin` | `#FFD21F` | Coins: balance, play cost, bets |
| `--ticket` | `#FF3EA5` | Tickets: winnings, balance, prizes |

Coins are always yellow. Tickets are always pink. On every screen, in every component, with no exceptions.

### Action and status

| Token | Hex | Use |
|---|---|---|
| `--primary` | `#22E4FF` | Main buttons, links, scan actions |
| `--ok` | `#3DFF8A` | Win, loaded, confirmed |
| `--err` | `#FF4D4D` | Insufficient coins, errors, undo |

### Zone colors (the six concepts)

Used as a stripe, badge, or icon tint. Never as a full background.

| Zone | Token | Hex |
|---|---|---|
| Permutation | `--z-perm` | `#22E4FF` |
| Combination | `--z-comb` | `#7CFF4F` |
| Mutually exclusive | `--z-mutex` | `#FF8A1F` |
| Dependent / independent | `--z-dep` | `#A66BFF` |
| Conditional | `--z-cond` | `#4D8BFF` |
| Bayes | `--z-bayes` | `#FF6B9A` |

### CSS variables

```css
:root {
  --bg: #0B0630;
  --surface: #1A1050;
  --raised: #2A1B7A;
  --border: #3B2A9E;
  --text: #F4F1FF;
  --muted: #A99FE0;

  --coin: #FFD21F;
  --ticket: #FF3EA5;

  --primary: #22E4FF;
  --ok: #3DFF8A;
  --err: #FF4D4D;

  --z-perm: #22E4FF;
  --z-comb: #7CFF4F;
  --z-mutex: #FF8A1F;
  --z-dep: #A66BFF;
  --z-cond: #4D8BFF;
  --z-bayes: #FF6B9A;
}
```

### Color rules

- Text on bright fills (cyan, green, yellow, pink buttons) is dark `#0B0630`, never white.
- Never rely on color alone. Every status or outcome also has a word or an icon.
- Glow (`box-shadow` or `text-shadow`) is reserved for balances, the primary button, and win moments. If everything glows, nothing stands out.

---

## 3. Typography

| Role | Font | Notes |
|---|---|---|
| Headings, logo | **Press Start 2P** | Short titles only (about 3 words). Unreadable at body size. |
| Numbers (balances, odds, counters) | **VT323** or **Share Tech Mono** | Looks like an arcade display. Use tabular figures. |
| Body, buttons, forms | **Inter** (or Space Grotesk) | Everything people actually read. |

### Scale

| Level | Size | Font |
|---|---|---|
| Page title | 24-28px | Press Start 2P |
| Section title | 16-18px | Press Start 2P |
| Big number (balance) | 40-56px | VT323 |
| Body | 16px minimum | Inter |
| Label / hint | 13-14px | Inter, `--muted` |

Never set body text below 16px on host screens.

---

## 4. Layout and shape

- **Mobile first.** Design for a phone held in one hand, then scale up.
- **Spacing unit:** 8px. Use multiples (8, 16, 24, 32).
- **Page gutter:** 16px on phones.
- **Corners:** small radius (4-6px) with a **2px pixel-style border** for an arcade-cabinet feel.
- **Touch targets:** 48px high minimum. Booth outcome buttons are larger, at least 64px.
- **One primary action per screen**, placed at the bottom within thumb reach.

---

## 5. Components

### Currency display
- Coin balance: `--coin` number in the number font, a coin icon, the word "coins" in `--muted`.
- Ticket balance: `--ticket` number in the number font, a ticket icon, the word "tickets" in `--muted`.
- Both always shown together on any card view, coins first.
- Deltas: `+50` in `--ok`, `-20` in `--err`, next to the currency color.

### Buttons
- **Primary:** `--primary` fill, dark text, soft cyan glow.
- **Secondary:** transparent, 2px `--primary` border, `--primary` text.
- **Danger / undo:** `--err` outline, `--err` text.
- **Outcome buttons (booth):** full width, large, labelled in words ("Grand Prize", "Minor Prize", "Loss"). Win tiers use `--ok`, loss uses `--muted`, so a loss never looks like an error.
- Disabled: 40% opacity, with the reason shown in text.

### Card view
Shows the player's **name**, **card ID**, **coin balance**, **ticket balance**, and the last few actions. The name is large so the host can confirm they scanned the right person.

### Booth header
Zone color stripe on the left, booth name in Press Start 2P, the zone concept in `--muted`, and the entry cost or bet range in coin color.

### Odds board
Shows theoretical P(W) next to live P(E). Numbers in the number font. A small chart of P(E) converging toward P(W) as n grows.

### Toasts and confirmations
- Success: `--ok` with a check icon and a short message.
- Error: `--err` with a warning icon and what to do next.
- Auto-dismiss in 3 seconds, except errors, which stay until tapped.

---

## 6. Motion

- Keep it light. Cheap phones at a busy fair will lag with heavy effects.
- **Allowed:** a counter that ticks up on a win, a quick coin or ticket pop, a button press shadow.
- **Duration:** 150-300ms for UI feedback, up to 800ms for a win moment.
- Respect `prefers-reduced-motion`: turn animation off.
- No auto-playing loops or background animation.

---

## 7. Language and voice

### Tone
Friendly, short, and a little playful. Direct to the host, hype for the players. Never cute at the expense of clarity.

### Vocabulary (use these words only)

| Term | Meaning | Don't say |
|---|---|---|
| **Card** | The player's QR card | pass, ID, account |
| **Coins** | What players spend to play | credits, tokens, money |
| **Tickets** | What players win and redeem | points, rewards |
| **Booth** | One game station | stall, table |
| **Zone** | A group of booths by concept | category, section |
| **Cashier** | Where cards are loaded | bank, reload desk |
| **Prize Counter** | Where tickets are redeemed | shop, exchange |
| **Play** | One turn at a booth | round, session |
| **Recharge** | Adding coins with pesos | top-up, deposit |

Currency conversion is always stated as **₱1 = 50 coins**.

### Microcopy examples

| Situation | Copy |
|---|---|
| Card loaded | "Loaded 500 coins. Balance: 500." |
| Play charged | "20 coins used. Good luck!" |
| Win | "You won 15 tickets!" |
| Loss | "No luck this time. Try again?" |
| Not enough coins | "Not enough coins. Needs 20, has 5. Send to Cashier." |
| Card not found | "Card not found. Check the QR and scan again." |
| Undo | "Last action undone. Balance restored." |
| Pending play | "This card has an unfinished play. Record the result first." |
| Prize redeemed | "Redeemed. 30 tickets spent." |

### Writing rules
- Plain verbs, short sentences, active voice.
- Numbers are digits, always with the currency word ("20 coins", not "twenty").
- Errors say what happened and what to do next, never just "Error".
- Math terms stay accurate (P(W), P(E), E(X), sample space), with a short plain-language gloss on player-facing pages.

---

## 8. Accessibility

- Text contrast against `--bg` and `--surface` stays high. Check any new color pair before using it.
- Visible focus ring: 2px `--primary` outline with a 2px offset.
- Every icon-only control has a text label or `aria-label`.
- Status is never color-only. Pair it with a word or icon.
- All host screens work with one hand on a 360px-wide phone.

---

## 9. Where to use what

| Screen | Look |
|---|---|
| Cashier | Calm and fast: name field, peso amount, big "Load coins" button, new balance in large coin color |
| Booth | Zone stripe, card view, bet buttons, outcome buttons, Undo |
| Prize Counter | Ticket balance in large pink, redeem controls |
| Player profile | Both balances, passport stamps in zone colors, history |
| Live board | Dark, wide, big numbers, zone-colored rows, auto-refreshing |

---

## 10. Don'ts

- Don't use white text on bright buttons.
- Don't use Press Start 2P for paragraphs or numbers.
- Don't put glow on everything.
- Don't use yellow or pink for anything other than coins and tickets.
- Don't use red for a normal loss. Reserve it for errors and undo.
- Don't add new colors without adding a token here first.
