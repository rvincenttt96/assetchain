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
  const boxX = 48;
  const boxY = 196;
  const boxW = W - 96;
  const boxH = 382;

  const padL = boxX + 28;
  const padR = boxX + boxW - 108; // right Y-axis gutter (TradingView style)
  const padT = boxY + 34;
  const padB = boxY + boxH - 44;
  const plotW = padR - padL;
  const plotH = padB - padT;

  const pts = chart.points;
  const { summary } = chart;
  const isUp = summary.usdtChangePct >= 0;
  const accent = isUp ? "#10b981" : "#f43f5e";
  const accentBg = isUp ? "rgba(16,185,129,0.14)" : "rgba(244,63,94,0.14)";
  const accentBorder = isUp ? "rgba(16,185,129,0.38)" : "rgba(244,63,94,0.38)";
  const irrColor = summary.irrChangePct >= 0 ? "#34d399" : "#fb7185";

  const minVal = summary.lowUsdt;
  const maxVal = summary.highUsdt;
  const span = maxVal - minVal || maxVal * 0.05 || 0.0001;
  const yMin = minVal - span * 0.14;
  const yMax = maxVal + span * 0.14;
  const ySpan = yMax - yMin || 0.0001;

  const coords = pts.map((p, idx) => {
    const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
    const y = padT + plotH - ((p.priceUsdt - yMin) / ySpan) * plotH;
    return { x, y, pt: p };
  });

  // Find exact high & low points for clean callout markers
  let hiCoord = coords[0];
  let loCoord = coords[0];
  for (const c of coords) {
    if (c.pt.priceUsdt > hiCoord.pt.priceUsdt) hiCoord = c;
    if (c.pt.priceUsdt < loCoord.pt.priceUsdt) loCoord = c;
  }

  // Smooth monotone-like cubic Bezier path (gentle tension so it stays true to data)
  const buildSmoothPath = (list: typeof coords): string => {
    if (list.length === 0) return "";
    if (list.length === 1) return `M ${list[0].x.toFixed(1)} ${list[0].y.toFixed(1)}`;
    let d = `M ${list[0].x.toFixed(1)} ${list[0].y.toFixed(1)}`;
    for (let i = 0; i < list.length - 1; i++) {
      const p0 = list[Math.max(0, i - 1)];
      const p1 = list[i];
      const p2 = list[i + 1];
      const p3 = list[Math.min(list.length - 1, i + 2)];
      const tension = 0.18;
      const cp1x = p1.x + (p2.x - p0.x) * tension;
      const cp1y = Math.max(padT, Math.min(padB, p1.y + (p2.y - p0.y) * tension));
      const cp2x = p2.x - (p3.x - p1.x) * tension;
      const cp2y = Math.max(padT, Math.min(padB, p2.y - (p3.y - p1.y) * tension));
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  };

  const linePath = buildSmoothPath(coords);
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${padB.toFixed(1)} L ${coords[0].x.toFixed(1)} ${padB.toFixed(1)} Z`
      : "";

  // Horizontal gridlines + Right-side Y-axis labels (TradingView style, strictly inside box)
  const gridLines: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const ratio = i / 4;
    const y = padT + ratio * plotH;
    const val = yMax - ratio * ySpan;
    gridLines.push(
      `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.09)" stroke-width="1" />`,
      `<text x="${padR + 12}" y="${(y + 4).toFixed(1)}" text-anchor="start" fill="#64748b" font-size="12.5" font-weight="600" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${formatUsdt(val)}</text>`
    );
  }

  // Vertical gridlines + X-axis date ticks (up to 6 ticks)
  const xTicks: string[] = [];
  const tickCount = Math.min(6, coords.length);
  for (let i = 0; i < tickCount; i++) {
    const idx = tickCount === 1 ? 0 : Math.round((i / (tickCount - 1)) * (coords.length - 1));
    const c = coords[idx];
    const anchor = i === 0 ? "start" : i === tickCount - 1 ? "end" : "middle";
    xTicks.push(
      `<line x1="${c.x.toFixed(1)}" y1="${padT}" x2="${c.x.toFixed(1)}" y2="${padB}" stroke="rgba(148,163,184,0.06)" stroke-width="1" />`,
      `<text x="${c.x.toFixed(1)}" y="${(padB + 26).toFixed(1)}" text-anchor="${anchor}" fill="#64748b" font-size="12.5" font-weight="600" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${escapeXml(c.pt.jalaliDate)}</text>`
    );
  }

  const lastCoord = coords[coords.length - 1];
  const rangeLabel = chart.range.toUpperCase();
  const tomanRate = Math.round(summary.usdtRateCurrentRial / 10).toLocaleString("en-US");
  const rialPrice = summary.currentRial.toLocaleString("en-US");

  const hiLabelX = Math.max(padL + 58, Math.min(padR - 58, hiCoord.x));
  const loLabelX = Math.max(padL + 58, Math.min(padR - 58, loCoord.x));

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#060911" />
      <stop offset="60%" stop-color="#0b1120" />
      <stop offset="100%" stop-color="#0d1629" />
    </linearGradient>
    <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${accent}" stop-opacity="0.24" />
      <stop offset="85%" stop-color="${accent}" stop-opacity="0.02" />
      <stop offset="100%" stop-color="${accent}" stop-opacity="0" />
    </linearGradient>
  </defs>

  <!-- Outer Card -->
  <rect width="${W}" height="${H}" fill="url(#bgGrad)" rx="22" />
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="2" rx="21" />

  <!-- Subtle top accent line -->
  <rect x="48" y="0" width="220" height="3" rx="1.5" fill="${accent}" opacity="0.85" />

  <!-- Top Left: Brand + Pair -->
  <g transform="translate(52, 42)">
    <!-- Geometric Brand Mark -->
    <rect x="0" y="0" width="32" height="32" rx="9" fill="rgba(56,189,248,0.14)" stroke="rgba(56,189,248,0.4)" />
    <path d="M9 22 L14 14 L18 18 L23 10" fill="none" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    <text x="44" y="21" fill="#e2e8f0" font-size="14" font-weight="800" font-family="system-ui, -apple-system, Segoe UI, sans-serif" letter-spacing="1.2">RWASTOCKS.ONLINE</text>

    <!-- Range Badge -->
    <rect x="228" y="3" width="84" height="26" rx="13" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.12)" />
    <text x="270" y="20" text-anchor="middle" fill="#cbd5e1" font-size="12" font-weight="700" font-family="ui-monospace, monospace">${rangeLabel} · LIVE</text>

    <!-- Main Pair Title -->
    <text x="0" y="86" fill="#ffffff" font-size="44" font-weight="900" font-family="system-ui, -apple-system, Segoe UI, sans-serif" letter-spacing="-0.5">${escapeXml(chart.assetId)} <tspan fill="#475569" font-weight="600">/</tspan> <tspan fill="#38bdf8">USDT</tspan></text>
    <text x="0" y="116" fill="#94a3b8" font-size="17" font-weight="500" font-family="system-ui, -apple-system, Segoe UI, sans-serif">${escapeXml(chart.enName)}  •  TSETMC Synthetic Equity</text>
  </g>

  <!-- Top Right: Live Price & Dual Return Pills -->
  <g transform="translate(${W - 52}, 44)" text-anchor="end">
    <text x="0" y="16" fill="#64748b" font-size="12.5" font-weight="700" font-family="ui-monospace, monospace" letter-spacing="0.8">PRICE IN USDT · ${escapeXml(summary.lastJalaliDate)}</text>
    <text x="0" y="66" fill="#ffffff" font-size="44" font-weight="800" font-family="ui-monospace, SFMono-Regular, Menlo, monospace">${formatUsdt(summary.currentUsdt)}<tspan font-size="20" font-weight="700" fill="#94a3b8"> USDT</tspan></text>

    <!-- Dual Performance Pills -->
    <g transform="translate(0, 84)">
      <rect x="-176" y="0" width="176" height="36" rx="10" fill="${accentBg}" stroke="${accentBorder}" />
      <text x="-88" y="23" text-anchor="middle" fill="${accent}" font-size="14.5" font-weight="800" font-family="ui-monospace, monospace">USDT  ${formatSignedPct(summary.usdtChangePct)}</text>

      <rect x="-348" y="0" width="160" height="36" rx="10" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" />
      <text x="-268" y="23" text-anchor="middle" fill="${irrColor}" font-size="14.5" font-weight="700" font-family="ui-monospace, monospace">IRR  ${formatSignedPct(summary.irrChangePct)}</text>
    </g>
  </g>

  <!-- Inner Chart Frame -->
  <rect x="${boxX}" y="${boxY}" width="${boxW}" height="${boxH}" rx="16" fill="#090f1d" stroke="rgba(255,255,255,0.07)" />

  <!-- Right Y-Axis Divider -->
  <line x1="${padR}" y1="${boxY + 12}" x2="${padR}" y2="${boxY + boxH - 12}" stroke="rgba(148,163,184,0.12)" />

  <!-- Gridlines & Axis Ticks -->
  ${gridLines.join("\n  ")}
  ${xTicks.join("\n  ")}

  <!-- Area & Crisp Smooth Line -->
  <path d="${areaPath}" fill="url(#areaGrad)" />
  <path d="${linePath}" fill="none" stroke="${accent}" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" />

  <!-- Current Price Dashed Reference Line + Right Axis Pill -->
  ${
    lastCoord
      ? `<line x1="${padL}" y1="${lastCoord.y.toFixed(1)}" x2="${padR}" y2="${lastCoord.y.toFixed(1)}" stroke="${accent}" stroke-width="1.2" stroke-dasharray="4 4" opacity="0.65" />
  <circle cx="${lastCoord.x.toFixed(1)}" cy="${lastCoord.y.toFixed(1)}" r="5.5" fill="${accent}" stroke="#090f1d" stroke-width="2.5" />
  <rect x="${padR + 6}" y="${(lastCoord.y - 12).toFixed(1)}" width="92" height="24" rx="6" fill="${accent}" />
  <text x="${padR + 52}" y="${(lastCoord.y + 4).toFixed(1)}" text-anchor="middle" fill="#041014" font-size="12" font-weight="800" font-family="ui-monospace, monospace">${formatUsdt(summary.currentUsdt)}</text>`
      : ""
  }

  <!-- Peak High & Low Markers -->
  <circle cx="${hiCoord.x.toFixed(1)}" cy="${hiCoord.y.toFixed(1)}" r="3.5" fill="#e2e8f0" />
  <text x="${hiLabelX.toFixed(1)}" y="${Math.max(boxY + 20, hiCoord.y - 10).toFixed(1)}" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="700" font-family="ui-monospace, monospace">H ${formatUsdt(summary.highUsdt)}</text>

  <circle cx="${loCoord.x.toFixed(1)}" cy="${loCoord.y.toFixed(1)}" r="3.5" fill="#e2e8f0" />
  <text x="${loLabelX.toFixed(1)}" y="${Math.min(padB - 4, loCoord.y + 18).toFixed(1)}" text-anchor="middle" fill="#cbd5e1" font-size="11.5" font-weight="700" font-family="ui-monospace, monospace">L ${formatUsdt(summary.lowUsdt)}</text>

  <!-- Clean Footer Strip -->
  <g transform="translate(52, ${H - 36})">
    <text x="0" y="0" fill="#94a3b8" font-size="13.5" font-weight="600" font-family="ui-monospace, monospace">TSETMC: <tspan fill="#e2e8f0">${rialPrice} IRR</tspan>   ·   USDT Rate: <tspan fill="#e2e8f0">${tomanRate} Toman</tspan>   ·   Range: <tspan fill="#e2e8f0">${escapeXml(summary.firstJalaliDate)} → ${escapeXml(summary.lastJalaliDate)}</tspan></text>
    <text x="${W - 104}" y="0" text-anchor="end" fill="#38bdf8" font-size="14" font-weight="800" font-family="system-ui, sans-serif">rwastocks.online</text>
  </g>
</svg>`;
}
