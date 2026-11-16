type NobitexStatsResponse = {
  status?: string;
  stats?: Record<
    string,
    {
      mark?: string;
      bestBuy?: string;
      bestSell?: string;
    }
  >;
};

type WallexMarketsResponse = {
  result?: {
    symbols?: Record<
      string,
      {
        stats?: {
          lastPrice?: string | number;
          bidPrice?: string | number;
          askPrice?: string | number;
        };
      }
    >;
  };
};

export type UsdtRialRate = {
  rateRial: number;
  rateToman: number;
  source: "nobitex" | "wallex" | "multi-source" | "cached-live" | "env";
  updatedAt: string;
};

const NOBITEX_URL =
  "https://apiv2.nobitex.ir/market/stats?srcCurrency=usdt&dstCurrency=rls";
const WALLEX_URL = "https://api.wallex.ir/v1/markets";

const CACHE_TTL_MS = 30_000;
const STALE_LIVE_MAX_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours max for cached live fallback

let cache:
  | {
      value: UsdtRialRate;
      expiresAt: number;
      fetchedAt: number;
    }
  | undefined;

function positiveNumber(value: unknown): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) && number > 100_000 ? number : undefined;
}

async function fetchNobitexRial(): Promise<number> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_500);
  try {
    const response = await fetch(NOBITEX_URL, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!response.ok) {
      throw new Error(`Nobitex HTTP ${response.status}`);
    }
    const data = (await response.json()) as NobitexStatsResponse;
    const market = data.stats?.["usdt-rls"];
    const bestBuy = positiveNumber(market?.bestBuy);
    const bestSell = positiveNumber(market?.bestSell);
    const rateRial =
      positiveNumber(market?.mark) ??
      (bestBuy && bestSell ? Math.round((bestBuy + bestSell) / 2) : undefined);

    if (!rateRial) {
      throw new Error("Nobitex returned no valid USDT/RLS rate");
    }
    return Math.round(rateRial);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWallexRial(): Promise<number> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6_500);
  try {
    const response = await fetch(WALLEX_URL, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (!response.ok) {
      throw new Error(`Wallex HTTP ${response.status}`);
    }
    const data = (await response.json()) as WallexMarketsResponse;
    const tmnStats = data.result?.symbols?.["USDTTMN"]?.stats;
    const lastTmn = positiveNumber(tmnStats?.lastPrice);
    if (!lastTmn) {
      throw new Error("Wallex returned no valid USDTTMN rate");
    }
    // Wallex USDTTMN is in Toman; multiply by 10 for Rial
    return Math.round(lastTmn * 10);
  } finally {
    clearTimeout(timeout);
  }
}

export async function getUsdtRialRate(
  fallbackRial = 0
): Promise<UsdtRialRate> {
  const now = Date.now();

  if (cache && cache.expiresAt > now) {
    return cache.value;
  }

  const [nobitexRes, wallexRes] = await Promise.allSettled([
    fetchNobitexRial(),
    fetchWallexRial()
  ]);

  const nobitexRial =
    nobitexRes.status === "fulfilled" ? nobitexRes.value : undefined;
  const wallexRial =
    wallexRes.status === "fulfilled" ? wallexRes.value : undefined;

  if (nobitexRial && wallexRial) {
    // Reject outlier if divergence > 8%, preferring Nobitex primary orderbook
    const diffRatio =
      Math.abs(nobitexRial - wallexRial) / Math.min(nobitexRial, wallexRial);
    const rateRial =
      diffRatio <= 0.08
        ? Math.round((nobitexRial + wallexRial) / 2)
        : nobitexRial;

    const value: UsdtRialRate = {
      rateRial,
      rateToman: Math.round(rateRial / 10),
      source: diffRatio <= 0.08 ? "multi-source" : "nobitex",
      updatedAt: new Date().toISOString()
    };
    cache = { value, expiresAt: now + CACHE_TTL_MS, fetchedAt: now };
    return value;
  }

  if (nobitexRial || wallexRial) {
    const rateRial = (nobitexRial ?? wallexRial)!;
    const value: UsdtRialRate = {
      rateRial,
      rateToman: Math.round(rateRial / 10),
      source: nobitexRial ? "nobitex" : "wallex",
      updatedAt: new Date().toISOString()
    };
    cache = { value, expiresAt: now + CACHE_TTL_MS, fetchedAt: now };
    return value;
  }

  // If live fetches failed transiently, prefer recent cached live rate over static env fallback
  if (cache && now - cache.fetchedAt <= STALE_LIVE_MAX_AGE_MS) {
    return {
      ...cache.value,
      source: "cached-live"
    };
  }

  if (fallbackRial > 0) {
    return {
      rateRial: Math.round(fallbackRial),
      rateToman: Math.round(fallbackRial / 10),
      source: "env",
      updatedAt: new Date().toISOString()
    };
  }

  throw new Error("All USDT/IRR rate sources failed and no cached rate is available.");
}
