import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Coins,
  Copy,
  Database,
  ExternalLink,
  Layers,
  Link2,
  RefreshCw,
  Rocket,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet
} from 'lucide-react';
import {
  ApiError,
  fetchAdminAssets,
  fetchAdminAudit,
  fetchAdminDeployTokenPayload,
  fetchAdminDeposits,
  fetchAdminMintCalldata,
  fetchAdminOverview,
  fetchAdminTrades,
  fetchAdminUsers,
  reviewAdminDeposit,
  setAdminUserRole,
  setAdminUserStatus,
  updateAdminAssetReserve,
  type AdminAssetRow,
  type AdminAuditRow,
  type AdminDepositRow,
  type AdminOverview,
  type AdminTradeRow,
  type AdminUserRow
} from '../lib/api';

interface AdminPanelProps {
  theme: 'dark' | 'light';
  currentRole: string;
}

type AdminTab = 'overview' | 'assets' | 'deposits' | 'users' | 'trades' | 'audit';

const ADMIN_ROLES = ['USER', 'SUPER_ADMIN', 'FINANCE_ADMIN', 'ASSET_ADMIN', 'SUPPORT_ADMIN'];

type ReserveFormState = {
  fundedShares: string;
  backingRatioBps: string;
  tokenSymbol: string;
  tokenChainId: number;
  tokenContractAddress: string;
  vaultContractAddress: string;
  proofNote: string;
  mintToAddress: string;
  mintAmount: string;
};

declare global {
  interface Window {
    ethereum?: {
      request: (args: { method: string; params?: unknown[] }) => Promise<any>;
    };
  }
}

async function ensureWalletChain(targetChainId: number): Promise<string> {
  if (!window.ethereum) {
    throw new Error('MetaMask or Web3 wallet extension not detected in browser.');
  }
  const accounts = (await window.ethereum.request({
    method: 'eth_requestAccounts'
  })) as string[];
  const account = accounts?.[0];
  if (!account) {
    throw new Error('No wallet account connected.');
  }

  const hexChainId = targetChainId === 97 ? '0x61' : '0x38';
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: hexChainId }]
    });
  } catch (switchErr: any) {
    if (switchErr?.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [
          targetChainId === 97
            ? {
                chainId: '0x61',
                chainName: 'BNB Smart Chain Testnet',
                nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
                rpcUrls: ['https://data-seed-prebsc-1-s1.binance.org:8545'],
                blockExplorerUrls: ['https://testnet.bscscan.com']
              }
            : {
                chainId: '0x38',
                chainName: 'BNB Smart Chain Mainnet',
                nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
                rpcUrls: ['https://bsc-dataseed.binance.org'],
                blockExplorerUrls: ['https://bscscan.com']
              }
        ]
      });
    } else {
      throw switchErr;
    }
  }

  return account;
}

async function waitForReceiptAddress(txHash: string, maxAttempts = 25): Promise<string | null> {
  if (!window.ethereum) return null;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    const receipt = await window.ethereum.request({
      method: 'eth_getTransactionReceipt',
      params: [txHash]
    });
    if (receipt && receipt.contractAddress) {
      return String(receipt.contractAddress);
    }
    if (receipt && receipt.status === '0x0') {
      throw new Error('On-chain deployment transaction reverted.');
    }
  }
  return null;
}

export default function AdminPanel({ theme, currentRole }: AdminPanelProps) {
  const [tab, setTab] = useState<AdminTab>('assets');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [trades, setTrades] = useState<AdminTradeRow[]>([]);
  const [assets, setAssets] = useState<AdminAssetRow[]>([]);
  const [audit, setAudit] = useState<AdminAuditRow[]>([]);
  const [deposits, setDeposits] = useState<AdminDepositRow[]>([]);
  const [forms, setForms] = useState<Record<string, ReserveFormState>>({});
  const [adminWallet, setAdminWallet] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState('');

  const isDark = theme === 'dark';
  const canManageUsers = currentRole === 'SUPER_ADMIN';
  const canReviewDeposits = currentRole === 'SUPER_ADMIN' || currentRole === 'FINANCE_ADMIN';
  const canManageAssets = currentRole === 'SUPER_ADMIN' || currentRole === 'ASSET_ADMIN';

  const cardClass = useMemo(
    () => (isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-white border-slate-200'),
    [isDark]
  );

  const syncFormsFromAssets = (rows: AdminAssetRow[]) => {
    setForms((prev) => {
      const next: Record<string, ReserveFormState> = { ...prev };
      for (const item of rows) {
        next[item.id] = {
          fundedShares: String(item.fundedShares ?? 0),
          backingRatioBps: String(item.backingRatioBps ?? 10000),
          tokenSymbol: item.tokenSymbol || `r${item.id}`,
          tokenChainId: item.tokenChainId || 56,
          tokenContractAddress: item.tokenContractAddress || '',
          vaultContractAddress: item.vaultContractAddress || '',
          proofNote:
            item.latestProofNote ||
            `Samat Custody Verified: ${item.fundedShares.toLocaleString()} ${item.id} Shares`,
          mintToAddress: prev[item.id]?.mintToAddress || adminWallet || '',
          mintAmount: prev[item.id]?.mintAmount || String(item.fundedShares ?? 100)
        };
      }
      return next;
    });
  };

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextOverview, nextUsers, nextTrades, nextAssets, nextAudit, nextDeposits] =
        await Promise.all([
          fetchAdminOverview(),
          fetchAdminUsers(),
          fetchAdminTrades(),
          fetchAdminAssets(),
          fetchAdminAudit(),
          fetchAdminDeposits()
        ]);
      // Put FMELI first in the list for fast pilot access
      const sortedAssets = [...nextAssets].sort((a, b) =>
        a.id === 'FMELI' ? -1 : b.id === 'FMELI' ? 1 : a.id.localeCompare(b.id)
      );
      setOverview(nextOverview);
      setUsers(nextUsers);
      setTrades(nextTrades);
      setAssets(sortedAssets);
      syncFormsFromAssets(sortedAssets);
      setAudit(nextAudit);
      setDeposits(nextDeposits);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const connectAdminWallet = async () => {
    setError('');
    try {
      const account = await ensureWalletChain(56);
      setAdminWallet(account);
      setNotice(`Connected Admin Wallet: ${account}`);
    } catch (err: any) {
      setError(err?.message || 'Could not connect Web3 wallet.');
    }
  };

  const updateFormField = (
    assetId: string,
    field: keyof ReserveFormState,
    value: string | number
  ) => {
    setForms((prev) => ({
      ...prev,
      [assetId]: {
        ...prev[assetId],
        [field]: value
      }
    }));
  };

  const handleSaveReserve = async (asset: AdminAssetRow, markOnChainSynced = false, syncTxHash?: string) => {
    if (!canManageAssets) return;
    const form = forms[asset.id];
    if (!form) return;

    setBusyId(asset.id);
    setError('');
    setNotice('');
    try {
      await updateAdminAssetReserve(asset.id, {
        fundedShares: Number(form.fundedShares),
        backingRatioBps: Number(form.backingRatioBps),
        tokenSymbol: form.tokenSymbol.trim(),
        tokenChainId: Number(form.tokenChainId),
        tokenContractAddress: form.tokenContractAddress.trim(),
        vaultContractAddress: form.vaultContractAddress.trim(),
        proofNote: form.proofNote.trim(),
        syncTxHash,
        markOnChainSynced
      });
      setNotice(
        markOnChainSynced
          ? `${asset.id} reserve & on-chain cap synced (${Number(form.fundedShares).toLocaleString()} shares).`
          : `${asset.id} Samat custody reserve saved (${Number(form.fundedShares).toLocaleString()} shares) & new Proof Hash generated.`
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update asset reserve.');
    } finally {
      setBusyId('');
    }
  };

  const handleDeployTokenContract = async (asset: AdminAssetRow) => {
    if (!canManageAssets) return;
    const form = forms[asset.id];
    const targetChainId = form?.tokenChainId || 56;

    setBusyId(`deploy-${asset.id}`);
    setError('');
    setNotice('');
    try {
      // First save any pending reserve edits so proofHash & fundedShares are up to date
      await updateAdminAssetReserve(asset.id, {
        fundedShares: Number(form.fundedShares),
        backingRatioBps: Number(form.backingRatioBps),
        tokenSymbol: form.tokenSymbol.trim(),
        tokenChainId: targetChainId,
        proofNote: form.proofNote.trim()
      });

      const fromAccount = await ensureWalletChain(targetChainId);
      setAdminWallet(fromAccount);

      const deployPayload = await fetchAdminDeployTokenPayload(asset.id, targetChainId);
      setNotice(
        `Confirm contract deployment for $${deployPayload.tokenSymbol} (Cap: ${deployPayload.initialBackedShares.toLocaleString()} shares) in your Web3 wallet…`
      );

      const txHash = (await window.ethereum!.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: fromAccount,
            data: deployPayload.deployBytecode
          }
        ]
      })) as string;

      setNotice(`Deployment tx broadcast (${txHash.slice(0, 12)}…). Waiting for BSC confirmation…`);
      const deployedAddress = await waitForReceiptAddress(txHash);

      await updateAdminAssetReserve(asset.id, {
        fundedShares: deployPayload.initialBackedShares,
        backingRatioBps: deployPayload.backingRatioBps,
        tokenSymbol: deployPayload.tokenSymbol,
        tokenChainId: targetChainId,
        tokenContractAddress: deployedAddress || form.tokenContractAddress,
        proofNote: deployPayload.proofNote,
        proofHash: deployPayload.proofHash,
        syncTxHash: txHash,
        markOnChainSynced: true
      });

      setNotice(
        deployedAddress
          ? `Successfully deployed $${deployPayload.tokenSymbol} at ${deployedAddress} (Cap synced: ${deployPayload.initialBackedShares.toLocaleString()} shares)!`
          : `Deployment tx sent (${txHash}). Once confirmed on BscScan, paste the contract address if not auto-detected.`
      );
      await load();
    } catch (err: any) {
      setError(err?.message || 'Contract deployment cancelled or failed.');
    } finally {
      setBusyId('');
    }
  };

  const handleSyncOnChainCap = async (asset: AdminAssetRow, mode: 'cap' | 'ratio') => {
    if (!canManageAssets) return;
    const form = forms[asset.id];
    const contractAddr = (form?.tokenContractAddress || asset.tokenContractAddress || '').trim();
    if (!contractAddr) {
      setError(`Deploy or enter the BEP-20 contract address for ${asset.id} first.`);
      return;
    }

    setBusyId(`sync-${asset.id}`);
    setError('');
    setNotice('');
    try {
      // Save latest DB values first to get fresh calldata & proofHash
      const { asset: savedAsset } = await updateAdminAssetReserve(asset.id, {
        fundedShares: Number(form.fundedShares),
        backingRatioBps: Number(form.backingRatioBps),
        tokenSymbol: form.tokenSymbol.trim(),
        tokenChainId: Number(form.tokenChainId),
        tokenContractAddress: contractAddr,
        vaultContractAddress: form.vaultContractAddress.trim(),
        proofNote: form.proofNote.trim()
      });

      const fromAccount = await ensureWalletChain(savedAsset.tokenChainId);
      setAdminWallet(fromAccount);

      const dataHex =
        mode === 'cap' ? savedAsset.calldata.updateCap : savedAsset.calldata.updateRatio;

      const txHash = (await window.ethereum!.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: fromAccount,
            to: contractAddr,
            data: dataHex
          }
        ]
      })) as string;

      await updateAdminAssetReserve(asset.id, {
        fundedShares: savedAsset.fundedShares,
        backingRatioBps: savedAsset.backingRatioBps,
        tokenSymbol: savedAsset.tokenSymbol,
        tokenChainId: savedAsset.tokenChainId,
        tokenContractAddress: contractAddr,
        vaultContractAddress: savedAsset.vaultContractAddress || '',
        proofNote: savedAsset.latestProofNote,
        proofHash: savedAsset.latestProofHash,
        syncTxHash: txHash,
        markOnChainSynced: true
      });

      setNotice(
        `On-chain ${mode === 'cap' ? 'Supply Cap' : 'Backing Ratio'} synced for $${savedAsset.tokenSymbol}! Tx: ${txHash}`
      );
      await load();
    } catch (err: any) {
      setError(err?.message || 'On-chain sync transaction failed.');
    } finally {
      setBusyId('');
    }
  };

  const handleMintTokensOnChain = async (asset: AdminAssetRow) => {
    if (!canManageAssets) return;
    const form = forms[asset.id];
    const toAddr = (form?.mintToAddress || adminWallet || '').trim();
    const amount = Number(form?.mintAmount || 0);

    setBusyId(`mint-${asset.id}`);
    setError('');
    setNotice('');
    try {
      const mintInfo = await fetchAdminMintCalldata(asset.id, toAddr, amount);
      const fromAccount = await ensureWalletChain(mintInfo.chainId);
      setAdminWallet(fromAccount);

      const txHash = (await window.ethereum!.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: fromAccount,
            to: mintInfo.contractAddress,
            data: mintInfo.calldata
          }
        ]
      })) as string;

      setNotice(`Minted ${amount.toLocaleString()} $${asset.tokenSymbol} to ${toAddr.slice(0, 8)}…! Tx: ${txHash}`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Mint transaction failed.');
    } finally {
      setBusyId('');
    }
  };

  const updateStatus = async (user: AdminUserRow) => {
    if (!canManageUsers) return;
    setBusyId(user.id);
    setError('');
    try {
      await setAdminUserStatus(user.id, !user.isActive);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update user status.');
    } finally {
      setBusyId('');
    }
  };

  const reviewDeposit = async (deposit: AdminDepositRow, status: 'APPROVED' | 'REJECTED') => {
    if (!canReviewDeposits || deposit.status !== 'PENDING') return;
    setBusyId(deposit.id);
    setError('');
    try {
      await reviewAdminDeposit(deposit.id, status);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not review deposit.');
    } finally {
      setBusyId('');
    }
  };

  const updateRole = async (user: AdminUserRow, role: string) => {
    if (!canManageUsers || role === user.role) return;
    setBusyId(user.id);
    setError('');
    try {
      await setAdminUserRole(user.id, role);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update user role.');
    } finally {
      setBusyId('');
    }
  };

  const nav: { id: AdminTab; label: string }[] = [
    { id: 'assets', label: 'RWA Reserves & Token Sync' },
    { id: 'overview', label: 'Overview' },
    { id: 'deposits', label: 'Deposits' },
    { id: 'users', label: 'Users' },
    { id: 'trades', label: 'Trades' },
    { id: 'audit', label: 'Audit Log' }
  ];

  return (
    <section className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-blue-500 text-xs font-black uppercase tracking-widest">
            <ShieldCheck size={16} />
            RWA Administration &amp; Reserve Oracle
          </div>
          <h1 className="text-2xl md:text-3xl font-black mt-2">Operations &amp; Token Sync Console</h1>
          <p className="text-slate-400 text-xs mt-1">
            Sync Samat brokerage stock reserves with on-chain BEP-20 supply caps, manage corporate actions (DPS/Bonus), and review users.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void connectAdminWallet()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400 px-4 py-2.5 text-xs font-black hover:bg-amber-500/25 transition-all"
          >
            <Wallet size={14} />
            {adminWallet
              ? `Admin Wallet: ${adminWallet.slice(0, 6)}…${adminWallet.slice(-4)}`
              : 'Connect Admin Wallet (BSC)'}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold ${cardClass}`}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs font-bold text-rose-400">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs font-bold text-emerald-400">
          {notice}
        </div>
      )}

      <div className={`flex flex-wrap gap-1 rounded-2xl border p-1.5 ${cardClass}`}>
        {nav.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all ${
              tab === item.id ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading && !overview ? (
        <div className={`rounded-3xl border p-12 text-center text-sm text-slate-400 ${cardClass}`}>
          Loading admin data…
        </div>
      ) : null}

      {tab === 'assets' && (
        <div className="space-y-5">
          <div className={`rounded-3xl border p-5 ${cardClass}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black flex items-center gap-2">
                  <Layers size={18} className="text-blue-500" />
                  Samat Brokerage Custody &amp; BEP-20 Supply Cap Synchronizer
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Whenever your brokerage share inventory increases (e.g. buying more FMELI in Samat), update the share count below and click{' '}
                  <strong className="text-blue-400">Sync On-Chain Cap</strong> to update the smart contract without redeploying.
                </p>
              </div>
              <a
                href="/api/rwa/reserves"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2 text-xs font-bold text-blue-400 hover:bg-blue-500/20"
              >
                <ExternalLink size={13} />
                Public Proof-of-Reserve JSON (/api/rwa/reserves)
              </a>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5">
            {assets.map((asset) => {
              const form = forms[asset.id] || {
                fundedShares: String(asset.fundedShares),
                backingRatioBps: String(asset.backingRatioBps),
                tokenSymbol: asset.tokenSymbol,
                tokenChainId: asset.tokenChainId || 56,
                tokenContractAddress: asset.tokenContractAddress || '',
                vaultContractAddress: asset.vaultContractAddress || '',
                proofNote: asset.latestProofNote || '',
                mintToAddress: adminWallet || '',
                mintAmount: String(asset.fundedShares)
              };

              const isPilotFmeli = asset.id === 'FMELI';
              const reserveUsdtValue = (Number(form.fundedShares || 0) * asset.price).toFixed(2);
              const sharesPerToken = (Number(form.backingRatioBps || 10000) / 10000).toFixed(4);
              const explorerBase =
                Number(form.tokenChainId) === 97
                  ? 'https://testnet.bscscan.com'
                  : 'https://bscscan.com';

              return (
                <div
                  key={asset.id}
                  className={`rounded-3xl border p-6 transition-all ${cardClass} ${
                    isPilotFmeli ? 'ring-2 ring-amber-500/40' : ''
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/50 pb-4">
                    <div className="flex items-start gap-3">
                      <div className="rounded-2xl bg-blue-600/15 border border-blue-500/30 px-3.5 py-2.5 font-mono text-sm font-black text-blue-400">
                        ${form.tokenSymbol || `r${asset.id}`}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-black">
                            {asset.id} — {asset.enName}
                          </h3>
                          {asset.faName && (
                            <span className="text-xs font-bold text-slate-400">({asset.faName})</span>
                          )}
                          {isPilotFmeli && (
                            <span className="rounded-full bg-amber-500/15 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-black text-amber-400">
                              PRIMARY RWA PILOT
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          Spot Price:{' '}
                          <strong className="font-mono text-white">
                            {asset.price.toFixed(6)} USDT
                          </strong>{' '}
                          • Total Samat Reserve Value:{' '}
                          <strong className="font-mono text-emerald-400">
                            ~${reserveUsdtValue} USDT
                          </strong>{' '}
                          • Backing Ratio:{' '}
                          <strong className="font-mono text-amber-400">
                            1 {form.tokenSymbol} = {sharesPerToken} {asset.id}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {asset.tokenContractAddress ? (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black ${
                            asset.isCapSynced
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                              : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                          }`}
                        >
                          <CheckCircle2 size={13} />
                          {asset.isCapSynced
                            ? `Synced on BSC (Cap: ${asset.onChainCapShares.toLocaleString()})`
                            : `Pending On-Chain Sync (DB: ${asset.fundedShares.toLocaleString()} vs Chain: ${asset.onChainCapShares.toLocaleString()})`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1 text-xs font-bold text-slate-300">
                          Ready for 1-Click BSC Deployment
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                        Samat Custody Shares (تعداد سهام در کارگزاری)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={form.fundedShares}
                        onChange={(e) => updateFormField(asset.id, 'fundedShares', e.target.value)}
                        className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm font-black ${
                          isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                        Backing Ratio BPS (10000 = 1.00 Share/Token)
                      </label>
                      <input
                        type="number"
                        min={1000}
                        step={100}
                        value={form.backingRatioBps}
                        onChange={(e) => updateFormField(asset.id, 'backingRatioBps', e.target.value)}
                        className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm font-black ${
                          isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                        Network &amp; Token Symbol
                      </label>
                      <div className="flex gap-2">
                        <select
                          value={form.tokenChainId}
                          onChange={(e) => updateFormField(asset.id, 'tokenChainId', Number(e.target.value))}
                          className={`rounded-xl border px-2.5 py-2.5 text-xs font-bold ${
                            isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                          }`}
                        >
                          <option value={56}>BSC Mainnet (56)</option>
                          <option value={97}>BSC Testnet (97)</option>
                        </select>
                        <input
                          type="text"
                          value={form.tokenSymbol}
                          onChange={(e) => updateFormField(asset.id, 'tokenSymbol', e.target.value)}
                          className={`w-full rounded-xl border px-3 py-2.5 font-mono text-xs font-black ${
                            isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                        BEP-20 Contract Address (0x…)
                      </label>
                      <input
                        type="text"
                        placeholder="0x… (Auto-filled on 1-click deploy)"
                        value={form.tokenContractAddress}
                        onChange={(e) => updateFormField(asset.id, 'tokenContractAddress', e.target.value)}
                        className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-xs ${
                          isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                        Custody Attestation Note (توضیح گواهی سمات / خرید سهام جدید)
                      </label>
                      <input
                        type="text"
                        value={form.proofNote}
                        onChange={(e) => updateFormField(asset.id, 'proofNote', e.target.value)}
                        className={`w-full rounded-xl border px-3.5 py-2 text-xs ${
                          isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1.5">
                        Cryptographic Proof-of-Reserve Hash (bytes32 Keccak-256)
                      </label>
                      <div className="flex items-center gap-2">
                        <code
                          className={`flex-1 truncate rounded-xl border px-3.5 py-2 font-mono text-[11px] ${
                            isDark ? 'bg-slate-950/90 border-slate-800 text-emerald-400' : 'bg-slate-100 border-slate-300 text-emerald-700'
                          }`}
                        >
                          {asset.latestProofHash}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(asset.latestProofHash);
                            setNotice(`Copied proofHash for ${asset.id}`);
                          }}
                          className="rounded-xl border border-slate-700 p-2 text-slate-400 hover:text-white"
                          title="Copy Proof Hash"
                        >
                          <Copy size={14} />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-800/50">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={!canManageAssets || busyId !== ''}
                        onClick={() => void handleSaveReserve(asset, false)}
                        className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 px-4 py-2.5 text-xs font-black text-white transition-all"
                      >
                        <Database size={14} />
                        1. Save Samat Reserve (DB + Proof Hash)
                      </button>

                      {!form.tokenContractAddress ? (
                        <button
                          type="button"
                          disabled={!canManageAssets || busyId !== ''}
                          onClick={() => void handleDeployTokenContract(asset)}
                          className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-4 py-2.5 text-xs font-black text-slate-950 transition-all"
                        >
                          <Rocket size={14} />
                          2. Deploy ${form.tokenSymbol} on BSC (1-Click Wallet)
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={!canManageAssets || busyId !== ''}
                            onClick={() => void handleSyncOnChainCap(asset, 'cap')}
                            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-4 py-2.5 text-xs font-black text-white transition-all"
                          >
                            <Link2 size={14} />
                            2. Sync On-Chain Cap ({Number(form.fundedShares).toLocaleString()} Shares)
                          </button>

                          <button
                            type="button"
                            disabled={!canManageAssets || busyId !== ''}
                            onClick={() => void handleSyncOnChainCap(asset, 'ratio')}
                            className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 px-3.5 py-2.5 text-xs font-black text-amber-400 transition-all"
                          >
                            <TrendingUp size={14} />
                            Sync DPS/Bonus Ratio ({form.backingRatioBps} bps)
                          </button>
                        </>
                      )}
                    </div>

                    {form.tokenContractAddress && (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Recipient 0x wallet…"
                          value={form.mintToAddress}
                          onChange={(e) => updateFormField(asset.id, 'mintToAddress', e.target.value)}
                          className={`w-44 rounded-xl border px-3 py-2 font-mono text-[11px] ${
                            isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                          }`}
                        />
                        <input
                          type="number"
                          min={1}
                          placeholder="Amount"
                          value={form.mintAmount}
                          onChange={(e) => updateFormField(asset.id, 'mintAmount', e.target.value)}
                          className={`w-24 rounded-xl border px-3 py-2 font-mono text-[11px] ${
                            isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
                          }`}
                        />
                        <button
                          type="button"
                          disabled={!canManageAssets || busyId !== ''}
                          onClick={() => void handleMintTokensOnChain(asset)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-500/15 hover:bg-blue-500/25 px-3.5 py-2 text-xs font-black text-blue-400"
                        >
                          <Coins size={13} />
                          Mint Tokens
                        </button>
                        <a
                          href={`${explorerBase}/address/${form.tokenContractAddress}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-[11px] font-bold text-slate-300 hover:text-white"
                        >
                          BscScan <ExternalLink size={12} />
                        </a>
                        {asset.id === 'FMELI' && (
                          <>
                            <a
                              href="https://pancakeswap.finance/swap?inputCurrency=0x55d398326f99059fF775485246999027B3197955&outputCurrency=0x18bdf9e47531e05bdc9dffc047cbaffd55d998b3&chain=bsc"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-[11px] font-black text-amber-400 hover:bg-amber-500/25"
                            >
                              PancakeSwap <ExternalLink size={12} />
                            </a>
                            <a
                              href="https://bscscan.com/address/0xf8e39535afc5220fb06936e5c27177f7462e70fe"
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-[11px] font-black text-emerald-400 hover:bg-emerald-500/25"
                            >
                              Pool (v3) <ExternalLink size={12} />
                            </a>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'overview' && overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ['Users', overview.totals.users, <Users size={17} />],
            ['Active Users', overview.totals.activeUsers, <Activity size={17} />],
            ['Trades', overview.totals.trades, <TrendingUp size={17} />],
            ['Assets', overview.totals.assets, <Database size={17} />],
            ['User Balances', `${overview.totals.userBalancesUsdt.toFixed(2)} USDT`, <Users size={17} />],
            ['Buy Volume', `${overview.totals.buyVolumeUsdt.toFixed(2)} USDT`, <TrendingUp size={17} />],
            ['Sell Volume', `${overview.totals.sellVolumeUsdt.toFixed(2)} USDT`, <TrendingUp size={17} />],
            ['Trading Fees', `${overview.totals.feesUsdt.toFixed(2)} USDT`, <ShieldCheck size={17} />]
          ].map(([label, value, icon]) => (
            <div key={String(label)} className={`rounded-3xl border p-5 ${cardClass}`}>
              <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                <span>{label as string}</span>
                <span className="text-blue-500">{icon as React.ReactNode}</span>
              </div>
              <p className="text-xl font-black mt-3">{value as React.ReactNode}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <div className={`rounded-3xl border overflow-hidden ${cardClass}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-800/60">
                <tr>
                  <th className="p-4 text-start">User</th>
                  <th className="p-4 text-start">Role</th>
                  <th className="p-4 text-end">Balance</th>
                  <th className="p-4 text-center">Status</th>
                  <th className="p-4 text-end">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {users.map((user) => (
                  <tr key={user.id}>
                    <td className="p-4">
                      <p className="font-bold">{user.name}</p>
                      <p className="text-[10px] text-slate-500 mt-1">{user.email}</p>
                    </td>
                    <td className="p-4">
                      <select
                        value={user.role}
                        onChange={(e) => void updateRole(user, e.target.value)}
                        disabled={!canManageUsers || busyId === user.id}
                        className={`rounded-lg border px-2 py-1.5 text-[10px] ${
                          isDark ? 'bg-slate-950 border-slate-800' : 'bg-white border-slate-200'
                        }`}
                      >
                        {ADMIN_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-4 text-end font-mono font-bold">
                      {user.usdtBalance.toFixed(2)} USDT
                    </td>
                    <td className="p-4 text-center">
                      <button
                        type="button"
                        onClick={() => void updateStatus(user)}
                        disabled={!canManageUsers || busyId === user.id}
                        className={`rounded-full px-3 py-1 text-[10px] font-black ${
                          user.isActive
                            ? 'bg-emerald-500/10 text-emerald-400'
                            : 'bg-rose-500/10 text-rose-400'
                        }`}
                      >
                        {user.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </button>
                    </td>
                    <td className="p-4 text-end text-slate-500 font-mono text-[10px]">
                      {new Date(user.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!canManageUsers && (
            <p className="p-4 text-[10px] text-slate-500 border-t border-slate-800/40">
              Only SUPER_ADMIN can change roles or account status.
            </p>
          )}
        </div>
      )}

      {tab === 'deposits' && (
        <div className={`rounded-3xl border overflow-hidden ${cardClass}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-800/60">
                <tr>
                  <th className="p-4 text-start">User</th>
                  <th className="p-4 text-start">Network / TxID</th>
                  <th className="p-4 text-end">Amount</th>
                  <th className="p-4 text-center">Status</th>
                  <th className="p-4 text-end">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {deposits.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      No deposit requests yet.
                    </td>
                  </tr>
                ) : (
                  deposits.map((deposit) => (
                    <tr key={deposit.id}>
                      <td className="p-4">
                        <p className="font-bold">{deposit.userName}</p>
                        <p className="text-[10px] text-slate-500 mt-1">{deposit.userEmail}</p>
                      </td>
                      <td className="p-4">
                        <p className="font-black text-blue-400">{deposit.network.toUpperCase()}</p>
                        <p className="text-[10px] font-mono text-slate-500 mt-1 break-all">
                          {deposit.txid}
                        </p>
                      </td>
                      <td className="p-4 text-end font-mono font-bold">
                        {deposit.amountUsdt.toFixed(2)} USDT
                      </td>
                      <td className="p-4 text-center">
                        <span
                          className={`rounded-full px-3 py-1 text-[10px] font-black ${
                            deposit.status === 'APPROVED'
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : deposit.status === 'REJECTED'
                                ? 'bg-rose-500/10 text-rose-400'
                                : 'bg-amber-500/10 text-amber-400'
                          }`}
                        >
                          {deposit.status}
                        </span>
                      </td>
                      <td className="p-4 text-end">
                        {deposit.status === 'PENDING' && canReviewDeposits ? (
                          <div className="inline-flex gap-2">
                            <button
                              type="button"
                              disabled={busyId === deposit.id}
                              onClick={() => void reviewDeposit(deposit, 'APPROVED')}
                              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[10px] font-black text-white"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === deposit.id}
                              onClick={() => void reviewDeposit(deposit, 'REJECTED')}
                              className="rounded-lg bg-rose-600 px-3 py-1.5 text-[10px] font-black text-white"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] text-slate-500">
                            {deposit.reviewedAt
                              ? new Date(deposit.reviewedAt).toLocaleString()
                              : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {!canReviewDeposits && (
            <p className="p-4 text-[10px] text-slate-500 border-t border-slate-800/40">
              Only SUPER_ADMIN or FINANCE_ADMIN can approve deposits.
            </p>
          )}
        </div>
      )}

      {tab === 'trades' && (
        <div className={`rounded-3xl border overflow-hidden ${cardClass}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-800/60">
                <tr>
                  <th className="p-4 text-start">User</th>
                  <th className="p-4 text-start">Trade</th>
                  <th className="p-4 text-end">Shares</th>
                  <th className="p-4 text-end">Gross</th>
                  <th className="p-4 text-end">Fee</th>
                  <th className="p-4 text-end">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/40">
                {trades.map((trade) => (
                  <tr key={trade.id}>
                    <td className="p-4">
                      <p className="font-bold">{trade.userName}</p>
                      <p className="text-[10px] text-slate-500">{trade.userEmail}</p>
                    </td>
                    <td className="p-4 font-bold">
                      <span className={trade.type === 'BUY' ? 'text-emerald-400' : 'text-amber-400'}>
                        {trade.type}
                      </span>{' '}
                      {trade.assetId}
                    </td>
                    <td className="p-4 text-end font-mono">{trade.shares.toLocaleString()}</td>
                    <td className="p-4 text-end font-mono">{trade.grossUsdt.toFixed(2)}</td>
                    <td className="p-4 text-end font-mono">{trade.feeUsdt.toFixed(2)}</td>
                    <td className="p-4 text-end text-[10px] text-slate-500">
                      {new Date(trade.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className={`rounded-3xl border divide-y divide-slate-800/40 ${cardClass}`}>
          {audit.length ? (
            audit.map((item) => (
              <div key={item.id} className="p-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-black text-blue-400">{item.action}</p>
                    <p className="text-xs mt-1">{item.description}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-500">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-[9px] text-slate-600 mt-2">
                  Admin: {item.adminUserId}
                  {item.targetUserId ? ` • Target: ${item.targetUserId}` : ''}
                </p>
              </div>
            ))
          ) : (
            <p className="p-8 text-center text-xs text-slate-500">No admin actions recorded yet.</p>
          )}
        </div>
      )}
    </section>
  );
}
