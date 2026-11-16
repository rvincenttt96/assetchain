export type PublicTab =
  | "home"
  | "market"
  | "portfolio"
  | "wallet"
  | "history"
  | "support"
  | "about"
  | "whitepaper"
  | "contact"
  | "admin";

export const PUBLIC_STOCK_IDS = ["FARS", "NARENJ", "SHTRAN", "SHASTA", "FMELI"] as const;
export type PublicStockId = (typeof PUBLIC_STOCK_IDS)[number];

export const PRIVATE_INDEX_PATHS = ["/portfolio", "/wallet", "/history", "/support", "/admin"] as const;

export type PublicRoute = {
  tab: PublicTab;
  stockId?: PublicStockId;
};

export function isPublicStockId(value: string | undefined): value is PublicStockId {
  return Boolean(value && (PUBLIC_STOCK_IDS as readonly string[]).includes(value.toUpperCase()));
}

export function parsePublicPath(pathname: string): PublicRoute {
  const path = (pathname.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  const stockMatch = path.match(/^\/stocks\/([a-z0-9]+)$/i);
  if (stockMatch) {
    const id = stockMatch[1].toUpperCase();
    if (isPublicStockId(id)) {
      return { tab: "market", stockId: id };
    }
    return { tab: "market" };
  }

  switch (path) {
    case "/":
      return { tab: "home" };
    case "/market":
      return { tab: "market" };
    case "/about":
      return { tab: "about" };
    case "/whitepaper":
      return { tab: "whitepaper" };
    case "/contact":
      return { tab: "contact" };
    case "/portfolio":
      return { tab: "portfolio" };
    case "/wallet":
      return { tab: "wallet" };
    case "/history":
      return { tab: "history" };
    case "/support":
      return { tab: "support" };
    case "/admin":
      return { tab: "admin" };
    default:
      return { tab: "home" };
  }
}

export function pathForRoute(tab: PublicTab, stockId?: string): string {
  if (tab === "market" && stockId && isPublicStockId(stockId)) {
    return `/stocks/${stockId.toLowerCase()}`;
  }

  switch (tab) {
    case "home":
      return "/";
    case "market":
      return "/market";
    case "about":
      return "/about";
    case "whitepaper":
      return "/whitepaper";
    case "contact":
      return "/contact";
    case "portfolio":
      return "/portfolio";
    case "wallet":
      return "/wallet";
    case "history":
      return "/history";
    case "support":
      return "/support";
    case "admin":
      return "/admin";
    default:
      return "/";
  }
}

export function clientDocumentTitle(tab: PublicTab, stockId?: string): string {
  if (tab === "market" && stockId) {
    const names: Record<string, string> = {
      FARS: "FARS — Persian Gulf Petrochemical in USDT | RwaStocks",
      NARENJ: "NARENJ — Naranj Leveraged Equity Fund in USDT | RwaStocks",
      SHTRAN: "SHTRAN — Tehran Oil Refining in USDT | RwaStocks",
      SHASTA: "SHASTA — Social Security Investment in USDT | RwaStocks",
      FMELI: "FMELI — National Iranian Copper in USDT | RwaStocks"
    };
    return names[stockId.toUpperCase()] || "Iranian stocks in USDT | RwaStocks Market";
  }

  switch (tab) {
    case "market":
      return "Iranian stocks in USDT | RwaStocks Market";
    case "about":
      return "About RwaStocks | Iranian stocks in USDT";
    case "whitepaper":
      return "Whitepaper v1.0 | RwaStocks & $rFMELI BEP-20";
    case "contact":
      return "Contact RwaStocks Support";
    case "portfolio":
      return "Portfolio | RwaStocks";
    case "wallet":
      return "Wallet | RwaStocks";
    case "history":
      return "History | RwaStocks";
    case "support":
      return "Support | RwaStocks";
    case "admin":
      return "Admin | RwaStocks";
    default:
      return "RwaStocks | Iranian stocks in USDT";
  }
}
