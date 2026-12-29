import { z } from "zod";

export const CHAINS = ["ethereum", "base", "arbitrum", "optimism", "polygon", "solana"] as const;
export const MAX_WALLETS = 10;
export const MAX_TOKENS = 30;

const EVM = /^0x[0-9a-fA-F]{40}$/;
const SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export const walletRefSchema = z
  .object({ id: z.number().int(), address: z.string(), kind: z.enum(["evm", "solana"]) })
  .refine((w) => (w.kind === "evm" ? EVM : SOLANA).test(w.address), "That wallet address isn't valid.");

export const tokenSchema = z
  .object({ chain: z.enum(CHAINS), address: z.string(), symbol: z.string().max(40) })
  .refine((t) => (t.chain === "solana" ? SOLANA : EVM).test(t.address), "That token address isn't valid.");

export const walletsSchema = z.array(walletRefSchema).max(MAX_WALLETS, `You can track up to ${MAX_WALLETS} wallets.`);
export const tokensSchema = z.array(tokenSchema).max(MAX_TOKENS, `You can add up to ${MAX_TOKENS} tokens.`);

export const btcCostSchema = z
  .number("Enter a price in dollars.")
  .positive("Enter a price above zero.")
  .max(100_000_000, "That price looks too high.");

export const planSchema = z.object({
  active: z.boolean(),
  targetPct: z.number().min(0, "The target can't be negative.").max(100, "The target can't be over 100%."),
  bandPct: z.number().min(0.5, "The band must be at least 0.5 points.").max(50, "The band can't be over 50 points."),
  minTradeUsd: z.number().min(0, "The smallest trade can't be negative."),
  minHealth: z.number().min(1, "The loan warning must be 1 or more.").max(10, "The loan warning can't be over 10."),
});
