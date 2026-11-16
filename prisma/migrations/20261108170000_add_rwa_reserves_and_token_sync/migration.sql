-- Add RWA custody reserve & on-chain token synchronization columns to Asset
ALTER TABLE "Asset" ADD COLUMN "fundedShares" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Asset" ADD COLUMN "tokenSymbol" TEXT;
ALTER TABLE "Asset" ADD COLUMN "tokenChain" TEXT NOT NULL DEFAULT 'BSC';
ALTER TABLE "Asset" ADD COLUMN "tokenChainId" INTEGER NOT NULL DEFAULT 56;
ALTER TABLE "Asset" ADD COLUMN "tokenContractAddress" TEXT;
ALTER TABLE "Asset" ADD COLUMN "vaultContractAddress" TEXT;
ALTER TABLE "Asset" ADD COLUMN "tokenDecimals" INTEGER NOT NULL DEFAULT 18;
ALTER TABLE "Asset" ADD COLUMN "backingRatioBps" INTEGER NOT NULL DEFAULT 10000;
ALTER TABLE "Asset" ADD COLUMN "onChainCapShares" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Asset" ADD COLUMN "onChainSupply" REAL NOT NULL DEFAULT 0;
ALTER TABLE "Asset" ADD COLUMN "latestProofHash" TEXT;
ALTER TABLE "Asset" ADD COLUMN "latestProofNote" TEXT;
ALTER TABLE "Asset" ADD COLUMN "lastSyncTxHash" TEXT;
ALTER TABLE "Asset" ADD COLUMN "reserveSyncedAt" DATETIME;

-- Seed initial fundedShares and token symbols on existing rows
UPDATE "Asset" SET "fundedShares" = 5350, "tokenSymbol" = 'rFMELI', "onChainCapShares" = 5350, "latestProofHash" = '0x8f4e2c9d1b6a7035e21c04b9f8d3a5127e6c90b4a1d2f3e4c5b6a79801234567', "latestProofNote" = 'Samat Custody Verified: 5,350 FMELI Shares' WHERE "id" = 'FMELI' AND "fundedShares" = 0;
UPDATE "Asset" SET "fundedShares" = 10800, "tokenSymbol" = 'rFARS', "onChainCapShares" = 10800, "latestProofHash" = '0x1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f801', "latestProofNote" = 'Samat Custody Verified: 10,800 FARS Shares' WHERE "id" = 'FARS' AND "fundedShares" = 0;
UPDATE "Asset" SET "fundedShares" = 1995, "tokenSymbol" = 'rNARENJ', "onChainCapShares" = 1995, "latestProofHash" = '0x2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f80902', "latestProofNote" = 'Samat Custody Verified: 1,995 NARENJ Units' WHERE "id" = 'NARENJ' AND "fundedShares" = 0;
UPDATE "Asset" SET "fundedShares" = 19010, "tokenSymbol" = 'rSHTRAN', "onChainCapShares" = 19010, "latestProofHash" = '0x3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a03', "latestProofNote" = 'Samat Custody Verified: 19,010 SHTRAN Shares' WHERE "id" = 'SHTRAN' AND "fundedShares" = 0;
UPDATE "Asset" SET "fundedShares" = 34700, "tokenSymbol" = 'rSHASTA', "onChainCapShares" = 34700, "latestProofHash" = '0x4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b04', "latestProofNote" = 'Samat Custody Verified: 34,700 SHASTA Shares' WHERE "id" = 'SHASTA' AND "fundedShares" = 0;

-- CreateTable ReserveAttestation
CREATE TABLE "ReserveAttestation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assetId" TEXT NOT NULL,
    "fundedShares" INTEGER NOT NULL,
    "backingRatioBps" INTEGER NOT NULL DEFAULT 10000,
    "proofHash" TEXT NOT NULL,
    "proofNote" TEXT NOT NULL,
    "txHash" TEXT,
    "chainId" INTEGER NOT NULL DEFAULT 56,
    "contractAddress" TEXT,
    "adminUserId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ReserveAttestation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable TokenClaimRequest
CREATE TABLE "TokenClaimRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "walletAddress" TEXT NOT NULL,
    "shares" INTEGER NOT NULL,
    "tokenAmount" REAL NOT NULL,
    "voucherId" TEXT NOT NULL,
    "signature" TEXT NOT NULL,
    "expiry" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "txHash" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "TokenClaimRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TokenClaimRequest_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ReserveAttestation_assetId_createdAt_idx" ON "ReserveAttestation"("assetId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TokenClaimRequest_voucherId_key" ON "TokenClaimRequest"("voucherId");

-- CreateIndex
CREATE INDEX "TokenClaimRequest_userId_createdAt_idx" ON "TokenClaimRequest"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "TokenClaimRequest_assetId_status_idx" ON "TokenClaimRequest"("assetId", "status");
