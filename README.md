# Crystal Wallet

Tracks Ethereum and Solana wallets, including loans and liquidity pools, and tells you when to buy or sell bitcoin to stay on your target share. It only needs public addresses. It never asks for keys and can't move funds.

## Run it

Needs Node 24 or later.

```bash
npm install
npm run build
npm start        # http://127.0.0.1:3000
```

Use `npm run dev` while changing code, `npm test` for the tests, and `npm run typecheck`.

## Where your data lives

Wallets, plan, alerts, history and the average price you paid are saved in your browser's local storage. The server reads the blockchain for the addresses the page sends, answers, and stores nothing, so there is no login. It does keep blockchain reads in memory for a minute or so to go easy on the public nodes.

- Wallets are checked every five minutes **while the page is open**.
- Browsers don't share storage, and clearing site data deletes it. Use **Save backup** and **Restore backup** under Wallets to move or keep your data.
- The server and the services below can see the addresses while they're being read.

## Host it

It runs on any Node host, with no database or disk:

- Build: `npm ci --include=dev && npm run build`
- Start: `npx next start -H 0.0.0.0` (`npm start` only accepts connections from the same machine)

Each visitor is limited to 60 lookups a minute, and everyone together to 600.

## What it reads

| | Networks | Source |
|---|---|---|
| Token balances | Ethereum, Base, Arbitrum, Optimism, Polygon | A list of common tokens, plus any you add |
| Token balances, native stake | Solana | All tokens |
| Loans | Aave v3, Spark (Ethereum), Kamino | Contracts; Kamino's API |
| Pools | Uniswap v3, Orca Whirlpools, Raydium CLMM | Contracts |
| Prices | | DefiLlama |

Not read: Morpho, Compound, Uniswap v2 and v4, Aerodrome, pool positions staked in a farm or held by a vault, and native Bitcoin addresses.

## How it decides

Bitcoin's share is all bitcoin (wrapped, lent, in pools, minus borrowed) divided by net worth. When the share leaves `target ± drift`, the trade is `target × net worth − bitcoin held`, assuming you swap against stablecoins.

If any read fails, the last good figures are shown and alerts wait until a complete check succeeds.

## Sell levels

A guide to selling in steps as bitcoin gets expensive, separate from your target share. It never triggers an alert.

The risk score runs from 0 to 1. It ranks MVRV, MVRV Z-score, supply in profit, the Puell multiple, and price over its 200-day and 200-week averages against their own past, then blends in the Fear & Greed index and price over its long-term trend (15% each). Each day only uses data up to that day. The formula and the sell ladder come from [Bitcoin On-Chain Crystal Ball](https://github.com/pamplona1501/bitcoin_crystal_ball).

Enter the average price you paid for your bitcoin to see your gain now and the profit at each level. It stays in your browser. Crystal Wallet can't work it out itself, because a transfer into a wallet doesn't say what the bitcoin cost.

The page also shows how selling at these levels compared with holding in past cycles. There have only been a few, so treat it as context and not a forecast.

Data: [Explore21](https://charts.explore21.com) (CC BY 4.0) and [Alternative.me](https://alternative.me/crypto/fear-and-greed-index/), refreshed every six hours.

## Settings

All optional environment variables:

- `ETHEREUM_RPC_URL`, `BASE_RPC_URL`, `ARBITRUM_RPC_URL`, `OPTIMISM_RPC_URL`, `POLYGON_RPC_URL`, `SOLANA_RPC_URL`: your own nodes. The default public ones are rate limited, Solana's especially.

## API

The page uses these JSON routes, and an iPhone app can too. All are `POST` and none keep anything.

- `/api/portfolio`: `{ wallets: [{ id, address, kind }], tokens }` to balances, loans, pools and any problems
- `/api/history`: `{ range, netWorth, holdings }` to what those holdings were worth in the past
- `/api/resolve`: `{ address }` to a checked address, from an address or `.eth` name
- `/api/risk`: no input, to the risk score's history, sell levels and past cycles
- `/api/token`: `{ chain, address }` to a token's symbol
