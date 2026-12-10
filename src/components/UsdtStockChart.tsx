import React, { useEffect, useMemo, useState } from 'react';
import { Download, Link2, Check, TrendingUp, TrendingDown, RefreshCw } from 'lucide-react';

export type ChartRange = '7d' | '30d' | '90d' | '1y';

interface ChartPoint {
  jalaliDate: string;
  date: string;
  priceRial: number;
  closingRial: number;
  usdtRial: number;
  priceUsdt: number;
  volume: number;
}

interface ChartSummary {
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

interface ChartPayload {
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

export interface UsdtStockChartProps {
  assetId: string;
  availableAssets?: Array<{ id: string; faName?: string; enName?: string }>;
  onSelectAsset?: (assetId: string) => void;
  lang: 'en' | 'fa';
  theme: 'dark' | 'light';
  compact?: boolean;
}

const RANGES: Array<{ id: ChartRange; labelEn: string; labelFa: string }> = [
  { id: '7d', labelEn: '7D', labelFa: '۷ روز' },
  { id: '30d', labelEn: '30D', labelFa: '۳۰ روز' },
  { id: '90d', labelEn: '90D', labelFa: '۹۰ روز' },
  { id: '1y', labelEn: '1Y', labelFa: '۱ سال' },
];

function fmtUsdt(v: number): string {
  if (!Number.isFinite(v)) return '0.0000';
  if (v >= 1) return v.toFixed(4);
  if (v >= 0.01) return v.toFixed(5);
  return v.toFixed(6);
}

function fmtSignedPct(v: number): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
}

export const UsdtStockChart: React.FC<UsdtStockChartProps> = ({
  assetId,
  availableAssets,
  onSelectAsset,
  lang,
  theme,
  compact = false,
}) => {
  const [range, setRange] = useState<ChartRange>('30d');
  const [chart, setChart] = useState<ChartPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  const isDark = theme === 'dark';

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setHoverIdx(null);

    fetch(`/api/assets/${encodeURIComponent(assetId)}/chart?range=${range}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!data.success || !data.chart) throw new Error('Invalid chart payload');
        if (!cancelled) {
          setChart(data.chart);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load chart');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [assetId, range]);

  const svgWidth = 760;
  const svgHeight = compact ? 220 : 265;
  const padL = 16;
  const padR = 78;
  const padT = 20;
  const padB = 30;
  const plotW = svgWidth - padL - padR;
  const plotH = svgHeight - padT - padB;

  const geometry = useMemo(() => {
    if (!chart || chart.points.length === 0) return null;
    const pts = chart.points;
    const minVal = chart.summary.lowUsdt;
    const maxVal = chart.summary.highUsdt;
    const span = maxVal - minVal || maxVal * 0.05 || 0.0001;
    const yMin = minVal - span * 0.14;
    const yMax = maxVal + span * 0.14;
    const ySpan = yMax - yMin || 0.0001;

    const coords = pts.map((pt, idx) => {
      const x = pts.length === 1 ? padL + plotW / 2 : padL + (idx / (pts.length - 1)) * plotW;
      const y = padT + plotH - ((pt.priceUsdt - yMin) / ySpan) * plotH;
      return { x, y, pt };
    });

    // Smooth gentle Bezier path
    let linePath = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
    for (let i = 0; i < coords.length - 1; i++) {
      const p0 = coords[Math.max(0, i - 1)];
      const p1 = coords[i];
      const p2 = coords[i + 1];
      const p3 = coords[Math.min(coords.length - 1, i + 2)];
      const t = 0.18;
      const cp1x = p1.x + (p2.x - p0.x) * t;
      const cp1y = Math.max(padT, Math.min(padT + plotH, p1.y + (p2.y - p0.y) * t));
      const cp2x = p2.x - (p3.x - p1.x) * t;
      const cp2y = Math.max(padT, Math.min(padT + plotH, p2.y - (p3.y - p1.y) * t));
      linePath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    const gridLevels = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
      y: padT + r * plotH,
      val: yMax - r * ySpan,
    }));

    const tickCount = Math.min(5, coords.length);
    const xTicks = Array.from({ length: tickCount }, (_, i) => {
      const idx = tickCount === 1 ? 0 : Math.round((i / (tickCount - 1)) * (coords.length - 1));
      return {
        coord: coords[idx],
        anchor: (i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle') as 'start' | 'middle' | 'end',
      };
    });

    return { coords, linePath, areaPath, gridLevels, xTicks };
  }, [chart, plotW, plotH]);

  const activePoint =
    chart && geometry
      ? hoverIdx !== null && geometry.coords[hoverIdx]
        ? geometry.coords[hoverIdx]
        : geometry.coords[geometry.coords.length - 1]
      : null;

  const isUp = (chart?.summary.usdtChangePct ?? 0) >= 0;
  const strokeColor = isUp ? '#10b981' : '#f43f5e';
  const gradId = `usdt-chart-grad-${assetId}-${range}`;

  const handleDownloadPng = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const svgUrl = `/api/assets/${encodeURIComponent(assetId)}/chart-card.svg?range=${range}`;
      const res = await fetch(svgUrl);
      if (!res.ok) throw new Error('Failed to fetch chart card');
      const svgText = await res.text();
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);

      await new Promise<void>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 1200;
            canvas.height = 675;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas unavailable');
            ctx.drawImage(img, 0, 0, 1200, 675);
            URL.revokeObjectURL(blobUrl);
            const pngUrl = canvas.toDataURL('image/png');
            const a = document.createElement('a');
            a.href = pngUrl;
            a.download = `${assetId}-USDT-${range.toUpperCase()}-rwastocks.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            resolve();
          } catch (e) {
            URL.revokeObjectURL(blobUrl);
            reject(e);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(blobUrl);
          reject(new Error('SVG render failed'));
        };
        img.src = blobUrl;
      });
    } catch {
      // Fallback: open SVG card directly in new tab
      window.open(`/api/assets/${encodeURIComponent(assetId)}/chart-card.svg?range=${range}`, '_blank', 'noopener,noreferrer');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyCardLink = async () => {
    const shareUrl = `${window.location.origin}/api/assets/${encodeURIComponent(assetId)}/chart-card.svg?range=${range}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // silent fallback
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 md:p-5 space-y-4 ${
        isDark
          ? 'bg-[#0b0f19]/90 border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
          : 'bg-white border-slate-200 shadow-sm'
      }`}
    >
      {/* Optional Symbol Switcher Bar */}
      {availableAssets && availableAssets.length > 0 && onSelectAsset && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {availableAssets.map((a) => {
            const active = a.id === assetId;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onSelectAsset(a.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap cursor-pointer transition-transform active:scale-[0.97] ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : isDark
                      ? 'bg-slate-900/80 text-slate-400 border border-white/5 hover:text-slate-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200 hover:text-slate-900'
                }`}
              >
                <bdi dir="ltr">{a.id}/USDT</bdi>
              </button>
            );
          })}
        </div>
      )}

      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className={`text-sm md:text-base font-black tracking-tight ${isDark ? 'text-white' : 'text-slate-900'}`}>
              <bdi dir="ltr">{assetId} / USDT</bdi>
            </h3>
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/25">
              {lang === 'fa' ? 'نمودار تتری زنده' : 'Live USDT Chart'}
            </span>
          </div>
          {activePoint && (
            <div className="flex items-baseline gap-2.5 mt-1 flex-wrap" style={{ fontVariantNumeric: 'tabular-nums' }}>
              <span className={`text-xl md:text-2xl font-black ${isDark ? 'text-white' : 'text-slate-900'}`}>
                <bdi dir="ltr">{fmtUsdt(activePoint.pt.priceUsdt)} USDT</bdi>
              </span>
              {chart && (
                <span
                  className={`inline-flex items-center gap-1 text-xs font-extrabold px-2 py-0.5 rounded-lg ${
                    isUp
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                      : 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                  }`}
                >
                  {isUp ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                  <bdi dir="ltr">{fmtSignedPct(chart.summary.usdtChangePct)}</bdi>
                </span>
              )}
              <span className="text-[11px] text-slate-400">
                <bdi dir="ltr">
                  {activePoint.pt.jalaliDate} · {activePoint.pt.priceRial.toLocaleString()} IRR
                </bdi>
              </span>
            </div>
          )}
        </div>

        {/* Timeframe Selector */}
        <div className={`inline-flex p-1 rounded-xl border self-start sm:self-auto ${isDark ? 'bg-slate-950/80 border-white/10' : 'bg-slate-100 border-slate-200'}`}>
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer transition-transform active:scale-[0.97] ${
                range === r.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lang === 'fa' ? r.labelFa : r.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Chart Canvas */}
      <div className="relative w-full overflow-hidden">
        {loading ? (
          <div className="h-[210px] flex items-center justify-center gap-2 text-xs text-slate-400">
            <RefreshCw size={15} className="animate-spin text-sky-400" />
            <span>{lang === 'fa' ? 'در حال بارگذاری نمودار تتری...' : 'Loading USDT chart...'}</span>
          </div>
        ) : error || !geometry || !chart ? (
          <div className="h-[180px] flex items-center justify-center text-xs text-rose-400">
            {lang === 'fa' ? 'خطا در دریافت تاریخچه نمودار.' : `Chart unavailable (${error || 'no data'}).`}
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-auto select-none"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * svgWidth;
              const clamped = Math.max(padL, Math.min(svgWidth - padR, relX));
              const ratio = (clamped - padL) / plotW;
              const idx = Math.round(ratio * (geometry.coords.length - 1));
              setHoverIdx(Math.max(0, Math.min(geometry.coords.length - 1, idx)));
            }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Right Y-Axis Divider */}
            <line
              x1={svgWidth - padR}
              y1={padT}
              x2={svgWidth - padR}
              y2={padT + plotH}
              stroke={isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.1)'}
            />

            {/* Gridlines & Right Y Labels (TradingView style) */}
            {geometry.gridLevels.map((g, i) => (
              <g key={i}>
                <line
                  x1={padL}
                  y1={g.y}
                  x2={svgWidth - padR}
                  y2={g.y}
                  stroke={isDark ? 'rgba(148,163,184,0.09)' : 'rgba(15,23,42,0.07)'}
                />
                <text
                  x={svgWidth - padR + 8}
                  y={g.y + 3.5}
                  textAnchor="start"
                  fill="#64748b"
                  fontSize="10.5"
                  fontWeight="600"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {fmtUsdt(g.val)}
                </text>
              </g>
            ))}

            {/* Area & Line */}
            <path d={geometry.areaPath} fill={`url(#${gradId})`} />
            <path
              d={geometry.linePath}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2.4"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Active / Current point crosshair + dashed price line + right-axis pill */}
            {activePoint && (
              <g>
                <line
                  x1={padL}
                  y1={activePoint.y}
                  x2={svgWidth - padR}
                  y2={activePoint.y}
                  stroke={strokeColor}
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.6"
                />
                <line
                  x1={activePoint.x}
                  y1={padT}
                  x2={activePoint.x}
                  y2={padT + plotH}
                  stroke={isDark ? 'rgba(148,163,184,0.28)' : 'rgba(15,23,42,0.18)'}
                  strokeDasharray="3 3"
                />
                <circle
                  cx={activePoint.x}
                  cy={activePoint.y}
                  r="5"
                  fill={strokeColor}
                  stroke={isDark ? '#0b0f19' : '#ffffff'}
                  strokeWidth="2.2"
                />
                <rect
                  x={svgWidth - padR + 4}
                  y={activePoint.y - 10}
                  width="68"
                  height="20"
                  rx="5"
                  fill={strokeColor}
                />
                <text
                  x={svgWidth - padR + 38}
                  y={activePoint.y + 3.5}
                  textAnchor="middle"
                  fill="#041014"
                  fontSize="10"
                  fontWeight="800"
                  fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                >
                  {fmtUsdt(activePoint.pt.priceUsdt)}
                </text>
              </g>
            )}

            {/* X-axis Jalali dates */}
            {geometry.xTicks.map((tick, idx) => (
              <text
                key={idx}
                x={tick.coord.x}
                y={svgHeight - 7}
                textAnchor={tick.anchor}
                fill="#64748b"
                fontSize="10.5"
                fontWeight="600"
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              >
                {tick.coord.pt.jalaliDate}
              </text>
            ))}
          </svg>
        )}
      </div>

      {/* IRR vs USDT Comparison + PR Media Export Bar */}
      {chart && (
        <div className="pt-3 border-t border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ fontVariantNumeric: 'tabular-nums' }}>
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${isDark ? 'bg-slate-900/80 border-white/10 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'}`}>
              {lang === 'fa' ? 'بازدهی ریالی:' : 'IRR Return:'}{' '}
              <bdi dir="ltr" className={chart.summary.irrChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {fmtSignedPct(chart.summary.irrChangePct)}
              </bdi>
            </span>
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${isDark ? 'bg-slate-900/80 border-white/10 text-slate-300' : 'bg-slate-100 border-slate-200 text-slate-700'}`}>
              {lang === 'fa' ? 'بازدهی تتری:' : 'USDT Return:'}{' '}
              <bdi dir="ltr" className={chart.summary.usdtChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                {fmtSignedPct(chart.summary.usdtChangePct)}
              </bdi>
            </span>
            <span className={`px-2.5 py-1 rounded-lg border font-bold ${isDark ? 'bg-slate-900/80 border-white/10 text-slate-400' : 'bg-slate-100 border-slate-200 text-slate-600'}`}>
              {lang === 'fa' ? 'نرخ تتر:' : 'USDT:'}{' '}
              <bdi dir="ltr">{Math.round(chart.summary.usdtRateCurrentRial / 10).toLocaleString()} T</bdi>
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={downloading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer transition-transform active:scale-[0.97] disabled:opacity-60"
            >
              <Download size={14} />
              <span>
                {downloading
                  ? lang === 'fa'
                    ? 'در حال ساخت PNG...'
                    : 'Generating PNG...'
                  : lang === 'fa'
                    ? 'دانلود کارت خبری (PNG)'
                    : 'Download PR Card (PNG)'}
              </span>
            </button>
            <button
              type="button"
              onClick={handleCopyCardLink}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-transform active:scale-[0.97] ${
                isDark
                  ? 'bg-slate-900/80 border-white/15 text-slate-200 hover:bg-slate-800'
                  : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {copied ? <Check size={14} className="text-emerald-400" /> : <Link2 size={14} />}
              <span>
                {copied
                  ? lang === 'fa'
                    ? 'لینک کپی شد!'
                    : 'Copied!'
                  : lang === 'fa'
                    ? 'لینک کارت خبری'
                    : 'Copy Card URL'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
