export type ChartRange = "7d" | "30d" | "90d" | "1y";

export interface ChartPoint {
  jalaliDate: string;
  date: string;
  priceRial: number;
  closingRial: number;
  usdtRial: number;
  priceUsdt: number;
  volume: number;
}

export interface ChartAssetMeta {
  id: string;
  enName: string;
  faName: string;
  bourseSymbol: string | null;
  tsetmcInsCode: string | null;
  priceUsdt: number;
  lastPriceRial: number | null;
}

export interface ChartSummary {
  range: ChartRange;
  pointCount: number;
  startUsdt: number;
  currentUsdt: number;
  highUsdt: number;
  lowUsdt: number;
  usdtChangePct: number;
  startRial: number;
  currentRial: number;
  irrChangePct: number;
  usdtRateStartRial: number;
  usdtRateCurrentRial: number;
  usdtRateChangePct: number;
  firstJalaliDate: string;
  lastJalaliDate: string;
  firstDate: string;
  lastDate: string;
}

export interface AssetChartPayload {
  assetId: string;
  pair: string;
  enName: string;
  faName: string;
  l18: string;
  range: ChartRange;
  updatedAt: string;
  summary: ChartSummary;
  points: ChartPoint[];
}

interface ProxyHistoryResponse {
  insCode: string;
  l18: string;
  count: number;
  updatedAt: string;
  points: ChartPoint[];
}

const HISTORY_CACHE_TTL_MS = 5 * 60 * 1000;
const historyCache = new Map<string, { fetchedAt: number; data: ProxyHistoryResponse }>();

export function normalizeChartRange(raw: unknown): ChartRange {
  const value = typeof raw === "string" ? raw.toLowerCase().trim() : "30d";
  if (value === "7d" || value === "30d" || value === "90d" || value === "1y") {
    return value;
  }
  return "30d";
}

function rangeToTradingSessions(range: ChartRange): number {
  switch (range) {
    case "7d":
      return 7;
    case "30d":
      return 24;
    case "90d":
      return 66;
    case "1y":
      return 250;
  }
}

export async function getAssetChartData(
  asset: ChartAssetMeta,
  range: ChartRange,
  proxyBaseUrl: string,
  proxySecret: string
): Promise<AssetChartPayload> {
  if (!asset.tsetmcInsCode) {
    throw new Error(`Asset ${asset.id} has no TSETMC instrument code.`);
  }

  const base = proxyBaseUrl.trim().replace(/\/$/, "");
  if (!base) {
    throw new Error("TSETMC_PROXY_BASE_URL is not configured.");
  }

  const insCode = asset.tsetmcInsCode;
  const now = Date.now();
  let rawHistory: ProxyHistoryResponse | null = null;
  const cached = historyCache.get(insCode);
  if (cached && now - cached.fetchedAt < HISTORY_CACHE_TTL_MS) {
    rawHistory = cached.data;
  } else {
    const headers: Record<string, string> = { accept: "application/json" };
    if (proxySecret) {
      headers.Authorization = `Bearer ${proxySecret}`;
    }
    const resp = await fetch(`${base}/api/ClosingPrice/History/${insCode}`, {
      signal: AbortSignal.timeout(12_000),
      headers
    });
    if (!resp.ok) {
      if (cached) {
        rawHistory = cached.data;
      } else {
        throw new Error(`History proxy returned HTTP ${resp.status}`);
      }
    } else {
      rawHistory = (await resp.json()) as ProxyHistoryResponse;
      historyCache.set(insCode, { fetchedAt: now, data: rawHistory });
    }
  }

  const allPoints = Array.isArray(rawHistory.points) ? rawHistory.points : [];
  const limit = rangeToTradingSessions(range);
  const sliced = allPoints.slice(-limit);

  if (sliced.length === 0) {
    throw new Error(`No chart history available for ${asset.id}`);
  }

  const first = sliced[0];
  const last = sliced[sliced.length - 1];

  let highUsdt = first.priceUsdt;
  let lowUsdt = first.priceUsdt;
  for (const pt of sliced) {
    if (pt.priceUsdt > highUsdt) highUsdt = pt.priceUsdt;
    if (pt.priceUsdt < lowUsdt) lowUsdt = pt.priceUsdt;
  }

  const pct = (start: number, end: number) =>
    start > 0 ? Number((((end - start) / start) * 100).toFixed(2)) : 0;

  return {
    assetId: asset.id,
    pair: `${asset.id}/USDT`,
    enName: asset.enName,
    faName: asset.faName,
    l18: rawHistory.l18 || asset.id,
    range,
    updatedAt: rawHistory.updatedAt || new Date().toISOString(),
    summary: {
      range,
      pointCount: sliced.length,
      startUsdt: first.priceUsdt,
      currentUsdt: last.priceUsdt,
      highUsdt,
      lowUsdt,
      usdtChangePct: pct(first.priceUsdt, last.priceUsdt),
      startRial: first.priceRial,
      currentRial: last.priceRial,
      irrChangePct: pct(first.priceRial, last.priceRial),
      usdtRateStartRial: first.usdtRial,
      usdtRateCurrentRial: last.usdtRial,
      usdtRateChangePct: pct(first.usdtRial, last.usdtRial),
      firstJalaliDate: first.jalaliDate,
      lastJalaliDate: last.jalaliDate,
      firstDate: first.date,
      lastDate: last.date
    },
    points: sliced
  };
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatUsdt(v: number): string {
  if (v >= 1) return v.toFixed(4);
  if (v >= 0.01) return v.toFixed(5);
  return v.toFixed(6);
}

function formatSignedPct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function renderPrChartCardSvg(chart: AssetChartPayload): string {
  const W = 1200;
  const H = 675;
  const padL = 78;
  const padR = 64;
  const padT = 225;
  const padB = 118;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const pts = chart.points;
  const { summary } = chart;
  const isUp = summary.usdtChangePct >= 0;
  const accent = isUp ? "#10b981" : "#f43f5e";
  const accentSoft = isUp ? "rgba(16,185,129,0.22)" : "rgba(244,63,94,0.22)";
  const accentBg = isUp ? "rgba(16,185,129,0.14)" : "rgba(244,63,94,0.14)";
  const irrColor = summary.irrChangePct >= 0 ? "#34d399" : "#fb7185";

  const minVal = summary.lowUsdt;
  const maxVal = summary.highUsdt;
  const span = maxVal - minVal || maxVal * 0.05 || 0.0001;
  const yMin = minVal - span * 0.1;
  const yMax = maxVal + span * 0.1;
  const ySpan = yMax - yMin || 0.0001;

  const coords = pts.map((p, idx) => {
    const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
    const y = padT + plotH - ((p.priceUsdt - yMin) / ySpan) * plotH;
    return { x, y, pt: p };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : "";

  // Horizontal grid lines (4 levels)
  const gridLines: string[] = [];
  for (let i = 0; i <= 3; i++) {
    const ratio = i / 3;
    const y = padT + ratio * plotH;
    const val = yMax - ratio * ySpan;
    gridLines.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.12)" stroke-dasharray="4 6" />`,
      `<text x="${padL - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="13" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${formatUsdt(val)}</text>`
    );
  }

  // X-axis date ticks (up to 5 ticks)
  const xTicks: string[] = [];
  const tickCount = Math.min(5, coords.length);
  for (let i = 0; i < tickCount; i++) {
    const idx = tickCount === 1 ? 0 : Math.round((i / (tickCount - 1)) * (coords.length - 1));
    const c = coords[idx];
    xTicks.push(
      `<text x="${c.x.toFixed(1)}" y="${(padT + plotH + 28).toFixed(1)}" text-anchor="middle" fill="#94a3b8" font-size="13" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(c.pt.jalaliDate)}</text>`
    );
  }

  const lastCoord = coords[coords.length - 1];
  const rangeLabel = chart.range.toUpperCase();
  const tomanRate = Math.round(summary.usdtRateCurrentRial / 10).toLocaleString("en-US");
  const rialPrice = summary.currentRial.toLocaleString("en-US");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#070b14" />
      <stop offset="55%" stop-color="#0b1222" />
      <stop offset="100%" stop-color="#0f172a" />
    </linearGradient>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.34" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0.01" />
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="4" result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </defs>

  <!-- Background -->
  <rect width="${W}" height="${H}" fill="url(#bgGrad)" rx="24" />
  <rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="2" rx="23" />

  <!-- Top Header -->
  <g transform="translate(56, 48)">
    <!-- Brand pill -->
    <rect x="0" y="0" width="218" height="36" rx="18" fill="rgba(56,189,248,0.12)" stroke="rgba(56,189,248,0.35)" />
    <circle cx="20" cy="18" r="5.5" fill="#38bdf8" />
    <text x="36" y="23" fill="#e0f2fe" font-size="14" font-weight="700" font-family="system-ui, -apple-system, Segoe UI, sans-serif" letter-spacing="0.4">RWASTOCKS.ONLINE</text>

    <!-- Range pill -->
    <rect x="232" y="0" width="96" height="36" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)" />
    <text x="280" y="23" text-anchor="middle" fill="#cbd5e1" font-size="13" font-weight="700" font-family="ui-monospace, monospace">${rangeLabel} CHART</text>

    <!-- Main Pair Title -->
    <text x="0" y="88" fill="#f8fafc" font-size="42" font-weight="800" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${escapeXml(chart.assetId)} / USDT</text>
    <text x="0" y="118" fill="#94a3b8" font-size="18" font-weight="500" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${escapeXml(chart.enName)}  •  ${escapeXml(chart.l18)} / تتر</text>
  </g>

  <!-- Top Right Live Price + Comparison Metrics -->
  <g transform="translate(${W - 56}, 54)" text-anchor="end">
    <text x="0" y="18" fill="#94a3b8" font-size="14" font-weight="600" font-family="system-ui, sans-serif">LIVE USDT PRICE (${escapeXml(summary.lastJalaliDate)})</text>
    <text x="0" y="66" fill="#ffffff" font-size="44" font-weight="800" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${formatUsdt(summary.currentUsdt)} <tspan font-size="22" fill="#94a3b8">USDT</tspan></text>

    <!-- Return Badges -->
    <g transform="translate(0, 84)">
      <rect x="-152" y="0" width="152" height="34" rx="10" fill="${accentBg}" stroke="${accentSoft}" />
      <text x="-76" y="22" text-anchor="middle" fill="${accent}" font-size="15" font-weight="700" font-family="ui-monospace, monospace">USDT ${formatSignedPct(summary.usdtChangePct)}</text>

      <rect x="-320" y="0" width="156" height="34" rx="10" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.12)" />
      <text x="-242" y="22" text-anchor="middle" fill="${irrColor}" font-size="15" font-weight="700" font-family="ui-monospace, monospace">IRR ${formatSignedPct(summary.irrChangePct)}</text>
    </g>
  </g>

  <!-- Chart Container Box -->
  <rect x="44" y="198" width="${W - 88}" height="${plotH + 74}" rx="18" fill="rgba(15,23,42,0.72)" stroke="rgba(255,255,255,0.07)" />

  <!-- Gridlines & Y Labels -->
  ${gridLines.join("\n  ")}

  <!-- Area & Line -->
  <path d="${areaPath}" fill="url(#areaGrad)" />
  <path d="${linePath}" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round" filter="url(#glow)" />

  <!-- Current Point Dot -->
  ${
    lastCoord
      ? `<circle cx="${lastCoord.x.toFixed(1)}" cy="${lastCoord.y.toFixed(1)}" r="7" fill="${accent}" stroke="#0b1222" stroke-width="3" />`
      : ""
  }

  <!-- X-axis Dates -->
  ${xTicks.join("\n  ")}

  <!-- Bottom Attribution & Stats Bar -->
  <g transform="translate(56, ${H - 42})">
    <text x="0" y="0" fill="#cbd5e1" font-size="14" font-weight="600" font-family="ui-monospace, monospace">TSETMC: ${rialPrice} IRR   |   USDT: ${tomanRate} Toman   |   High: ${formatUsdt(summary.highUsdt)}   |   Low: ${formatUsdt(summary.lowUsdt)}</text>
    <text x="${W - 112}" y="0" text-anchor="end" fill="#38bdf8" font-size="14" font-weight="700" font-family="system-ui, sans-serif">Source: https://rwastocks.online</text>
  </g>
</svg>`;
}
