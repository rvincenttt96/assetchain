import { FUNDED_SHARES_BY_ASSET_ID, INITIAL_ASSETS } from "./src/data";
import {
  PRIVATE_INDEX_PATHS,
  PUBLIC_STOCK_IDS,
  isPublicStockId,
  parsePublicPath,
  pathForRoute,
  type PublicStockId
} from "./src/lib/publicRoutes";

export const DEFAULT_SITE_URL = "https://rwastocks.online";

export type SeoPage = {
  path: string;
  canonical: string;
  title: string;
  description: string;
  h1: string;
  robots: string;
  ogType: "website" | "article";
  ogImage: string;
  jsonLd: string;
  prerenderHtml: string;
  indexable: boolean;
};

type StockCopy = {
  id: PublicStockId;
  name: string;
  shortName: string;
  description: string;
  category: string;
  tsetmcUrl: string;
  supply: number;
};

function siteUrl(): string {
  const raw = (process.env.PUBLIC_SITE_URL || DEFAULT_SITE_URL).trim().replace(/\/+$/, "");
  return raw || DEFAULT_SITE_URL;
}

function absUrl(pathname: string): string {
  return `${siteUrl()}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stockCopy(id: PublicStockId): StockCopy {
  const asset = INITIAL_ASSETS.find((item) => item.id === id);
  const shortNames: Record<PublicStockId, string> = {
    FARS: "Persian Gulf Petrochemical",
    NARENJ: "Naranj Leveraged Equity Fund",
    SHTRAN: "Tehran Oil Refining",
    SHASTA: "Social Security Investment",
    FMELI: "National Iranian Copper"
  };

  return {
    id,
    name: asset?.enName || shortNames[id],
    shortName: shortNames[id],
    description: asset?.descriptionEn || `${shortNames[id]} is a selected Iranian listing priced in USDT on RwaStocks.`,
    category: asset?.category || "investment",
    tsetmcUrl: asset?.tsetmcUrl || "https://main.tsetmc.com/",
    supply: FUNDED_SHARES_BY_ASSET_ID[id] ?? 0
  };
}

function formatUsdt(price: number | undefined): string {
  if (!price || price <= 0) {
    return "live USDT";
  }
  return `${price.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4
  })} USDT`;
}

function stockLinksHtml(): string {
  return PUBLIC_STOCK_IDS.map((id) => {
    const stock = stockCopy(id);
    return `<li><a href="${escapeHtml(pathForRoute("market", id))}">${escapeHtml(id)} — ${escapeHtml(stock.shortName)}</a></li>`;
  }).join("");
}

function navHtml(activePath: string): string {
  const links = [
    ["/", "Home"],
    ["/market", "Market"],
    ["/about", "About"],
    ["/contact", "Contact"]
  ] as const;

  return `<nav aria-label="RwaStocks">${links
    .map(([href, label]) => {
      const current = href === activePath ? ' aria-current="page"' : "";
      return `<a href="${href}"${current}>${label}</a>`;
    })
    .join(" · ")}</nav>`;
}

function jsonLdGraph(nodes: Record<string, unknown>[]): string {
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": nodes
  });
}

function organizationNode(): Record<string, unknown> {
  return {
    "@type": "Organization",
    "@id": `${siteUrl()}/#organization`,
    name: "RwaStocks",
    url: siteUrl(),
    logo: absUrl("/logo.png"),
    email: "support.rwa.stocks@gmail.com",
    description: "English-language platform for selected Iranian stocks priced in USDT."
  };
}

function websiteNode(): Record<string, unknown> {
  return {
    "@type": "WebSite",
    "@id": `${siteUrl()}/#website`,
    url: siteUrl(),
    name: "RwaStocks",
    inLanguage: "en",
    publisher: { "@id": `${siteUrl()}/#organization` }
  };
}

function webPageNode(page: { canonical: string; title: string; description: string }): Record<string, unknown> {
  return {
    "@type": "WebPage",
    "@id": `${page.canonical}#webpage`,
    url: page.canonical,
    name: page.title,
    description: page.description,
    isPartOf: { "@id": `${siteUrl()}/#website` },
    about: { "@id": `${siteUrl()}/#organization` },
    inLanguage: "en"
  };
}

export function sitemapPaths(): string[] {
  return ["/", "/market", "/about", "/contact", ...PUBLIC_STOCK_IDS.map((id) => pathForRoute("market", id))];
}

export function resolveSeoPage(pathname: string, prices: Record<string, number> = {}): SeoPage {
  const route = parsePublicPath(pathname);
  const ogImage = absUrl("/logo.png");
  const rawPath = (pathname.split("?")[0] || "/").replace(/\/+$/, "") || "/";

  if (PRIVATE_INDEX_PATHS.includes(rawPath as (typeof PRIVATE_INDEX_PATHS)[number])) {
    const title = "RwaStocks account";
    const description = "Sign in to manage your RwaStocks account, wallet, and orders.";
    const canonical = absUrl(rawPath);
    return {
      path: rawPath,
      canonical,
      title,
      description,
      h1: "Sign in required",
      robots: "noindex, nofollow",
      ogType: "website",
      ogImage,
      jsonLd: jsonLdGraph([organizationNode(), websiteNode()]),
      prerenderHtml: `${navHtml("/market")}<h1>Sign in required</h1><p>${escapeHtml(description)}</p>`,
      indexable: false
    };
  }

  if (route.tab === "market" && route.stockId) {
    const stock = stockCopy(route.stockId);
    const price = prices[stock.id];
    const path = pathForRoute("market", stock.id);
    const canonical = absUrl(path);
    const title = `${stock.id} — ${stock.shortName} in USDT | RwaStocks`;
    const description = `Buy ${stock.id} (${stock.name}) on RwaStocks. Funded supply ${stock.supply.toLocaleString("en-US")} shares, priced in USDT from the Tehran market.`;
    const h1 = `${stock.id} — ${stock.shortName} in USDT`;
    const priceLabel = formatUsdt(price);
    const productNode = {
      "@type": "Product",
      name: `${stock.id} — ${stock.name}`,
      sku: stock.id,
      description: stock.description,
      image: ogImage,
      brand: { "@id": `${siteUrl()}/#organization` },
      category: stock.category,
      offers: {
        "@type": "Offer",
        url: canonical,
        priceCurrency: "USD",
        price: price && price > 0 ? price.toFixed(4) : "0",
        availability: "https://schema.org/InStock"
      }
    };

    return {
      path,
      canonical,
      title,
      description,
      h1,
      robots: "index, follow",
      ogType: "article",
      ogImage,
      jsonLd: jsonLdGraph([organizationNode(), websiteNode(), webPageNode({ canonical, title, description }), productNode]),
      prerenderHtml: [
        navHtml("/market"),
        `<h1>${escapeHtml(h1)}</h1>`,
        `<p>${escapeHtml(stock.description)}</p>`,
        `<p>Symbol: ${escapeHtml(stock.id)} · Price: ${escapeHtml(priceLabel)} · Funded supply: ${stock.supply.toLocaleString("en-US")} shares</p>`,
        `<p><a href="${escapeHtml(stock.tsetmcUrl)}">TSETMC stock reference for ${escapeHtml(stock.id)}</a></p>`,
        `<p><a href="/market">Back to the RwaStocks market</a></p>`
      ].join(""),
      indexable: true
    };
  }

  if (route.tab === "market") {
    const path = "/market";
    const canonical = absUrl(path);
    const title = "Iranian stocks in USDT | RwaStocks Market";
    const description =
      "Browse FARS, NARENJ, SHTRAN, SHASTA, and FMELI with funded supply and USDT prices sourced from the Tehran market.";
    const h1 = "Iranian stocks priced in USDT";
    return {
      path,
      canonical,
      title,
      description,
      h1,
      robots: "index, follow",
      ogType: "website",
      ogImage,
      jsonLd: jsonLdGraph([organizationNode(), websiteNode(), webPageNode({ canonical, title, description })]),
      prerenderHtml: [
        navHtml(path),
        `<h1>${h1}</h1>`,
        `<p>${escapeHtml(description)}</p>`,
        `<ul>${stockLinksHtml()}</ul>`
      ].join(""),
      indexable: true
    };
  }

  if (route.tab === "about") {
    const path = "/about";
    const canonical = absUrl(path);
    const title = "About RwaStocks | Iranian stocks in USDT";
    const description =
      "RwaStocks is an English-language platform for selected Iranian stocks, with funded supply, USDT pricing, and TSETMC market references.";
    const h1 = "About RwaStocks";
    return {
      path,
      canonical,
      title,
      description,
      h1,
      robots: "index, follow",
      ogType: "website",
      ogImage,
      jsonLd: jsonLdGraph([organizationNode(), websiteNode(), webPageNode({ canonical, title, description })]),
      prerenderHtml: [
        navHtml(path),
        `<h1>${h1}</h1>`,
        `<p>${escapeHtml(description)}</p>`,
        `<p>The live book covers five funded symbols: FARS, NARENJ, SHTRAN, SHASTA, and FMELI. User-facing prices are in USDT. Trading fee is 3.5%.</p>`,
        `<ul>${stockLinksHtml()}</ul>`
      ].join(""),
      indexable: true
    };
  }

  if (route.tab === "contact") {
    const path = "/contact";
    const canonical = absUrl(path);
    const title = "Contact RwaStocks Support";
    const description =
      "Contact RwaStocks support for account, deposit, and trading questions. Email support.rwa.stocks@gmail.com.";
    const h1 = "Contact RwaStocks";
    return {
      path,
      canonical,
      title,
      description,
      h1,
      robots: "index, follow",
      ogType: "website",
      ogImage,
      jsonLd: jsonLdGraph([
        organizationNode(),
        websiteNode(),
        webPageNode({ canonical, title, description }),
        {
          "@type": "ContactPage",
          url: canonical,
          name: title,
          description
        }
      ]),
      prerenderHtml: [
        navHtml(path),
        `<h1>${h1}</h1>`,
        `<p>${escapeHtml(description)}</p>`,
        `<p>Email: <a href="mailto:support.rwa.stocks@gmail.com">support.rwa.stocks@gmail.com</a></p>`
      ].join(""),
      indexable: true
    };
  }

  const path = "/";
  const canonical = absUrl(path);
  const title = "RwaStocks | Iranian stocks in USDT";
  const description =
    "Trade five funded Iranian stocks — FARS, NARENJ, SHTRAN, SHASTA, and FMELI — with live USDT pricing on RwaStocks.";
  const h1 = "Selected Iranian stocks. Priced in USDT.";
  return {
    path,
    canonical,
    title,
    description,
    h1,
    robots: "index, follow",
    ogType: "website",
    ogImage,
    jsonLd: jsonLdGraph([organizationNode(), websiteNode(), webPageNode({ canonical, title, description })]),
    prerenderHtml: [
      navHtml(path),
      `<h1>${h1}</h1>`,
      `<p>${escapeHtml(description)}</p>`,
      `<ul>${stockLinksHtml()}</ul>`,
      `<p><a href="/market">Open the market</a> · <a href="/about">About RwaStocks</a> · <a href="/contact">Contact</a></p>`
    ].join(""),
    indexable: true
  };
}

export function robotsTxt(): string {
  return [
    "User-agent: *",
    "Allow: /",
    "Allow: /market",
    "Allow: /about",
    "Allow: /contact",
    "Allow: /stocks/",
    "Disallow: /portfolio",
    "Disallow: /wallet",
    "Disallow: /history",
    "Disallow: /admin",
    "Disallow: /support",
    "Disallow: /api/",
    "",
    `Sitemap: ${absUrl("/sitemap.xml")}`,
    ""
  ].join("\n");
}

export function sitemapXml(lastmod = new Date()): string {
  const stamp = lastmod.toISOString();
  const urls = sitemapPaths()
    .map((path) => {
      const loc = absUrl(path);
      const priority = path === "/" ? "1.0" : path.startsWith("/stocks/") ? "0.8" : "0.7";
      const changefreq = path.startsWith("/stocks/") || path === "/market" ? "hourly" : "weekly";
      return [
        "  <url>",
        `    <loc>${loc}</loc>`,
        `    <lastmod>${stamp}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        "  </url>"
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
    ""
  ].join("\n");
}

export function injectSeoHtml(html: string, pathname: string, prices: Record<string, number> = {}): string {
  const page = resolveSeoPage(pathname, prices);
  let out = html;
  out = out.replace(/<html lang="[^"]*"/i, '<html lang="en"');
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(page.title)}</title>`);
  out = out.replace(/<meta name="description"[^>]*>/gi, "");
  out = out.replace(/<link rel="canonical"[^>]*>/gi, "");
  out = out.replace(/<meta name="robots"[^>]*>/gi, "");
  out = out.replace(/<meta property="og:[^"]+"[^>]*>/gi, "");
  out = out.replace(/<meta name="twitter:[^"]+"[^>]*>/gi, "");
  out = out.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/gi, "");

  const headBits = [
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<link rel="canonical" href="${page.canonical}" />`,
    `<meta name="robots" content="${page.robots}" />`,
    `<meta property="og:type" content="${page.ogType}" />`,
    `<meta property="og:site_name" content="RwaStocks" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
    `<meta property="og:url" content="${page.canonical}" />`,
    `<meta property="og:image" content="${page.ogImage}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(page.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(page.description)}" />`,
    `<meta name="twitter:image" content="${page.ogImage}" />`,
    `<script type="application/ld+json">${page.jsonLd}</script>`
  ].join("\n    ");

  out = out.replace("</head>", `    ${headBits}\n  </head>`);
  out = out.replace(
    '<div id="root"></div>',
    `<div id="root"></div>\n    <div id="seo-prerender">${page.prerenderHtml}</div>`
  );
  return out;
}

export function seoStatusPayload(prices: Record<string, number> = {}) {
  const pages = sitemapPaths().map((path) => {
    const page = resolveSeoPage(path, prices);
    return {
      path: page.path,
      title: page.title,
      description: page.description,
      h1: page.h1,
      canonical: page.canonical,
      robots: page.robots,
      indexable: page.indexable
    };
  });

  return {
    success: true as const,
    siteUrl: siteUrl(),
    language: "en",
    sitemapUrl: absUrl("/sitemap.xml"),
    robotsUrl: absUrl("/robots.txt"),
    indexablePages: pages.length,
    pages,
    robots: {
      allow: ["/", "/market", "/about", "/contact", "/stocks/"],
      disallow: ["/portfolio", "/wallet", "/history", "/admin", "/support", "/api/"]
    },
    stocks: PUBLIC_STOCK_IDS.map((id) => {
      const stock = stockCopy(id);
      return {
        id: stock.id,
        path: pathForRoute("market", id),
        name: stock.name,
        supply: stock.supply,
        priceUsdt: prices[id] ?? 0
      };
    }),
    checkedAt: new Date().toISOString()
  };
}

export function isSeoDocumentPath(pathname: string): boolean {
  return pathname === "/robots.txt" || pathname === "/sitemap.xml";
}
