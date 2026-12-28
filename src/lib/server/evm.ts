import {
  createPublicClient,
  erc20Abi,
  fallback,
  formatUnits,
  getAddress,
  http,
  maxUint128,
  parseAbi,
  type Address,
  type PublicClient,
} from "viem";
import { arbitrum, base, mainnet, optimism, polygon } from "viem/chains";
import { clmmPosition } from "../clmm";
import { familyOfSymbol } from "../families";
import type { ChainId, RawLeg, RawPosition, Section } from "../types";

export type EvmChain = Exclude<ChainId, "solana">;

interface ChainConfig {
  chain: typeof mainnet | typeof base | typeof arbitrum | typeof optimism | typeof polygon;
  rpc: string;
  native: { symbol: string; priceId: string };
  lending: { protocol: string; pool: Address }[];
  uniswapNft: Address;
  tokens: Address[];
}

const AAVE_L2 = "0x794a61358D6845594F94dc1DB02A252b5b4814aD";
const UNI_NFT = "0xC36442b4a4522E871399CD717aBDD847Ab11FE88";
const ETH = { symbol: "ETH", priceId: "coingecko:ethereum" };

// Public nodes can't list "every token this wallet holds", so balances are read
// for these plus whatever the user adds. Lending receipt tokens are left out on
// purpose: those balances are counted through the lending market itself.
export const EVM_CHAINS: Record<EvmChain, ChainConfig> = {
  ethereum: {
    chain: mainnet,
    rpc: "https://ethereum-rpc.publicnode.com",
    native: ETH,
    lending: [
      { protocol: "Aave", pool: "0x87870Bca3F3fD6335C3F4ce8392D69350B4fA4E2" },
      { protocol: "Spark", pool: "0xC13e21B648A5Ee794902342038FF3aDAB66BE987" },
    ],
    uniswapNft: UNI_NFT,
    tokens: [
      "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", // WBTC
      "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", // cbBTC
      "0x18084fbA666a33d37592fA2633fD49a74DD93a88", // tBTC
      "0x8236a87084f8B84306f72007F36F2618A5634494", // LBTC
      "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH
      "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", // stETH
      "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0", // wstETH
      "0xCd5fE23C85820F7B72D0926FC9b05b43E359b7ee", // weETH
      "0xae78736Cd615f374D3085123A210448E74Fc6393", // rETH
      "0xBe9895146f7AF43049ca1c1AE358B0541Ea49704", // cbETH
      "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // USDC
      "0xdAC17F958D2ee523a2206206994597C13D831ec7", // USDT
      "0x6B175474E89094C44Da98b954EedeAC495271d0F", // DAI
      "0xdC035D45d973E3EC169d2276DDab16f1e407384F", // USDS
      "0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD", // sUSDS
      "0x4c9EDD5852cd905f086C759E8383e09bff1E68B3", // USDe
      "0x9D39A5DE30e57443BfF2A8307A4256c8797A3497", // sUSDe
      "0x6c3ea9036406852006290770BEdFcAbA0e23A0e8", // PYUSD
      "0x514910771AF9Ca656af840dff83E8264EcF986CA", // LINK
      "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", // UNI
      "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", // AAVE
      "0x57e114B691Db790C35207b2e685D4A43181e6061", // ENA
      "0x5A98FcBEA516Cf06857215779Fd812CA3beF1B32", // LDO
    ],
  },
  base: {
    chain: base,
    rpc: "https://base-rpc.publicnode.com",
    native: ETH,
    lending: [{ protocol: "Aave", pool: "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5" }],
    uniswapNft: "0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1",
    tokens: [
      "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", // cbBTC
      "0x236aa50979D5f3De3Bd1Eeb40E81137F22ab794b", // tBTC
      "0xecAc9C5F704e954931349Da37F60E39f515c11c1", // LBTC
      "0x4200000000000000000000000000000000000006", // WETH
      "0xc1CBa3fCea344f92D9239c08C0568f6F2F0ee452", // wstETH
      "0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22", // cbETH
      "0x04C0599Ae5A44757c0af6F9eC3b93da8976c150A", // weETH
      "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC
      "0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA", // USDbC
      "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb", // DAI
      "0x820C137fa70C8691f0e44Dc420a5e53c168921Dc", // USDS
      "0x940181a94A35A4569E4529A3CDfB74e38FD98631", // AERO
    ],
  },
  arbitrum: {
    chain: arbitrum,
    rpc: "https://arbitrum-one-rpc.publicnode.com",
    native: ETH,
    lending: [{ protocol: "Aave", pool: AAVE_L2 }],
    uniswapNft: UNI_NFT,
    tokens: [
      "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f", // WBTC
      "0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf", // cbBTC
      "0x6c84a8f1c29108F47a79964b5Fe888D4f4D0dE40", // tBTC
      "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", // WETH
      "0x5979D7b546E38E414F7E9822514be443A4800529", // wstETH
      "0x35751007a407ca6FEFfE80b3cB397736D2cf4dbe", // weETH
      "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", // USDC
      "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8", // USDC.e
      "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", // USDT
      "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", // DAI
      "0x912CE59144191C1204E64559FE8253a0e49E6548", // ARB
      "0xf97f4df75117a78c1A5a0DBb814Af92458539FB4", // LINK
      "0xfc5A1A6EB076a2C7aD06eD22C90d7E710E35ad0a", // GMX
    ],
  },
  optimism: {
    chain: optimism,
    rpc: "https://optimism-rpc.publicnode.com",
    native: ETH,
    lending: [{ protocol: "Aave", pool: AAVE_L2 }],
    uniswapNft: UNI_NFT,
    tokens: [
      "0x68f180fcCe6836688e9084f035309E29Bf0A2095", // WBTC
      "0x4200000000000000000000000000000000000006", // WETH
      "0x1F32b1c2345538c0c6f582fCB022739c4A194Ebb", // wstETH
      "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", // USDC
      "0x7F5c764cBc14f9669B88837ca1490cCa17c31607", // USDC.e
      "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58", // USDT
      "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1", // DAI
      "0x4200000000000000000000000000000000000042", // OP
    ],
  },
  polygon: {
    chain: polygon,
    rpc: "https://polygon-bor-rpc.publicnode.com",
    native: { symbol: "POL", priceId: "coingecko:polygon-ecosystem-token" },
    lending: [{ protocol: "Aave", pool: AAVE_L2 }],
    uniswapNft: UNI_NFT,
    tokens: [
      "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6", // WBTC
      "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619", // WETH
      "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // USDC
      "0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174", // USDC.e
      "0xc2132D05D31c914a87C6611C10748AEb04B58e8F", // USDT
      "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063", // DAI
      "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", // WPOL
    ],
  },
};

const poolAbi = parseAbi([
  "function ADDRESSES_PROVIDER() view returns (address)",
  "function getPoolDataProvider() view returns (address)",
  "function getPriceOracle() view returns (address)",
  "function getAssetsPrices(address[]) view returns (uint256[])",
  "function getReservesList() view returns (address[])",
  "function getUserAccountData(address) view returns (uint256 collateral, uint256 debt, uint256 available, uint256 threshold, uint256 ltv, uint256 healthFactor)",
  "function getUserReserveData(address asset, address user) view returns (uint256 supplied, uint256 stableDebt, uint256 variableDebt, uint256, uint256, uint256, uint256, uint40, bool)",
  "function getReserveData(address asset) view returns (uint256, uint256, uint256, uint256, uint256, uint256 liquidityRate, uint256 variableBorrowRate, uint256, uint256, uint256, uint256, uint40)",
]);
const uniAbi = parseAbi([
  "function factory() view returns (address)",
  "function balanceOf(address) view returns (uint256)",
  "function tokenOfOwnerByIndex(address, uint256) view returns (uint256)",
  "function positions(uint256) view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256, uint256, uint128 owed0, uint128 owed1)",
  "function getPool(address, address, uint24) view returns (address)",
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick)",
  "struct CollectParams { uint256 tokenId; address recipient; uint128 amount0Max; uint128 amount1Max; }",
  "function collect(CollectParams params) payable returns (uint256 amount0, uint256 amount1)",
]);

const clients = new Map<EvmChain, PublicClient>();
export function evmClient(id: EvmChain): PublicClient {
  let client = clients.get(id);
  if (!client) {
    const cfg = EVM_CHAINS[id];
    const custom = process.env[`${id.toUpperCase()}_RPC_URL`];
    const urls = custom ? [custom, cfg.rpc] : [cfg.rpc];
    client = createPublicClient({
      chain: cfg.chain,
      transport: fallback(urls.map((u) => http(u, { timeout: 20_000, retryCount: 3, retryDelay: 400 }))),
    }) as PublicClient;
    clients.set(id, client);
  }
  return client;
}

interface Meta {
  symbol: string;
  decimals: number;
}
const metaCache = new Map<string, Meta>();

export async function tokenMeta(id: EvmChain, addresses: Address[]): Promise<Map<Address, Meta>> {
  const missing = [...new Set(addresses)].filter((a) => !metaCache.has(`${id}:${a}`));
  if (missing.length) {
    const results = await evmClient(id).multicall({
      allowFailure: true,
      contracts: missing.flatMap((address) => [
        { address, abi: erc20Abi, functionName: "symbol" } as const,
        { address, abi: erc20Abi, functionName: "decimals" } as const,
      ]),
    });
    missing.forEach((a, i) => {
      const decimals = results[i * 2 + 1];
      if (decimals.status !== "success") throw new Error(`Could not read token ${a}`);
      // A few old tokens return bytes32 symbols; the address is an adequate name for them.
      const symbol = results[i * 2];
      metaCache.set(`${id}:${a}`, {
        symbol: symbol.status === "success" ? String(symbol.result) : `${a.slice(0, 6)}…`,
        decimals: Number(decimals.result),
      });
    });
  }
  return new Map(addresses.map((a) => [a, metaCache.get(`${id}:${a}`)!]));
}

const legOf = (id: EvmChain, address: Address, meta: Meta, raw: bigint, trusted = true): RawLeg => ({
  priceId: `${id}:${address}`,
  symbol: meta.symbol.replace(/₮/g, "T"),
  amount: Number(formatUnits(raw, meta.decimals)),
  family: trusted ? familyOfSymbol(meta.symbol) : "OTHER",
  ...(trusted ? {} : { unverified: true }),
});

async function readBalances(id: EvmChain, owner: Address, extra: Address[]): Promise<Section> {
  const cfg = EVM_CHAINS[id];
  const client = evmClient(id);
  const tokens = [...new Set([...cfg.tokens, ...extra].map((a) => getAddress(a)))];
  const [native, balances] = await Promise.all([
    client.getBalance({ address: owner }),
    client.multicall({
      allowFailure: false,
      contracts: tokens.map((address) => ({ address, abi: erc20Abi, functionName: "balanceOf", args: [owner] }) as const),
    }),
  ]);
  const held = tokens.map((address, i) => ({ address, raw: balances[i] })).filter((t) => t.raw > 0n);
  const metas = await tokenMeta(id, held.map((t) => t.address));
  const legs = held.map((t) => legOf(id, t.address, metas.get(t.address)!, t.raw));
  if (native > 0n) {
    legs.unshift({
      ...cfg.native,
      amount: Number(formatUnits(native, 18)),
      family: familyOfSymbol(cfg.native.symbol),
    });
  }
  return {
    positions: legs.map((leg) => ({
      id: `${id}:wallet:${leg.priceId}`,
      kind: "wallet",
      protocol: "Wallet",
      chain: id,
      legs: [leg],
    })),
    loans: [],
  };
}

async function readLending(id: EvmChain, owner: Address, protocol: string, pool: Address): Promise<Section> {
  const client = evmClient(id);
  const [provider, reserves, account] = await client.multicall({
    allowFailure: false,
    contracts: [
      { address: pool, abi: poolAbi, functionName: "ADDRESSES_PROVIDER" },
      { address: pool, abi: poolAbi, functionName: "getReservesList" },
      { address: pool, abi: poolAbi, functionName: "getUserAccountData", args: [owner] },
    ],
  });
  const [dataProvider, oracle] = await client.multicall({
    allowFailure: false,
    contracts: [
      { address: provider, abi: poolAbi, functionName: "getPoolDataProvider" },
      { address: provider, abi: poolAbi, functionName: "getPriceOracle" },
    ],
  });
  const rows = await client.multicall({
    allowFailure: false,
    contracts: reserves.map(
      (asset) =>
        ({ address: dataProvider, abi: poolAbi, functionName: "getUserReserveData", args: [asset, owner] }) as const,
    ),
  });
  const used = reserves
    .map((asset, i) => ({ asset, supplied: rows[i][0], debt: rows[i][1] + rows[i][2] }))
    .filter((r) => r.supplied > 0n || r.debt > 0n);
  if (!used.length) return { positions: [], loans: [] };

  const metas = await tokenMeta(id, used.map((r) => r.asset));
  // The market's own prices, for assets too obscure for the price service.
  const oraclePrices = await client.readContract({
    address: oracle,
    abi: poolAbi,
    functionName: "getAssetsPrices",
    args: [used.map((r) => r.asset)],
  });
  const reserveData = await client.multicall({
    allowFailure: false,
    contracts: used.map(
      (r) => ({ address: dataProvider, abi: poolAbi, functionName: "getReserveData", args: [r.asset] }) as const,
    ),
  });
  // Rates are simple yearly ones scaled by 1e27, but interest compounds every second.
  const apy = (rate: bigint) => Math.expm1(Number(rate) / 1e27);
  const loanId = `${id}:${protocol}:${owner}`;
  const positions = used.flatMap((r, i) =>
    ([["supplied", r.supplied], ["borrowed", r.debt]] as const)
      .filter(([, raw]) => raw > 0n)
      .map(
        ([kind, raw]): RawPosition => ({
          id: `${loanId}:${kind}:${r.asset}`,
          kind,
          protocol,
          chain: id,
          loanId,
          apy: apy(reserveData[i][kind === "supplied" ? 5 : 6]),
          legs: [{ ...legOf(id, r.asset, metas.get(r.asset)!, raw), fallbackPrice: Number(oraclePrices[i]) / 1e8 }],
        }),
      ),
  );
  const health = account[1] > 0n ? Number(formatUnits(account[5], 18)) : null;
  return { positions, loans: [{ id: loanId, protocol, chain: id, health }] };
}

async function readUniswap(id: EvmChain, owner: Address, trusted: Set<string>): Promise<Section> {
  const client = evmClient(id);
  const nft = EVM_CHAINS[id].uniswapNft;
  const count = Number(
    await client.readContract({ address: nft, abi: uniAbi, functionName: "balanceOf", args: [owner] }),
  );
  if (!count) return { positions: [], loans: [] };
  if (count > 500) throw new Error(`${count} pool positions is more than this app reads`);
  const ids = await client.multicall({
    allowFailure: false,
    contracts: Array.from(
      { length: count },
      (_, i) =>
        ({ address: nft, abi: uniAbi, functionName: "tokenOfOwnerByIndex", args: [owner, BigInt(i)] }) as const,
    ),
  });
  const details = await client.multicall({
    allowFailure: false,
    contracts: ids.map((t) => ({ address: nft, abi: uniAbi, functionName: "positions", args: [t] }) as const),
  });
  const open = details
    .map((d, i) => ({
      tokenId: ids[i],
      token0: d[2],
      token1: d[3],
      fee: d[4],
      tickLower: d[5],
      tickUpper: d[6],
      liquidity: d[7],
      owed: d[10] + d[11],
    }))
    .filter((p) => p.liquidity > 0n || p.owed > 0n);
  if (!open.length) return { positions: [], loans: [] };

  const factory = await client.readContract({ address: nft, abi: uniAbi, functionName: "factory" });
  const pools = await client.multicall({
    allowFailure: false,
    contracts: open.map(
      (p) => ({ address: factory, abi: uniAbi, functionName: "getPool", args: [p.token0, p.token1, p.fee] }) as const,
    ),
  });
  const slots = await client.multicall({
    allowFailure: false,
    contracts: pools.map((address) => ({ address, abi: uniAbi, functionName: "slot0" }) as const),
  });
  const metas = await tokenMeta(id, open.flatMap((p) => [p.token0, p.token1]));

  const positions: RawPosition[] = [];
  for (const [i, p] of open.entries()) {
    // Asking the contract what collecting would pay out (nothing is sent) gives exact fees.
    const { result: fees } = await client.simulateContract({
      account: owner,
      address: nft,
      abi: uniAbi,
      functionName: "collect",
      args: [{ tokenId: p.tokenId, recipient: owner, amount0Max: maxUint128, amount1Max: maxUint128 }],
    });
    const m0 = metas.get(p.token0)!;
    const m1 = metas.get(p.token1)!;
    const { amount0, amount1, range } = clmmPosition({
      ...p,
      sqrtPrice: Number(slots[i][0]) / 2 ** 96,
      decimals0: m0.decimals,
      decimals1: m1.decimals,
    });
    const leg0 = legOf(id, p.token0, m0, 0n, trusted.has(p.token0.toLowerCase()));
    const leg1 = legOf(id, p.token1, m1, 0n, trusted.has(p.token1.toLowerCase()));
    positions.push({
      id: `${id}:uniswap:${p.tokenId}`,
      kind: "pool",
      protocol: "Uniswap v3",
      chain: id,
      legs: [{ ...leg0, amount: amount0 }, { ...leg1, amount: amount1 }],
      fees: [
        { ...leg0, amount: Number(formatUnits(fees[0], m0.decimals)) },
        { ...leg1, amount: Number(formatUnits(fees[1], m1.decimals)) },
      ],
      range: p.liquidity > 0n ? range : undefined,
    });
  }
  return { positions, loans: [] };
}

/** Independent reads for one address, keyed by a name shown to the user on failure. */
export function evmReads(address: string, custom: Partial<Record<ChainId, string[]>>) {
  const owner = getAddress(address);
  const reads: Record<string, () => Promise<Section>> = {};
  for (const id of Object.keys(EVM_CHAINS) as EvmChain[]) {
    const cfg = EVM_CHAINS[id];
    const extra = (custom[id] ?? []) as Address[];
    const trusted = new Set([...cfg.tokens, ...extra].map((a) => a.toLowerCase()));
    reads[`Balances on ${id}`] = () => readBalances(id, owner, extra);
    for (const l of cfg.lending) reads[`${l.protocol} on ${id}`] = () => readLending(id, owner, l.protocol, l.pool);
    reads[`Uniswap on ${id}`] = () => readUniswap(id, owner, trusted);
  }
  return reads;
}
