# RwaStocks — Tokenized Iranian Equities (BEP-20 RWA Protocol)

RwaStocks (`https://rwastocks.online`) is a hybrid Real-World Asset (RWA) platform for blue-chip Tehran Stock Exchange (TSE) equities priced in **USDT** and backed 1:1 by physical shares held in verified Central Securities Depository (**Samat**) brokerage custody.

- **Live Platform:** [https://rwastocks.online](https://rwastocks.online)
- **Institutional Whitepaper (Web):** [https://rwastocks.online/whitepaper](https://rwastocks.online/whitepaper)
- **Institutional Whitepaper (PDF):** [https://rwastocks.online/RwaStocks-Whitepaper.pdf](https://rwastocks.online/RwaStocks-Whitepaper.pdf)
- **Live Proof-of-Reserve (PoR) Oracle API:** [https://rwastocks.online/api/rwa/reserves](https://rwastocks.online/api/rwa/reserves)

---

## Verified On-Chain Mainnet Registry (`$rFMELI` Pilot)

| Component | Mainnet Value / Identifier |
| :--- | :--- |
| **Token Name & Symbol** | **RwaStocks National Iranian Copper (`$rFMELI`)** |
| **Underlying Equity** | National Iranian Copper Industries (`FMELI` / ملی صنایع مس ایران) • TSETMC `35425587644337450` |
| **Blockchain Network** | **BNB Smart Chain Mainnet (`Chain ID: 56`)** — `BEP-20 / ERC-20 + EIP-2612 Permit` |
| **Verified Token Contract** | [`0x18bdf9e47531e05bdc9dffc047cbaffd55d998b3`](https://bscscan.com/token/0x18bdf9e47531e05bdc9dffc047cbaffd55d998b3) |
| **Deployment Tx Hash** | [`0xe7b1c3be0a047f88e5f62c7280b1f99f3d40c1f2d29f8dfb0a8d231d9c0aaf58`](https://bscscan.com/tx/0xe7b1c3be0a047f88e5f62c7280b1f99f3d40c1f2d29f8dfb0a8d231d9c0aaf58) |
| **PancakeSwap v3 Pool (`rFMELI/USDT`)** | [`0xf8e39535afc5220fb06936e5c27177f7462e70fe`](https://bscscan.com/address/0xf8e39535afc5220fb06936e5c27177f7462e70fe) (0.25% Fee Tier) |
| **Direct PancakeSwap Swap** | [Swap USDT ⇄ $rFMELI on PancakeSwap](https://pancakeswap.finance/swap?inputCurrency=0x55d398326f99059fF775485246999027B3197955&outputCurrency=0x18bdf9e47531e05bdc9dffc047cbaffd55d998b3&chain=bsc) |
| **Samat Custody & Supply Cap** | `5,350 FMELI Shares` = `5,350.00 $rFMELI` (`backingRatioBps = 10000`) |
| **Samat PoR Attestation Hash** | `0x0929b8e49e83ed0c0c8883b8cbd6b92ebca706df3c538951ac87b588398d4d1b` |

---

## Stack & Architecture

- **Frontend:** React 19 + Vite + Tailwind CSS
- **Backend & Reserve Oracle:** Express (`server.ts`), `rwaTokenService.ts`, `marketRates.ts` (Dual-source Nobitex + Wallex `USDT/IRR` rate + live `TSETMC` equity sync)
- **Database:** Prisma + SQLite (WAL mode enabled)
- **Smart Contracts (`contracts/`):**
  - [`contracts/RwaStockToken.sol`](./contracts/RwaStockToken.sol) — Pure `BEP-20` with `EIP-2612 permit`, `0%` transfer fee, hard `backedSupplyCap` bound to Samat custody, and non-rebasing accumulating `backingRatioBps` for corporate actions (dividends/bonus shares).
  - [`contracts/RwaPrimaryVault.sol`](./contracts/RwaPrimaryVault.sol) — Primary mint/redeem vault with `EIP-712` signed oracle quotes.

## Run Locally

Prerequisites: Node.js 20+

```bash
npm install
cp .env.example .env
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npm run dev
```

The app listens on `PORT` from `.env` (defaults to `3000`).

## Public Routes & APIs

- `/` — Home & Funded RWA Inventory
- `/market` — Assets Market & Live Charts
- `/stocks/fmeli`, `/stocks/fars`, `/stocks/shtran`, `/stocks/shasta`, `/stocks/narenj` — Dedicated instrument pages
- `/whitepaper` & `/RwaStocks-Whitepaper.pdf` — Institutional Technical Whitepaper v1.0
- `/about` & `/contact` — Company & Support
- `/api/rwa/reserves` — Live Proof-of-Reserve JSON Oracle (reconciles Samat custody shares with live BSC RPC `totalSupply()` and `backedSupplyCap()`)
- `/api/rwa/quote` — Signed `EIP-712` 60-second price quotes with automatic off-hours spread protection
- `/api/rwa/claim-to-wallet` — Self-custody `BEP-20` withdrawal vouchers
