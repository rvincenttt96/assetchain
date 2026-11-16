import { createHash } from "node:crypto";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { resolveSeoPage, sitemapPaths } from "./seo";

type TelegramConfig = {
  botToken: string;
  chatId: string;
  jwtSecret: string;
  siteUrl?: string;
};

type PendingDepositNotice = {
  userName: string;
  userEmail: string;
  network: string;
  txid: string;
  amountUsdt: number;
  createdAt: Date;
};

const TEHRAN_TZ = "Asia/Tehran";
const REPORT_HOUR = 20;
const REPORT_MINUTE = 0;
const SEO_FRIDAY_HOUR = 10;
const SEO_MONTHLY_HOUR = 9;
const DEFAULT_SITE_URL = "https://rwastocks.online";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function tehranParts(date = new Date()): {
  date: string;
  hour: number;
  minute: number;
  weekday: string;
  day: number;
} {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: TEHRAN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(date).map((part) => [part.type, part.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    weekday: String(parts.weekday || ""),
    day: Number(parts.day)
  };
}

export function formatTehran(date = new Date()): string {
  return new Intl.DateTimeFormat("fa-IR", {
    timeZone: TEHRAN_TZ,
    dateStyle: "long",
    timeStyle: "short"
  }).format(date);
}

export function visitorHash(
  ip: string,
  userAgent: string,
  secret: string
): string {
  return createHash("sha256")
    .update(`${ip}\0${userAgent}\0${secret}`)
    .digest("hex")
    .slice(0, 32);
}

export function isBotUserAgent(userAgent: string): boolean {
  return /bot|crawler|spider|preview|slurp|bingpreview|facebookexternalhit|whatsapp|telegram/i.test(
    userAgent
  );
}

export async function sendTelegramMessage(
  config: TelegramConfig,
  text: string
): Promise<boolean> {
  if (!config.botToken || !config.chatId) {
    return false;
  }

  const response = await fetch(
    `https://api.telegram.org/bot${config.botToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true
      })
    }
  );

  if (!response.ok) {
    const body = await response.text();
    console.error("Telegram sendMessage failed:", response.status, body);
    return false;
  }

  return true;
}

export async function notifyPendingDeposit(
  config: TelegramConfig,
  notice: PendingDepositNotice
): Promise<void> {
  const amount = notice.amountUsdt.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  const text = [
    "🔔 <b>درخواست واریز جدید — در انتظار تأیید</b>",
    "",
    `👤 کاربر: <b>${escapeHtml(notice.userName)}</b>`,
    `📧 ایمیل: <code>${escapeHtml(notice.userEmail)}</code>`,
    `💵 مبلغ: <b>${amount} USDT</b>`,
    `🌐 شبکه: <b>${escapeHtml(notice.network.toUpperCase())}</b>`,
    `🧾 TxID: <code>${escapeHtml(notice.txid)}</code>`,
    `🕒 ${escapeHtml(formatTehran(notice.createdAt))}`,
    "",
    "از تب Deposits پنل ادمین تأیید یا رد کنید."
  ].join("\n");

  await sendTelegramMessage(config, text);
}

function tehranDayUtcRange(tehranDate: string): { start: Date; end: Date } {
  return {
    start: new Date(`${tehranDate}T00:00:00+03:30`),
    end: new Date(`${tehranDate}T20:00:00+03:30`)
  };
}

export async function sendDailyReachReport(
  config: TelegramConfig,
  prisma: PrismaClient
): Promise<void> {
  const today = tehranParts().date;
  const { start, end } = tehranDayUtcRange(today);

  const [visits, uniqueRows, newUsers, pendingDeposits, depositsToday, tradesToday] =
    await Promise.all([
      prisma.siteVisit.count({ where: { tehranDate: today } }),
      prisma.siteVisit.findMany({
        where: { tehranDate: today },
        distinct: ["visitorHash"],
        select: { visitorHash: true }
      }),
      prisma.user.count({
        where: { createdAt: { gte: start, lt: end } }
      }),
      prisma.depositRequest.count({ where: { status: "PENDING" } }),
      prisma.depositRequest.count({
        where: { createdAt: { gte: start, lt: end } }
      }),
      prisma.trade.count({
        where: { createdAt: { gte: start, lt: end } }
      })
    ]);

  const uniqueVisitors = uniqueRows.length;
  const text = [
    "📊 <b>آمار ریچ سایت — ۲۰:۰۰ تهران</b>",
    `📅 ${escapeHtml(formatTehran(end))}`,
    "",
    `👥 بازدید یکتا: <b>${uniqueVisitors.toLocaleString("fa-IR")}</b>`,
    `👁 بازدید صفحه: <b>${visits.toLocaleString("fa-IR")}</b>`,
    `🆕 کاربر جدید: <b>${newUsers.toLocaleString("fa-IR")}</b>`,
    `💱 معامله امروز: <b>${tradesToday.toLocaleString("fa-IR")}</b>`,
    `📥 واریز ثبت‌شده امروز: <b>${depositsToday.toLocaleString("fa-IR")}</b>`,
    `⏳ واریز در انتظار تأیید: <b>${pendingDeposits.toLocaleString("fa-IR")}</b>`,
    "",
    "بازه: از نیمه‌شب تا ۲۰:۰۰ به وقت تهران."
  ].join("\n");

  await sendTelegramMessage(config, text);
}

function stampPath(name: string): string {
  return path.join(process.cwd(), "prisma", `.telegram-${name}-last`);
}

function readStamp(name: string): string {
  try {
    return readFileSync(stampPath(name), "utf8").trim();
  } catch {
    return "";
  }
}

function writeStamp(name: string, value: string): void {
  mkdirSync(path.dirname(stampPath(name)), { recursive: true });
  writeFileSync(stampPath(name), value, { encoding: "utf8", mode: 0o600 });
}

function configuredSiteUrl(config: TelegramConfig): string {
  return (config.siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, "");
}

async function probeUrl(url: string): Promise<{
  url: string;
  status: number;
  bytes: number;
  title: string;
  hasCanonical: boolean;
  hasPrerender: boolean;
  ok: boolean;
  error?: string;
}> {
  try {
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "User-Agent": "RwaStocks-SEO-Monitor/1.0" }
    });
    const body = await response.text();
    const title = body.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() || "";
    const hasCanonical = /rel=["']canonical["']/i.test(body);
    const hasPrerender = body.includes('id="seo-prerender"') || body.includes("User-agent:") || body.includes("<urlset");
    const thinSpa = body.includes('id="root"') && !hasPrerender && body.length < 1500;
    return {
      url,
      status: response.status,
      bytes: body.length,
      title,
      hasCanonical,
      hasPrerender,
      ok: response.ok && !thinSpa
    };
  } catch (error) {
    return {
      url,
      status: 0,
      bytes: 0,
      title: "",
      hasCanonical: false,
      hasPrerender: false,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function collectSeoProbes(siteUrl: string) {
  const paths = [
    "/",
    "/market",
    "/about",
    "/contact",
    "/stocks/fars",
    "/robots.txt",
    "/sitemap.xml",
    "/api/seo/status"
  ];
  const results = [];
  for (const item of paths) {
    results.push(await probeUrl(`${siteUrl}${item}`));
  }
  return results;
}

export async function sendFridaySeoDigest(
  config: TelegramConfig,
  prisma: PrismaClient
): Promise<void> {
  const siteUrl = configuredSiteUrl(config);
  const today = tehranParts().date;
  const weekStart = new Date(`${today}T00:00:00+03:30`);
  weekStart.setUTCDate(weekStart.getUTCDate() - 7);

  const [probes, visits7d, uniqueRows] = await Promise.all([
    collectSeoProbes(siteUrl),
    prisma.siteVisit.count({
      where: { createdAt: { gte: weekStart } }
    }),
    prisma.siteVisit.findMany({
      where: { createdAt: { gte: weekStart } },
      distinct: ["visitorHash"],
      select: { visitorHash: true }
    })
  ]);

  const failed = probes.filter((item) => !item.ok);
  const pages = sitemapPaths();
  const text = [
    "🔎 <b>RwaStocks SEO digest — Friday</b>",
    `📅 ${escapeHtml(formatTehran())}`,
    `🌐 ${escapeHtml(siteUrl)}`,
    "",
    `📄 Indexable URLs in sitemap: <b>${pages.length}</b>`,
    `👥 Unique visitors (7d): <b>${uniqueRows.length.toLocaleString("en-US")}</b>`,
    `👁 Page views (7d): <b>${visits7d.toLocaleString("en-US")}</b>`,
    "",
    "<b>Indexability</b>",
    ...probes.map((item) => {
      const mark = item.ok ? "✅" : "❌";
      const extra = item.title ? ` — ${escapeHtml(item.title.slice(0, 70))}` : "";
      return `${mark} <code>${escapeHtml(item.url.replace(siteUrl, ""))}</code> ${item.status}${extra}`;
    }),
    "",
    failed.length
      ? `⚠ ${failed.length} URL(s) failed the thin-SPA / HTTP check. Fix before GSC crawl.`
      : "All probed URLs returned real documents (robots, sitemap, or prerendered HTML).",
    "",
    "<b>This week</b>",
    "1. Submit sitemap in Google Search Console if not already done.",
    "2. Request indexing for / /market /about /contact and the five /stocks/* URLs.",
    "3. Keep English-only titles. Do not add Persian landing pages.",
    "4. Do not buy links. The current junk backlink profile should stay untouched."
  ].join("\n");

  await sendTelegramMessage(config, text);
}

export async function sendMonthlySeoAudit(config: TelegramConfig): Promise<void> {
  const siteUrl = configuredSiteUrl(config);
  const probes = await collectSeoProbes(siteUrl);
  const failed = probes.filter((item) => !item.ok);
  const pages = sitemapPaths().map((item) => resolveSeoPage(item));
  const longTitle = pages.filter((page) => page.title.length > 60);
  const shortDesc = pages.filter((page) => page.description.length < 70);

  const text = [
    "🧹 <b>RwaStocks SEO monthly audit</b>",
    `📅 ${escapeHtml(formatTehran())}`,
    `🌐 ${escapeHtml(siteUrl)}`,
    "",
    "<b>Technical checklist</b>",
    `${failed.length === 0 ? "✅" : "❌"} Public URLs return prerendered HTML`,
    `${probes.find((item) => item.url.endsWith("/robots.txt"))?.ok ? "✅" : "❌"} robots.txt is a text file`,
    `${probes.find((item) => item.url.endsWith("/sitemap.xml"))?.ok ? "✅" : "❌"} sitemap.xml is XML`,
    `${pages.every((page) => page.canonical.startsWith("http")) ? "✅" : "❌"} Canonicals are absolute`,
    `${longTitle.length === 0 ? "✅" : "⚠"} Titles ≤ 60 chars (${longTitle.length} over)`,
    `${shortDesc.length === 0 ? "✅" : "⚠"} Descriptions ≥ 70 chars (${shortDesc.length} short)`,
    "",
    "<b>Page set</b>",
    ...pages.map((page) => `• <code>${escapeHtml(page.path)}</code> — ${escapeHtml(page.title)}`),
    "",
    "<b>Operator actions</b>",
    "1. Confirm sitemap is submitted in GSC.",
    "2. Inspect the 5 stock URLs with URL Inspection.",
    "3. Ignore Scamadviser / spam-directory links. Do not disavow yet.",
    "4. Keep n8n daily health armed. Import JSON from /n8n if the instance is empty.",
    "",
    failed.length
      ? `Failed probes:\n${failed.map((item) => `• ${escapeHtml(item.url)} ${item.status} ${escapeHtml(item.error || "")}`).join("\n")}`
      : "No failed probes this month."
  ].join("\n");

  await sendTelegramMessage(config, text);
}

export function startTelegramScheduler(
  config: TelegramConfig,
  prisma: PrismaClient
): void {
  if (!config.botToken || !config.chatId) {
    console.log("Telegram bot is not configured; deposit, reach, and SEO alerts are off.");
    return;
  }

  const tick = async () => {
    const parts = tehranParts();

    if (parts.hour === REPORT_HOUR && parts.minute === REPORT_MINUTE) {
      if (readStamp("reach") !== parts.date) {
        writeStamp("reach", parts.date);
        try {
          await sendDailyReachReport(config, prisma);
        } catch (error) {
          console.error("Telegram daily reach report failed:", error);
        }
      }
    }

    if (parts.weekday === "Fri" && parts.hour === SEO_FRIDAY_HOUR && parts.minute === REPORT_MINUTE) {
      if (readStamp("seo-friday") !== parts.date) {
        writeStamp("seo-friday", parts.date);
        try {
          await sendFridaySeoDigest(config, prisma);
        } catch (error) {
          console.error("Telegram Friday SEO digest failed:", error);
        }
      }
    }

    if (parts.day === 1 && parts.hour === SEO_MONTHLY_HOUR && parts.minute === REPORT_MINUTE) {
      if (readStamp("seo-monthly") !== parts.date) {
        writeStamp("seo-monthly", parts.date);
        try {
          await sendMonthlySeoAudit(config);
        } catch (error) {
          console.error("Telegram monthly SEO audit failed:", error);
        }
      }
    }
  };

  setInterval(() => {
    void tick();
  }, 20_000);
  console.log("Telegram scheduler armed for 20:00 reach, Friday 10:00 SEO, monthly 09:00 audit (Asia/Tehran).");
}
