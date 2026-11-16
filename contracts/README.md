# RwaStocks Smart Contracts (`$rFMELI` & `RwaPrimaryVault`)

## 1. Compiler & BscScan Verification Settings
- **Compiler Version:** `v0.8.24+commit.e11b9ed9`
- **Optimization:** `Enabled` (`200` runs)
- **EVM Version:** `shanghai` / `default`
- **License:** `MIT`

## 2. Contracts Overview
- **`contracts/RwaStockToken.sol` (`$rFMELI`):**
  - Pure `BEP-20` + `EIP-2612 Permit` token with `18` decimals.
  - **0% transfer tax** and **no transfer whitelist/blacklist**, ensuring 100/100 compatibility with *GoPlus*, *TokenSniffer*, *TrustWallet*, *MetaMask*, *PancakeSwap v3*, and CEX hot-wallet sweeps.
  - Hard on-chain supply cap (`backedSupplyCap`) strictly bound to Samat brokerage custody shares (`5,350` initial shares of `FMELI`).
  - Accumulating Backing Ratio (`backingRatioBps`, initialized to `10000` = `1.0000` share per token) to compound cash dividends (DPS) and bonus shares without rebasing.
- **`contracts/RwaPrimaryVault.sol`:**
  - Verifies EIP-712 quotes signed by the `rwastocks.online` oracle for gasless price updates, atomic `USDT <-> rFMELI` swaps, and custodial-to-wallet share withdrawals.

## 3. One-Click Deployment & Reserve Sync
You can deploy `$rFMELI` and sync `backedSupplyCap` directly from the **Admin Panel (`RWA Reserves & Token Sync` tab)** using `MetaMask` or `Safe Multisig` without storing any admin private key on the server.
