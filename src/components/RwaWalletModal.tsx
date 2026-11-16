import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  Layers,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wallet,
  X
} from 'lucide-react';
import {
  ApiError,
  fetchRwaReserves,
  requestRwaQuote,
  requestWalletClaimVoucher,
  type BackendProfile,
  type RwaReserveAssetInfo,
  type RwaReservesResponse,
  type RwaSignedQuote
} from '../lib/api';
import type { PortfolioItem } from '../types';

interface RwaWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
  lang: 'fa' | 'en';
  initialAssetId?: string;
  isLoggedIn: boolean;
  portfolio: PortfolioItem[];
  onProfileUpdate?: (profile: BackendProfile) => void;
}

export default function RwaWalletModal({
  isOpen,
  onClose,
  theme,
  lang,
  initialAssetId = 'FMELI',
  isLoggedIn,
  portfolio,
  onProfileUpdate
}: RwaWalletModalProps) {
  const isDark = theme === 'dark';
  const isRtl = lang === 'fa';

  const [reserves, setReserves] = useState<RwaReservesResponse | null>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<string>(initialAssetId || 'FMELI');
  const [walletAddress, setWalletAddress] = useState<string>('');
  const [activeTab, setActiveTab] = useState<'por' | 'quote' | 'claim'>('por');
  const [quoteSide, setQuoteSide] = useState<'MINT' | 'REDEEM'>('MINT');
  const [quoteAmount, setQuoteAmount] = useState<string>('100');
  const [signedQuote, setSignedQuote] = useState<RwaSignedQuote | null>(null);
  const [claimShares, setClaimShares] = useState<string>('10');
  const [claimResult, setClaimResult] = useState<{
    voucherId: string;
    tokenSymbol: string;
    tokenAmount: number;
    walletAddress: string;
    signature: string;
    expiry: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialAssetId) {
      setSelectedAssetId(initialAssetId);
    }
  }, [initialAssetId]);

  const loadReserves = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchRwaReserves();
      setReserves(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load Proof-of-Reserve data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadReserves();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const currentAsset: RwaReserveAssetInfo | undefined =
    reserves?.assets.find((a) => a.assetId === selectedAssetId) ||
    reserves?.assets.find((a) => a.assetId === 'FMELI') ||
    reserves?.assets[0];

  const userHoldingShares =
    portfolio.find((p) => p.assetId === (currentAsset?.assetId || selectedAssetId))?.shares ?? 0;

  const connectPersonalWallet = async () => {
    setError('');
    setNotice('');
    try {
      if (!window.ethereum) {
        throw new Error(
          isRtl
            ? 'افزونه کیف‌پول (MetaMask یا TrustWallet) در مرورگر شناسایی نشد.'
            : 'MetaMask or TrustWallet browser extension not found.'
        );
      }
      const accounts = (await window.ethereum.request({
        method: 'eth_requestAccounts'
      })) as string[];
      if (accounts?.[0]) {
        setWalletAddress(accounts[0]);
        setNotice(
          isRtl
            ? `کیف‌پول شخصی متصل شد: ${accounts[0].slice(0, 6)}…${accounts[0].slice(-4)}`
            : `Connected wallet: ${accounts[0].slice(0, 6)}…${accounts[0].slice(-4)}`
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Wallet connection failed.');
    }
  };

  const addTokenToWallet = async () => {
    if (!currentAsset?.tokenContractAddress) {
      setError(
        isRtl
          ? 'قرارداد توکن این نماد هنوز روی شبکه اصلی ثبت نشده است.'
          : 'Token contract address is not yet deployed for this asset.'
      );
      return;
    }
    try {
      await window.ethereum?.request({
        method: 'wallet_watchAsset',
        params: {
          type: 'ERC20',
          options: {
            address: currentAsset.tokenContractAddress,
            symbol: currentAsset.tokenSymbol,
            decimals: 18,
            image: `${window.location.origin}/logo-mark.png`
          }
        } as any
      });
    } catch (err: any) {
      setError(err?.message || 'Could not add token to wallet.');
    }
  };

  const handleRequestQuote = async () => {
    if (!currentAsset) return;
    const addr = walletAddress.trim() || '0x0000000000000000000000000000000000000001';
    setLoading(true);
    setError('');
    setSignedQuote(null);
    try {
      const q = await requestRwaQuote({
        assetId: currentAsset.assetId,
        walletAddress: addr,
        side: quoteSide,
        tokenAmount: Number(quoteAmount)
      });
      setSignedQuote(q);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not generate EIP-712 quote.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimToWallet = async () => {
    if (!currentAsset) return;
    if (!walletAddress || !/^0x[0-9a-fA-F]{40}$/.test(walletAddress.trim())) {
      setError(
        isRtl
          ? 'لطفاً ابتدا کیف‌پول شخصی BSC خود را متصل کنید یا آدرس 0x معتبر وارد نمایید.'
          : 'Please connect your BSC wallet or enter a valid 0x address first.'
      );
      return;
    }
    setLoading(true);
    setError('');
    setClaimResult(null);
    try {
      const res = await requestWalletClaimVoucher({
        assetId: currentAsset.assetId,
        walletAddress: walletAddress.trim(),
        shares: Number(claimShares)
      });
      setClaimResult({
        voucherId: res.voucherId,
        tokenSymbol: res.tokenSymbol,
        tokenAmount: res.tokenAmount,
        walletAddress: res.walletAddress,
        signature: res.signature,
        expiry: res.expiry
      });
      if (onProfileUpdate) {
        onProfileUpdate(res.profile);
      }
      setNotice(
        isRtl
          ? `گواهی برداشت ${res.tokenAmount} توکن $${res.tokenSymbol} به کیف‌پول شخصی صادر شد.`
          : `Issued withdrawal voucher for ${res.tokenAmount} $${res.tokenSymbol}.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not issue withdrawal voucher.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
    >
      <div
        className={`relative w-full max-w-3xl rounded-3xl border p-6 shadow-2xl ${
          isDark ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-800/50 pb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-0.5 text-[11px] font-black text-amber-400">
              <ShieldCheck size={13} />
              {isRtl ? 'پرتال توکن RWA و اثبات ذخیره (BEP-20)' : 'Self-Custody RWA Token & Proof-of-Reserve'}
            </div>
            <h2 className="text-xl font-black mt-2">
              {isRtl
                ? `توکن سهام ${currentAsset?.faName || 'فملی'} ($${currentAsset?.tokenSymbol || 'rFMELI'})`
                : `${currentAsset?.enName || 'FMELI'} Token ($${currentAsset?.tokenSymbol || 'rFMELI'})`}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void connectPersonalWallet()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-black text-white"
            >
              <Wallet size={14} />
              {walletAddress
                ? `${walletAddress.slice(0, 6)}…${walletAddress.slice(-4)}`
                : isRtl
                  ? 'اتصال کیف‌پول شخصی'
                  : 'Connect Wallet'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-400">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-400">
            {notice}
          </div>
        )}

        {/* Asset Selector + Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
          <div className="flex flex-wrap gap-1.5">
            {(reserves?.assets || []).map((item) => (
              <button
                key={item.assetId}
                type="button"
                onClick={() => setSelectedAssetId(item.assetId)}
                className={`rounded-xl px-3 py-1.5 font-mono text-xs font-black transition-all ${
                  currentAsset?.assetId === item.assetId
                    ? 'bg-amber-500 text-slate-950'
                    : isDark
                      ? 'bg-slate-800 text-slate-300 hover:text-white'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                ${item.tokenSymbol}
              </button>
            ))}
          </div>

          <div className="flex gap-1 rounded-xl border border-slate-800 p-1">
            {[
              { id: 'por', labelFa: 'اثبات ذخیره (PoR)', labelEn: 'Proof of Reserve' },
              { id: 'quote', labelFa: 'استعلام قیمت EIP-712', labelEn: 'EIP-712 Quote' },
              { id: 'claim', labelFa: 'برداشت به کیف‌پول شخصی', labelEn: 'Withdraw to Wallet' }
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id as any)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  activeTab === t.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {isRtl ? t.labelFa : t.labelEn}
              </button>
            ))}
          </div>
        </div>

        {currentAsset && activeTab === 'por' && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className={`rounded-2xl border p-3.5 ${isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <p className="text-[11px] text-slate-400 font-bold">
                  {isRtl ? 'موجودی سهام در سمات' : 'Samat Custody Shares'}
                </p>
                <p className="text-lg font-mono font-black text-emerald-400 mt-1">
                  {currentAsset.samatCustodyShares.toLocaleString()}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  ~${(currentAsset.samatCustodyShares * currentAsset.spotPriceUsdt).toFixed(2)} USDT
                </p>
              </div>

              <div className={`rounded-2xl border p-3.5 ${isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <p className="text-[11px] text-slate-400 font-bold">
                  {isRtl ? 'ضریب پشتوانه هر توکن' : 'Backing Ratio'}
                </p>
                <p className="text-lg font-mono font-black text-amber-400 mt-1">
                  1 = {currentAsset.sharesPerToken.toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {isRtl ? 'مدل تجمیعی سود و جایزه' : 'Accumulating DPS/Bonus'}
                </p>
              </div>

              <div className={`rounded-2xl border p-3.5 ${isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <p className="text-[11px] text-slate-400 font-bold">
                  {isRtl ? 'سقف مجاز ضرب آن‌چین' : 'On-Chain Hard Cap'}
                </p>
                <p className="text-lg font-mono font-black text-blue-400 mt-1">
                  {currentAsset.onChainCapTokens.toLocaleString()} ${currentAsset.tokenSymbol}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {isRtl ? 'قفل‌شده روی موجودی سمات' : 'Bound to Samat Reserve'}
                </p>
              </div>

              <div className={`rounded-2xl border p-3.5 ${isDark ? 'bg-slate-950/60 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <p className="text-[11px] text-slate-400 font-bold">
                  {isRtl ? 'استاندارد کیف‌پول و صرافی' : 'Token Standard'}
                </p>
                <p className="text-lg font-mono font-black mt-1">BEP-20</p>
                <p className="text-[10px] text-emerald-400 font-bold mt-0.5">
                  0% Tax • No Whitelist Lock
                </p>
              </div>
            </div>

            <div className={`rounded-2xl border p-4 space-y-2.5 ${isDark ? 'bg-slate-950/80 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-400">
                  {isRtl ? 'هش رمزنگاری‌شده گواهی پرتفوی سمات (Proof Hash):' : 'Samat Portfolio Attestation Hash (Keccak-256):'}
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-400 font-black">
                  <CheckCircle2 size={13} />
                  {currentAsset.invariantSatisfied
                    ? isRtl
                      ? 'پشتوانه ۱۰۰٪ تاییدشده'
                      : '100% Reserve Verified'
                    : 'Pending'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate rounded-xl bg-black/40 border border-slate-800 px-3 py-2 font-mono text-[11px] text-emerald-400">
                  {currentAsset.latestProofHash}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(currentAsset.latestProofHash);
                    setNotice(isRtl ? 'هش پشتوانه کپی شد.' : 'Proof hash copied.');
                  }}
                  className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:text-white"
                >
                  <Copy size={14} />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-400">
                <span>{currentAsset.latestProofNote}</span>
                <span>
                  {reserves?.marketStatus
                    ? isRtl
                      ? reserves.marketStatus.modeLabelFa
                      : reserves.marketStatus.modeLabelEn
                    : ''}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {currentAsset.tokenContractAddress && (
                  <button
                    type="button"
                    onClick={() => void addTokenToWallet()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950"
                  >
                    <Coins size={14} />
                    {isRtl
                      ? `افزودن $${currentAsset.tokenSymbol} به MetaMask / TrustWallet`
                      : `Add $${currentAsset.tokenSymbol} to Wallet`}
                  </button>
                )}
                {currentAsset.assetId === 'FMELI' && (
                  <>
                    <a
                      href="https://pancakeswap.finance/swap?inputCurrency=0x55d398326f99059fF775485246999027B3197955&outputCurrency=0x18bdf9e47531e05bdc9dffc047cbaffd55d998b3&chain=bsc"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-black text-white"
                    >
                      <ExternalLink size={13} />
                      {isRtl ? 'خرید و فروش در PancakeSwap' : 'Swap on PancakeSwap'}
                    </a>
                    <a
                      href="https://bscscan.com/address/0xf8e39535afc5220fb06936e5c27177f7462e70fe"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-400 hover:bg-blue-500/20"
                    >
                      <ExternalLink size={13} />
                      {isRtl ? 'استخر نقدینگی (Pool v3)' : 'Liquidity Pool (v3)'}
                    </a>
                  </>
                )}
                <a
                  href="/api/rwa/reserves"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-300 hover:text-white"
                >
                  <ExternalLink size={13} />
                  {isRtl ? 'مشاهده API عمومی اثبات ذخیره' : 'Public Reserve Oracle JSON'}
                </a>
              </div>
              <button
                type="button"
                onClick={() => void loadReserves()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-bold text-slate-400 hover:text-white"
              >
                <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                {isRtl ? 'به‌روزرسانی' : 'Refresh'}
              </button>
            </div>
          </div>
        )}

        {currentAsset && activeTab === 'quote' && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1.5">
                  {isRtl ? 'نوع عملیات آن‌چین' : 'Operation Side'}
                </label>
                <select
                  value={quoteSide}
                  onChange={(e) => setQuoteSide(e.target.value as 'MINT' | 'REDEEM')}
                  className={`w-full rounded-xl border px-3 py-2.5 text-xs font-bold ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                >
                  <option value="MINT">
                    {isRtl ? `ضرب مستقیم (USDT ➔ $${currentAsset.tokenSymbol})` : `Primary Mint (USDT ➔ $${currentAsset.tokenSymbol})`}
                  </option>
                  <option value="REDEEM">
                    {isRtl ? `بازخرید و سوزاندن ($${currentAsset.tokenSymbol} ➔ USDT)` : `Primary Redeem ($${currentAsset.tokenSymbol} ➔ USDT)`}
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-400 mb-1.5">
                  {isRtl ? `تعداد توکن ($${currentAsset.tokenSymbol})` : `Token Quantity ($${currentAsset.tokenSymbol})`}
                </label>
                <input
                  type="number"
                  min={1}
                  max={currentAsset.samatCustodyShares}
                  value={quoteAmount}
                  onChange={(e) => setQuoteAmount(e.target.value)}
                  className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm font-black ${
                    isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void handleRequestQuote()}
                  className="w-full rounded-xl bg-blue-600 hover:bg-blue-500 px-4 py-2.5 text-xs font-black text-white"
                >
                  {isRtl ? 'دریافت فاکتور امضاشده EIP-712' : 'Generate Signed EIP-712 Quote'}
                </button>
              </div>
            </div>

            {signedQuote && (
              <div className={`rounded-2xl border p-4 space-y-2.5 ${isDark ? 'bg-slate-950/90 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-emerald-400">
                    {isRtl ? 'فاکتور امضاشده اوراکل (معتبر تا ۶۰ ثانیه)' : 'Signed EIP-712 Oracle Quote (60s TTL)'}
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    Spread: {(signedQuote.spreadBps / 100).toFixed(2)}%
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-1">
                  <div>
                    <span className="text-slate-400 block">{isRtl ? 'قیمت واحد:' : 'Quoted Unit Price:'}</span>
                    <strong className="font-mono text-sm">{signedQuote.quotedUnitUsdt} USDT</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{isRtl ? 'مبلغ کل تتر:' : 'Total USDT:'}</span>
                    <strong className="font-mono text-sm text-emerald-400">{signedQuote.totalUsdt} USDT</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block">{isRtl ? 'انقضا:' : 'Expires At:'}</span>
                    <strong className="font-mono text-xs">{new Date(signedQuote.expiresAt).toLocaleTimeString()}</strong>
                  </div>
                </div>
                <div className="pt-1">
                  <span className="text-[10px] text-slate-400 block mb-1">EIP-712 Signature:</span>
                  <code className="block truncate rounded-lg bg-black/50 p-2 font-mono text-[10px] text-blue-400">
                    {signedQuote.signature}
                  </code>
                </div>
              </div>
            )}
          </div>
        )}

        {currentAsset && activeTab === 'claim' && (
          <div className="mt-5 space-y-4">
            <div className={`rounded-2xl border p-4 ${isDark ? 'bg-slate-950/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <p className="text-xs leading-relaxed text-slate-300">
                {isRtl
                  ? `شما می‌توانید سهام ${currentAsset.faName} خریداری‌شده در حساب سایت خود را مستقیماً به توکن استاندارد $${currentAsset.tokenSymbol} روی شبکه BSC تبدیل کرده و در کیف‌پول شخصی (TrustWallet / MetaMask) نگهداری یا در صرافی‌ها معامله کنید.`
                  : `Convert your platform ${currentAsset.assetId} shares into self-custody $${currentAsset.tokenSymbol} (BEP-20) tokens in your personal Web3 wallet.`}
              </p>
              <p className="text-xs font-bold text-amber-400 mt-2">
                {isRtl
                  ? `موجودی فعلی شما در سایت: ${userHoldingShares.toLocaleString()} سهم ${currentAsset.assetId}`
                  : `Your current site balance: ${userHoldingShares.toLocaleString()} ${currentAsset.assetId} shares`}
              </p>
            </div>

            {!isLoggedIn ? (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs font-bold text-amber-300">
                {isRtl
                  ? 'برای برداشت سهام داخل سایت به کیف‌پول شخصی، ابتدا وارد حساب کاربری خود شوید.'
                  : 'Please sign in to your account to withdraw platform shares to your personal Web3 wallet.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-400 mb-1.5">
                    {isRtl ? 'آدرس کیف‌پول شخصی مقصد (BSC BEP-20 0x…)' : 'Destination Personal Wallet (BSC 0x…)'}
                  </label>
                  <input
                    type="text"
                    placeholder="0x…"
                    value={walletAddress}
                    onChange={(e) => setWalletAddress(e.target.value)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-xs ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-400 mb-1.5">
                    {isRtl ? 'تعداد سهام جهت تبدیل' : 'Shares to Convert'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, userHoldingShares)}
                    value={claimShares}
                    onChange={(e) => setClaimShares(e.target.value)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm font-black ${
                      isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
              </div>
            )}

            {isLoggedIn && (
              <button
                type="button"
                disabled={loading || userHoldingShares <= 0}
                onClick={() => void handleClaimToWallet()}
                className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-3 text-xs font-black text-white"
              >
                {isRtl
                  ? `صدور گواهی انتقال آن‌چین $${currentAsset.tokenSymbol} به کیف‌پول شخصی`
                  : `Withdraw as $${currentAsset.tokenSymbol} to Personal Wallet`}
              </button>
            )}

            {claimResult && (
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-2 text-xs">
                <p className="font-black text-emerald-400">
                  {isRtl
                    ? `حواله آن‌چین برای ${claimResult.tokenAmount} $${claimResult.tokenSymbol} صادر شد!`
                    : `Claim Voucher Issued for ${claimResult.tokenAmount} $${claimResult.tokenSymbol}!`}
                </p>
                <p className="font-mono text-[11px] text-slate-300 break-all">
                  Voucher ID: {claimResult.voucherId}
                </p>
                <p className="font-mono text-[10px] text-slate-400 break-all">
                  Signature: {claimResult.signature}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
