import { buildPortfolio } from "../portfolio";
import type { ChainId, CustomToken, Reading, Section, WalletRef } from "../types";
import { evmReads } from "./evm";
import { fetchPrices } from "./prices";
import { solanaReads } from "./solana";

/** Repeat visits within a minute share one read, which spares the public nodes. Memory only. */
const FRESH_MS = 60_000;
const MAX_CACHED = 5000;
const cache = new Map<string, { at: number; section: Promise<Section> }>();

function cached(key: string, read: () => Promise<Section>): Promise<Section> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < FRESH_MS) return hit.section;
  for (const [k, v] of cache) {
    if (now - v.at < FRESH_MS && cache.size < MAX_CACHED) break;
    cache.delete(k);
  }
  const section = read();
  const entry = { at: now, section };
  // Re-inserting keeps the map ordered oldest first.
  cache.delete(key);
  cache.set(key, entry);
  section.catch(() => {
    if (cache.get(key) === entry) cache.delete(key);
  });
  return section;
}

function readsFor(wallet: WalletRef, tokens: CustomToken[]) {
  if (wallet.kind === "solana") {
    return solanaReads(
      wallet.address,
      new Map(tokens.filter((t) => t.chain === "solana").map((t) => [t.address, t.symbol])),
    );
  }
  const custom: Partial<Record<ChainId, string[]>> = {};
  for (const t of tokens) (custom[t.chain] ??= []).push(t.address);
  return evmReads(wallet.address, custom);
}

const reason = (error: unknown) => (error instanceof Error ? error.message.split("\n")[0] : String(error));

/** Reads wallets from chain. Nothing about them is stored or logged. */
export async function readWallets(wallets: WalletRef[], tokens: CustomToken[]): Promise<Reading> {
  const problems: Reading["problems"] = [];
  const tokenKey = tokens.map((t) => `${t.chain}:${t.address}:${t.symbol}`).sort().join();
  const data: { wallet: WalletRef; sections: Section[] }[] = [];

  for (const wallet of wallets) {
    const sections: Section[] = [];
    await Promise.all(
      Object.entries(readsFor(wallet, tokens)).map(async ([what, read]) => {
        try {
          sections.push(await cached(`${wallet.address}|${what}|${tokenKey}`, read));
        } catch (error) {
          console.error(`[crystal] ${what}: ${reason(error).replaceAll(wallet.address, "<wallet>")}`);
          problems.push({ walletId: wallet.id, what });
        }
      }),
    );
    // Cached sections are shared between requests, so work on a copy.
    data.push({ wallet, sections: structuredClone(sections) });
  }

  const legs = data
    .flatMap((d) => d.sections)
    .flatMap((s) => s.positions)
    .flatMap((p) => [...p.legs, ...(p.fees ?? [])]);
  try {
    const { prices, symbols } = await fetchPrices(legs.map((l) => l.priceId));
    // Give unverified tokens the name the price service knows them by.
    for (const leg of legs) {
      if (leg.unverified && symbols[leg.priceId]) leg.symbol = symbols[leg.priceId].toUpperCase();
    }
    const portfolio = buildPortfolio(data, prices);
    problems.push(...portfolio.unpriced.map((s) => ({ walletId: null, what: `No price for ${s}` })));
    return { portfolio, problems };
  } catch (error) {
    console.error(`[crystal] Prices: ${reason(error)}`);
    return { portfolio: null, problems: [...problems, { walletId: null, what: "Prices" }] };
  }
}
