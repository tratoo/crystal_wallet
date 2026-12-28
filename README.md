# Crystal

Tracks Ethereum and Solana wallets, including loans and liquidity pools, and tells you when to buy or sell bitcoin to stay on your target share. It only needs public addresses. It never asks for keys and can't move funds.

## Run it

Needs Node 24 or later.

```bash
npm install
npm run build
npm start        # http://127.0.0.1:3000
```

Use `npm run dev` while changing code, `npm test` for the tests, and `npm run typecheck`.

Wallets are checked every five minutes **only while the server is running**. For alerts around the clock, run it on a machine that stays on. There is no login, so it listens on this computer only. Put it behind authentication before exposing it to a network.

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

If any read fails, the last good figures are shown and rebalance and loan alerts wait until a complete check succeeds. After half an hour of failures you get an alert about that instead.

## Settings

All optional environment variables:

- `ETHEREUM_RPC_URL`, `BASE_RPC_URL`, `ARBITRUM_RPC_URL`, `OPTIMISM_RPC_URL`, `POLYGON_RPC_URL`, `SOLANA_RPC_URL`: your own nodes. The default public ones are rate limited, Solana's especially.
- `NTFY_URL`: your own ntfy server instead of ntfy.sh.
- `CRYSTAL_DB`: database file. Default `data/crystal.db`, which git ignores.

## API

The web page uses these JSON routes, and an iPhone app can too: `GET /api/portfolio`, `POST /api/refresh`, `PUT /api/plan`, `GET /api/history?range=7d|1m|3m|1y&basis=recorded|past-prices`, `POST /api/wallets`, `DELETE /api/wallets/:id`, `POST /api/tokens`, `DELETE /api/tokens/:id`, `POST /api/test-alert`.
