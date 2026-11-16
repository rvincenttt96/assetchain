import type {
  Asset,
  PortfolioItem,
  PurchaseLot,
  Transaction,
  UserActivity
} from "../types";

export const API_BASE = "/api";

export interface BackendProfile {
  id: string;
  name: string;
  email: string;
  usdtBalance: number;
  tomanBalance: number;
  role: string;
  isActive: boolean;
  portfolio: PortfolioItem[];
  purchaseLots: PurchaseLot[];
  transactions: Transaction[];
  activities: UserActivity[];
}

type SuccessResponse<T> = {
  success: true;
} & T;

type ErrorResponse = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {}
): Promise<SuccessResponse<T>> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...init.headers
    }
  });

  const data = (await response.json()) as SuccessResponse<T> | ErrorResponse;

  if (!response.ok || !data.success) {
    const errorData = data as ErrorResponse;
    throw new ApiError(
      response.status,
      errorData.error?.code ?? "REQUEST_FAILED",
      errorData.error?.message ?? "Request failed."
    );
  }

  return data as SuccessResponse<T>;
}

export async function fetchAssetsFromBackend(
  category?: string
): Promise<Asset[]> {
  const query =
    category && category !== "all"
      ? `?category=${encodeURIComponent(category)}`
      : "";

  const result = await request<{ assets: Asset[] }>(`/assets${query}`, {
    method: "GET"
  });

  return result.assets;
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<BackendProfile> {
  const result = await request<{ profile: BackendProfile }>(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify({ name, email, password })
    }
  );

  return result.profile;
}

export async function loginUser(
  email: string,
  password: string
): Promise<BackendProfile> {
  const result = await request<{ profile: BackendProfile }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });

  return result.profile;
}

export async function logoutUser(): Promise<void> {
  await request<Record<string, never>>("/auth/logout", {
    method: "POST",
    body: JSON.stringify({})
  });
}

export async function getUserProfile(): Promise<BackendProfile> {
  const result = await request<{ profile: BackendProfile }>("/user/profile", {
    method: "GET"
  });

  return result.profile;
}

export async function executeBuyOrder(
  assetId: string,
  shares: number
): Promise<BackendProfile> {
  const result = await request<{ profile: BackendProfile }>("/trades/buy", {
    method: "POST",
    body: JSON.stringify({
      assetId,
      shares,
      idempotencyKey: crypto.randomUUID()
    })
  });

  return result.profile;
}

export async function submitDepositRequest(
  network: "trc20" | "erc20" | "bep20",
  txid: string,
  amountUsdt: number
): Promise<BackendProfile> {
  const result = await request<{ profile: BackendProfile }>("/user/deposit", {
    method: "POST",
    body: JSON.stringify({ network, txid, amountUsdt })
  });

  return result.profile;
}

export interface AdminDepositRow {
  id: string;
  userName: string;
  userEmail: string;
  userId: string;
  network: string;
  txid: string;
  amountUsdt: number;
  status: string;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string;
}

export async function fetchAdminDeposits(): Promise<AdminDepositRow[]> {
  const result = await request<{ deposits: AdminDepositRow[] }>("/admin/deposits", {
    method: "GET"
  });
  return result.deposits;
}

export async function reviewAdminDeposit(
  depositId: string,
  status: "APPROVED" | "REJECTED",
  reviewNote?: string
): Promise<void> {
  await request<Record<string, never>>(`/admin/deposits/${encodeURIComponent(depositId)}/review`, {
    method: "POST",
    body: JSON.stringify({ status, reviewNote })
  });
}

export async function executeSellOrder(
  assetId: string,
  shares: number
): Promise<BackendProfile> {
  const result = await request<{ profile: BackendProfile }>("/trades/sell", {
    method: "POST",
    body: JSON.stringify({
      assetId,
      shares,
      idempotencyKey: crypto.randomUUID()
    })
  });

  return result.profile;
}

export interface AdminOverview {
  totals: {
    users: number;
    activeUsers: number;
    trades: number;
    assets: number;
    userBalancesUsdt: number;
    buyVolumeUsdt: number;
    sellVolumeUsdt: number;
    feesUsdt: number;
  };
}

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  usdtBalance: number;
  createdAt: string;
}

export interface AdminTradeRow {
  id: string;
  userName: string;
  userEmail: string;
  assetId: string;
  type: string;
  shares: number;
  priceUsdt: number;
  grossUsdt: number;
  feeUsdt: number;
  netUsdt: number;
  createdAt: string;
}

export interface OnChainLiveInfo {
  reachable: boolean;
  chainId: number;
  rpcUrl: string;
  contractAddress: string;
  totalSupplyTokens: number;
  backedCapTokens: number;
  backingRatioBps: number;
  latestProofHash: string;
  ownerAddress?: string;
  fetchedAt: string;
}

export interface AdminAssetRow {
  id: string;
  enName: string;
  faName?: string;
  price: number;
  change: number;
  marketUpdatedAt?: string;
  fundedShares: number;
  tokenSymbol: string;
  tokenChain: string;
  tokenChainId: number;
  tokenContractAddress?: string | null;
  vaultContractAddress?: string | null;
  backingRatioBps: number;
  onChainCapShares: number;
  onChainSupply: number;
  latestProofHash: string;
  latestProofNote: string;
  lastSyncTxHash?: string | null;
  reserveSyncedAt?: string | null;
  isCapSynced: boolean;
  onChainLive?: OnChainLiveInfo | null;
  calldata: {
    updateCap: string;
    updateRatio: string;
  };
}

export interface AdminAuditRow {
  id: string;
  adminUserId: string;
  action: string;
  entityType: string;
  entityId?: string;
  targetUserId?: string;
  description: string;
  createdAt: string;
}

export interface RwaReserveAssetInfo {
  assetId: string;
  enName: string;
  faName: string;
  bourseSymbol: string;
  tsetmcInsCode?: string | null;
  tokenSymbol: string;
  tokenChain: string;
  tokenChainId: number;
  tokenContractAddress?: string | null;
  vaultContractAddress?: string | null;
  spotPriceUsdt: number;
  lastPriceRial?: number | null;
  samatCustodyShares: number;
  backingRatioBps: number;
  sharesPerToken: number;
  maxMintableTokens: number;
  onChainCapTokens: number;
  onChainCirculatingTokens: number;
  requiredBackingShares: number;
  invariantSatisfied: boolean;
  latestProofHash: string;
  latestProofNote: string;
  lastSyncTxHash?: string | null;
  reserveSyncedAt?: string | null;
}

export interface RwaReservesResponse {
  generatedAt: string;
  marketStatus: {
    isOpen: boolean;
    tehranTime: string;
    weekday: string;
    spreadBps: number;
    modeLabelEn: string;
    modeLabelFa: string;
  };
  totalSamatShares: number;
  totalReserveValueUsdt: number;
  assets: RwaReserveAssetInfo[];
}

export interface RwaSignedQuote {
  quoteId: string;
  assetId: string;
  tokenSymbol: string;
  walletAddress: string;
  side: "MINT" | "REDEEM";
  tokenAmount: number;
  spotPriceUsdt: number;
  backingRatioBps: number;
  quotedUnitUsdt: number;
  totalUsdt: number;
  spreadBps: number;
  marketStatus: {
    isOpen: boolean;
    tehranTime: string;
    weekday: string;
    spreadBps: number;
    modeLabelEn: string;
    modeLabelFa: string;
  };
  rwaAmountWei: string;
  usdtAmountWei: string;
  expiryUnix: number;
  expiresAt: string;
  signature: string;
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  const result = await request<{ overview: AdminOverview }>("/admin/overview", { method: "GET" });
  return result.overview;
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  const result = await request<{ users: AdminUserRow[] }>("/admin/users", { method: "GET" });
  return result.users;
}

export async function fetchAdminTrades(): Promise<AdminTradeRow[]> {
  const result = await request<{ trades: AdminTradeRow[] }>("/admin/trades", { method: "GET" });
  return result.trades;
}

export async function fetchAdminAssets(): Promise<AdminAssetRow[]> {
  const result = await request<{ assets: AdminAssetRow[] }>("/admin/assets", { method: "GET" });
  return result.assets;
}

export async function fetchAdminAudit(): Promise<AdminAuditRow[]> {
  const result = await request<{ audit: AdminAuditRow[] }>("/admin/audit", { method: "GET" });
  return result.audit;
}

export async function setAdminUserStatus(userId: string, isActive: boolean): Promise<void> {
  await request<Record<string, never>>(`/admin/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive })
  });
}

export async function setAdminUserRole(userId: string, role: string): Promise<void> {
  await request<Record<string, never>>(`/admin/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role })
  });
}

export async function updateAdminAssetReserve(
  assetId: string,
  payload: {
    fundedShares: number;
    backingRatioBps?: number;
    tokenSymbol?: string;
    tokenChainId?: number;
    tokenContractAddress?: string;
    vaultContractAddress?: string;
    proofNote?: string;
    proofHash?: string;
    syncTxHash?: string;
    markOnChainSynced?: boolean;
  }
): Promise<{ asset: AdminAssetRow }> {
  const result = await request<{ asset: AdminAssetRow }>(
    `/admin/assets/${encodeURIComponent(assetId)}/reserve`,
    {
      method: "PATCH",
      body: JSON.stringify(payload)
    }
  );
  return { asset: result.asset };
}

export async function fetchAdminDeployTokenPayload(
  assetId: string,
  chainId = 56
): Promise<{
  chainId: number;
  deployBytecode: string;
  tokenName: string;
  tokenSymbol: string;
  initialBackedShares: number;
  backingRatioBps: number;
  proofHash: string;
  proofNote: string;
}> {
  const result = await request<{
    deploy: {
      chainId: number;
      deployBytecode: string;
      tokenName: string;
      tokenSymbol: string;
      initialBackedShares: number;
      backingRatioBps: number;
      proofHash: string;
      proofNote: string;
    };
  }>(`/admin/assets/${encodeURIComponent(assetId)}/deploy-payload`, {
    method: "POST",
    body: JSON.stringify({ chainId })
  });
  return result.deploy;
}

export async function fetchAdminMintCalldata(
  assetId: string,
  toAddress: string,
  amountTokens: number
): Promise<{ calldata: string; contractAddress: string; chainId: number }> {
  const result = await request<{
    mint: { calldata: string; contractAddress: string; chainId: number };
  }>(`/admin/assets/${encodeURIComponent(assetId)}/mint-payload`, {
    method: "POST",
    body: JSON.stringify({ toAddress, amountTokens })
  });
  return result.mint;
}

export async function fetchRwaReserves(): Promise<RwaReservesResponse> {
  const result = await request<{ reserves: RwaReservesResponse }>("/rwa/reserves", {
    method: "GET"
  });
  return result.reserves;
}

export async function requestRwaQuote(params: {
  assetId: string;
  walletAddress: string;
  side: "MINT" | "REDEEM";
  tokenAmount: number;
}): Promise<RwaSignedQuote> {
  const result = await request<{ quote: RwaSignedQuote }>("/rwa/quote", {
    method: "POST",
    body: JSON.stringify(params)
  });
  return result.quote;
}

export async function requestWalletClaimVoucher(params: {
  assetId: string;
  walletAddress: string;
  shares: number;
}): Promise<{
  claimId: string;
  voucherId: string;
  assetId: string;
  tokenSymbol: string;
  walletAddress: string;
  shares: number;
  tokenAmount: number;
  expiry: string;
  signature: string;
  tokenContractAddress?: string | null;
  vaultContractAddress?: string | null;
  profile: BackendProfile;
}> {
  const result = await request<{
    claim: {
      claimId: string;
      voucherId: string;
      assetId: string;
      tokenSymbol: string;
      walletAddress: string;
      shares: number;
      tokenAmount: number;
      expiry: string;
      signature: string;
      tokenContractAddress?: string | null;
      vaultContractAddress?: string | null;
    };
    profile: BackendProfile;
  }>("/rwa/claim-to-wallet", {
    method: "POST",
    body: JSON.stringify(params)
  });
  return { ...result.claim, profile: result.profile };
}
