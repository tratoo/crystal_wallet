import type { Family } from "./types";

/**
 * Classify by symbol. Only call this for tokens that come from a trusted list
 * (ours, a lending market's, or one the user added): anyone can mint a token
 * called "BTC".
 */
export function familyOfSymbol(symbol: string): Family {
  const s = symbol.replace(/₮/g, "T");
  if (/^PT-/i.test(s)) return "OTHER";
  if (/BTC(\.b|v0|n|\.e)?$/i.test(s)) return "BTC";
  if (/ETH(x|\.e)?$/i.test(s)) return "ETH";
  if (/SOL$/i.test(s) || s === "INF") return "SOL";
  if (/USD|^S?DAI(\.e)?$|^XDAI$|^GHO$|^FRAX$|^MAI$/i.test(s)) return "STABLE";
  return "OTHER";
}

export const FAMILY_NAME: Record<Family, string> = {
  BTC: "Bitcoin",
  ETH: "Ether",
  SOL: "Solana",
  STABLE: "Stablecoins",
  OTHER: "Other",
};
