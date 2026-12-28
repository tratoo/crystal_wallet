import { PublicKey } from "@solana/web3.js";
import { clmmPosition } from "../clmm";
import { familyOfSymbol } from "../families";
import type { RawLeg, RawPosition, Section } from "../types";

const TOKEN_PROGRAMS = [
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
];
const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
const KAMINO_LEND = "KLend2g3cP87fffoy8q1mQqGKjrxjC8boSyAYavgmjD";
const NATIVE_SOL = { symbol: "SOL", priceId: "coingecko:solana", family: "SOL" as const };

/** Tokens identified by mint. Anything else held is shown but treated as unverified. */
export const KNOWN_MINTS: Record<string, string> = {
  So11111111111111111111111111111111111111112: "SOL",
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: "cbBTC",
  "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh": "WBTC",
  zBTCug3er3tLyffELcvDNrKkCymbPWysGcWihESYfLg: "zBTC",
  "6DNSN2BJsaPFdFFc1zP37kkeNe4Usc1Sqkzr9C9vPWcU": "tBTC",
  LBTCgU4b3wsFKsPwBn1rRZDx5DoFutM6RPiEt1TPDsY: "LBTC",
  "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs": "WETH",
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: "JitoSOL",
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: "mSOL",
  bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1: "bSOL",
  jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v: "JupSOL",
  vSoLxydx6akxyMD9XEcPvGYNGq6Nn66oqVb3UkGkei7: "vSOL",
  "5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm": "INF",
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: "USDC",
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: "USDT",
  "2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo": "PYUSD",
  USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA: "USDS",
  "2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH": "USDG",
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: "JUP",
  "27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4": "JLP",
};

// Position accounts sit at an address derived from the position's NFT, with the
// same seed in both programs. Offsets follow each program's published layout.
const POOL_PROGRAMS = [
  {
    protocol: "Orca",
    program: "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
    position: { pool: 8, liquidity: 72, tickLower: 88, tickUpper: 92, owed0: 112, owed1: 136 },
    pool: { mint0: 101, mint1: 181, sqrtPrice: 65 },
  },
  {
    protocol: "Raydium",
    program: "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
    position: { pool: 41, liquidity: 81, tickLower: 73, tickUpper: 77, owed0: 129, owed1: 137 },
    pool: { mint0: 73, mint1: 105, sqrtPrice: 253 },
  },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The public node throttles hard, so calls run one at a time and back off when told to. */
let queue: Promise<unknown> = Promise.resolve();
function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const call = queue.then(async () => {
    const url = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(30_000),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < 5) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      if (!res.ok) throw new Error(`Solana node answered ${res.status}`);
      const json = (await res.json()) as { result: T; error?: { message: string } };
      if (json.error) throw new Error(`Solana node: ${json.error.message}`);
      return json.result;
    }
  });
  queue = call.catch(() => {});
  return call;
}

type Encoded = { data: [string, string]; owner: string } | null;

async function getAccounts(addresses: string[]): Promise<(Buffer | null)[]> {
  const out: (Buffer | null)[] = [];
  for (let i = 0; i < addresses.length; i += 100) {
    const { value } = await rpc<{ value: Encoded[] }>("getMultipleAccounts", [
      addresses.slice(i, i + 100),
      { encoding: "base64" },
    ]);
    out.push(...value.map((a) => (a ? Buffer.from(a.data[0], "base64") : null)));
  }
  return out;
}

const legOf = (mint: string, amount: number): RawLeg => {
  const symbol = KNOWN_MINTS[mint];
  return {
    priceId: `solana:${mint}`,
    symbol: symbol ?? `${mint.slice(0, 4)}…${mint.slice(-4)}`,
    amount,
    family: symbol ? familyOfSymbol(symbol) : "OTHER",
    ...(symbol ? {} : { unverified: true }),
  };
};

interface TokenBalance {
  mint: string;
  amount: number;
  isNft: boolean;
}

async function tokenBalances(owner: string): Promise<TokenBalance[]> {
  const byMint = new Map<string, TokenBalance>();
  for (const programId of TOKEN_PROGRAMS) {
    const { value } = await rpc<{
      value: {
        account: {
          data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } };
        };
      }[];
    }>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed" }]);
    for (const { account } of value) {
      const { mint, tokenAmount } = account.data.parsed.info;
      const amount = Number(tokenAmount.amount) / 10 ** tokenAmount.decimals;
      if (!amount) continue;
      const existing = byMint.get(mint);
      if (existing) existing.amount += amount;
      else byMint.set(mint, { mint, amount, isNft: tokenAmount.decimals === 0 && tokenAmount.amount === "1" });
    }
  }
  return [...byMint.values()];
}

async function readBalances(owner: string, custom: Map<string, string>): Promise<Section> {
  const { value: lamports } = await rpc<{ value: number }>("getBalance", [owner]);
  const legs = (await tokenBalances(owner))
    .filter((t) => !t.isNft)
    .map((t) => {
      const leg = legOf(t.mint, t.amount);
      const symbol = custom.get(t.mint);
      return symbol ? { ...leg, symbol, family: familyOfSymbol(symbol), unverified: undefined } : leg;
    });
  if (lamports) legs.unshift({ ...NATIVE_SOL, amount: lamports / 1e9 });
  return {
    positions: legs.map((leg) => ({
      id: `solana:wallet:${leg.priceId}`,
      kind: "wallet",
      protocol: "Wallet",
      chain: "solana",
      legs: [leg],
    })),
    loans: [],
  };
}

async function readStake(owner: string): Promise<Section> {
  const accounts = await rpc<{ pubkey: string; account: { lamports: number } }[]>("getProgramAccounts", [
    STAKE_PROGRAM,
    // Offset 44 is the withdraw authority: whoever can take the money out.
    { encoding: "base64", dataSlice: { offset: 0, length: 0 }, filters: [{ memcmp: { offset: 44, bytes: owner } }] },
  ]);
  const lamports = accounts.reduce((t, a) => t + a.account.lamports, 0);
  if (!lamports) return { positions: [], loans: [] };
  return {
    positions: [
      {
        id: `solana:stake:${owner}`,
        kind: "staked",
        protocol: "Native stake",
        chain: "solana",
        legs: [{ ...NATIVE_SOL, amount: lamports / 1e9 }],
      },
    ],
    loans: [],
  };
}

interface KaminoToken {
  reserve: string;
  tokenMint: string;
  tokenName: string;
  tokenAmount: string;
  tokenPrice: number;
}
interface KaminoReserve {
  reserve: string;
  supplyApy: string;
  borrowApy: string;
}
interface KaminoLoan {
  marketId: string;
  loanInfo: {
    collateral: { deposits: KaminoToken[] };
    debt: { borrows: KaminoToken[] };
    currentLtv: number;
    liquidationLtv: number;
  };
}

async function kamino<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.kamino.finance/${path}`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Kamino answered ${res.status}`);
  return res.json() as Promise<T>;
}

async function readKamino(owner: string): Promise<Section> {
  const found = await rpc<{ pubkey: string; account: { data: [string, string] } }[]>("getProgramAccounts", [
    KAMINO_LEND,
    {
      encoding: "base64",
      dataSlice: { offset: 96, length: 8 * 136 },
      filters: [{ dataSize: 3344 }, { memcmp: { offset: 64, bytes: owner } }],
    },
  ]);
  // Closed loans stay on chain with every deposit slot at zero.
  const open = found.filter(({ account }) => {
    const data = Buffer.from(account.data[0], "base64");
    return Array.from({ length: 8 }, (_, i) => data.readBigUInt64LE(i * 136 + 32)).some((v) => v > 0n);
  });
  const section: Section = { positions: [], loans: [] };
  const markets = new Map<string, Map<string, KaminoReserve>>();
  for (const { pubkey } of open) {
    const { loanInfo, marketId } = await kamino<KaminoLoan>(`klend/loans/${pubkey}`);
    let reserves = markets.get(marketId);
    if (!reserves) {
      const list = await kamino<KaminoReserve[]>(`kamino-market/${marketId}/reserves/metrics`);
      reserves = new Map(list.map((r) => [r.reserve, r]));
      markets.set(marketId, reserves);
    }
    const loanId = `solana:kamino:${pubkey}`;
    const add = (kind: "supplied" | "borrowed", tokens: KaminoToken[]) => {
      for (const t of tokens) {
        const rates = reserves.get(t.reserve);
        section.positions.push({
          id: `${loanId}:${kind}:${t.tokenMint}`,
          kind,
          protocol: "Kamino",
          chain: "solana",
          loanId,
          apy: rates && Number(kind === "supplied" ? rates.supplyApy : rates.borrowApy),
          legs: [
            {
              priceId: `solana:${t.tokenMint}`,
              symbol: t.tokenName,
              amount: Number(t.tokenAmount),
              family: familyOfSymbol(t.tokenName),
              fallbackPrice: t.tokenPrice,
            },
          ],
        });
      }
    };
    add("supplied", loanInfo.collateral.deposits);
    add("borrowed", loanInfo.debt.borrows);
    section.loans.push({
      id: loanId,
      protocol: "Kamino",
      chain: "solana",
      health: loanInfo.currentLtv > 0 ? loanInfo.liquidationLtv / loanInfo.currentLtv : null,
    });
  }
  return section;
}

const readU128 = (b: Buffer, at: number) => b.readBigUInt64LE(at) + (b.readBigUInt64LE(at + 8) << 64n);
const readKey = (b: Buffer, at: number) => new PublicKey(b.subarray(at, at + 32)).toBase58();

async function readPools(owner: string): Promise<Section> {
  const nfts = (await tokenBalances(owner)).filter((t) => t.isNft).map((t) => t.mint);
  if (nfts.length > 1000) throw new Error(`${nfts.length} NFTs is more than this app searches for pool positions`);
  const positions: RawPosition[] = [];
  for (const spec of POOL_PROGRAMS) {
    const program = new PublicKey(spec.program);
    const addresses = await Promise.all(
      nfts.map(async (mint) => {
        const seeds = [Buffer.from("position"), new PublicKey(mint).toBytes()];
        return (await PublicKey.findProgramAddress(seeds, program))[0].toBase58();
      }),
    );
    const open = (await getAccounts(addresses)).flatMap((data, i) => {
      if (!data) return [];
      const at = spec.position;
      const p = {
        address: addresses[i],
        pool: readKey(data, at.pool),
        liquidity: readU128(data, at.liquidity),
        tickLower: data.readInt32LE(at.tickLower),
        tickUpper: data.readInt32LE(at.tickUpper),
        owed: [data.readBigUInt64LE(at.owed0), data.readBigUInt64LE(at.owed1)],
      };
      return p.liquidity > 0n || p.owed.some((o) => o > 0n) ? [p] : [];
    });
    if (!open.length) continue;

    const poolIds = [...new Set(open.map((p) => p.pool))];
    const pools = new Map(
      (await getAccounts(poolIds)).map((data, i) => {
        if (!data) throw new Error(`${spec.protocol} pool ${poolIds[i]} not found`);
        return [
          poolIds[i],
          {
            mint0: readKey(data, spec.pool.mint0),
            mint1: readKey(data, spec.pool.mint1),
            sqrtPrice: Number(readU128(data, spec.pool.sqrtPrice)) / 2 ** 64,
          },
        ];
      }),
    );
    const mints = [...new Set([...pools.values()].flatMap((p) => [p.mint0, p.mint1]))];
    const decimals = new Map(
      (await getAccounts(mints)).map((data, i) => {
        if (!data) throw new Error(`Token ${mints[i]} not found`);
        return [mints[i], data.readUInt8(44)];
      }),
    );
    for (const p of open) {
      const pool = pools.get(p.pool)!;
      const decimals0 = decimals.get(pool.mint0)!;
      const decimals1 = decimals.get(pool.mint1)!;
      const { amount0, amount1, range } = clmmPosition({ ...p, sqrtPrice: pool.sqrtPrice, decimals0, decimals1 });
      positions.push({
        id: `solana:pool:${p.address}`,
        kind: "pool",
        protocol: spec.protocol,
        chain: "solana",
        legs: [legOf(pool.mint0, amount0), legOf(pool.mint1, amount1)],
        fees: [
          legOf(pool.mint0, Number(p.owed[0]) / 10 ** decimals0),
          legOf(pool.mint1, Number(p.owed[1]) / 10 ** decimals1),
        ],
        feesAreMinimum: true,
        range: p.liquidity > 0n ? range : undefined,
      });
    }
  }
  return { positions, loans: [] };
}

export function solanaReads(owner: string, custom: Map<string, string>): Record<string, () => Promise<Section>> {
  return {
    "Balances on solana": () => readBalances(owner, custom),
    "Staked SOL": () => readStake(owner),
    "Kamino loans": () => readKamino(owner),
    "Orca and Raydium pools": () => readPools(owner),
  };
}

export function isSolanaAddress(address: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return false;
  try {
    return new PublicKey(address).toBase58() === address;
  } catch {
    return false;
  }
}
