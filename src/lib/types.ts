export type ChainId = "ethereum" | "base" | "arbitrum" | "optimism" | "polygon" | "solana";
export type WalletKind = "evm" | "solana";
export type Family = "BTC" | "ETH" | "SOL" | "STABLE" | "OTHER";
export type PositionKind = "wallet" | "staked" | "supplied" | "borrowed" | "pool";

export interface Wallet {
  id: number;
  label: string;
  address: string;
  kind: WalletKind;
}

/** An amount of one token as read from chain, before pricing. */
export interface RawLeg {
  /** DefiLlama price id, e.g. "ethereum:0x…" or "coingecko:bitcoin". */
  priceId: string;
  symbol: string;
  amount: number;
  family: Family;
  /** Price reported by the protocol, used when DefiLlama has none. */
  fallbackPrice?: number;
  /** Unverified tokens (airdrops, spam) may be unpriced without that being an error. */
  unverified?: boolean;
}

export interface PoolRange {
  inRange: boolean;
  /** Prices are token1 per token0. */
  lower: number;
  upper: number;
  current: number;
}

export interface RawPosition {
  id: string;
  kind: PositionKind;
  protocol: string;
  chain: ChainId;
  legs: RawLeg[];
  /** Uncollected fees, already excluded from `legs`. */
  fees?: RawLeg[];
  /** True when `fees` is only what the protocol last checkpointed, i.e. a lower bound. */
  feesAreMinimum?: boolean;
  range?: PoolRange;
  loanId?: string;
  /** Yearly interest as a fraction (0.05 is 5%), compounding included. Loans only. */
  apy?: number;
}

export interface RawLoan {
  id: string;
  protocol: string;
  chain: ChainId;
  /** Below 1 the loan can be liquidated. Null when nothing is borrowed. */
  health: number | null;
}

/** Result of one independent read (say, Aave on Base). Fails or succeeds as a unit. */
export interface Section {
  positions: RawPosition[];
  loans: RawLoan[];
}

export interface Leg extends Omit<RawLeg, "fallbackPrice"> {
  price: number | null;
  usd: number;
}
export interface Position extends Omit<RawPosition, "legs" | "fees"> {
  walletId: number;
  legs: Leg[];
  fees: Leg[];
  /** Always positive; `kind === "borrowed"` counts against net worth. */
  usd: number;
}
export interface Loan extends RawLoan {
  walletId: number;
  collateralUsd: number;
  debtUsd: number;
}

export interface Holding {
  key: string;
  symbol: string;
  family: Family;
  /** Net of borrows. */
  amount: number;
  price: number | null;
  usd: number;
  priceId: string;
}

/** Interest at today's rates. Rates are fractions, dollars are per year and positive. */
export interface Interest {
  earnedRate: number | null;
  earnedUsd: number;
  paidRate: number | null;
  paidUsd: number;
}

export interface Portfolio {
  netWorth: number;
  btcPrice: number | null;
  /** Net USD exposure per family: assets minus debts. */
  exposure: Record<Family, number>;
  spot: Partial<Record<Family, number>>;
  byKind: Record<PositionKind, number>;
  /** Sitting in wallets, tradeable without unwinding a position. */
  liquid: { btc: number; stable: number };
  uncollectedFees: number;
  interest: Interest;
  holdings: Holding[];
  positions: Position[];
  loans: Loan[];
  perWallet: Record<number, number>;
  /** Verified tokens we could not price. Non-empty means the totals are wrong. */
  unpriced: string[];
}

export interface Plan {
  /** False until the user saves a plan; no rebalance alerts are shown before that. */
  active: boolean;
  targetPct: number;
  bandPct: number;
  minTradeUsd: number;
  minHealth: number;
}

export interface Alert {
  id: number;
  ts: number;
  kind: "rebalance" | "health" | "range" | "monitor";
  title: string;
  message: string;
}

export interface CustomToken {
  chain: ChainId;
  address: string;
  symbol: string;
}

/** What the server needs to know about a wallet. Its name stays in the browser. */
export type WalletRef = Omit<Wallet, "label">;

export interface ReadProblem {
  /** Null when it affects every wallet. */
  walletId: number | null;
  what: string;
}

export interface Reading {
  /** Null when nothing could be priced. Incomplete if there are problems. */
  portfolio: Portfolio | null;
  problems: ReadProblem[];
}

export interface HistoryPoint {
  ts: number;
  value: number;
}

export interface PhoneStatus {
  /** Whether this server offers phone alerts at all. */
  enabled: boolean;
  /** Address of the notification service it uses. */
  ntfy: string;
  watching: boolean;
  lastOk: number | null;
  failing: boolean;
}
