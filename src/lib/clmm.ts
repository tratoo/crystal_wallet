/** Concentrated-liquidity maths shared by Uniswap v3, Orca Whirlpools and Raydium CLMM. */

export interface ClmmInput {
  liquidity: bigint;
  /** sqrt(token1/token0) in raw units, already divided by 2^96 or 2^64. */
  sqrtPrice: number;
  tickLower: number;
  tickUpper: number;
  decimals0: number;
  decimals1: number;
}

const sqrtAtTick = (tick: number) => Math.pow(1.0001, tick / 2);

export function clmmPosition(p: ClmmInput) {
  const L = Number(p.liquidity);
  const lo = sqrtAtTick(p.tickLower);
  const hi = sqrtAtTick(p.tickUpper);
  const s = Math.min(Math.max(p.sqrtPrice, lo), hi);
  const amount0 = (L * (hi - s)) / (s * hi) / 10 ** p.decimals0;
  const amount1 = (L * (s - lo)) / 10 ** p.decimals1;
  const scale = 10 ** (p.decimals0 - p.decimals1);
  return {
    amount0,
    amount1,
    range: {
      inRange: p.sqrtPrice >= lo && p.sqrtPrice < hi,
      lower: lo * lo * scale,
      upper: hi * hi * scale,
      current: p.sqrtPrice * p.sqrtPrice * scale,
    },
  };
}
