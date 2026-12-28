const usdWhole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const usdCents = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const usdShort = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const minus = (s: string) => s.replace("-", "−");

export const fmtUsd = (n: number) => minus((Math.abs(n) >= 1000 ? usdWhole : usdCents).format(n));
export const fmtUsdShort = (n: number) => minus(usdShort.format(n));
export const fmtPct = (n: number) => minus(`${Number(n.toFixed(1))}%`);
/** Takes a fraction. Two decimals, since interest rates differ by hundredths. */
export const fmtRate = (n: number) => minus(`${(n * 100).toFixed(2)}%`);
export const fmtBtc = (n: number) => minus(n.toLocaleString("en-US", { maximumFractionDigits: n >= 1 ? 4 : 5 }));

export function fmtAmount(n: number): string {
  const abs = Math.abs(n);
  if (abs === 0) return "0";
  if (abs < 0.000001) return "<0.000001";
  if (abs >= 1_000_000) return minus(n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 }));
  return minus(n.toLocaleString("en-US", { maximumFractionDigits: abs >= 1000 ? 2 : abs >= 1 ? 4 : 6 }));
}

export const fmtPrice = (n: number) =>
  minus(
    n.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 1 ? 2 : 6,
    }),
  );

export const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);
export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function fmtAgo(ts: number, now: number): string {
  const min = Math.floor((now - ts) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  if (min < 1440) return `${Math.floor(min / 60)}h ago`;
  return `${Math.floor(min / 1440)}d ago`;
}
