-- CreateTable
CREATE TABLE "SiteVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tehranDate" TEXT NOT NULL,
    "visitorHash" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "SiteVisit_tehranDate_idx" ON "SiteVisit"("tehranDate");

-- CreateIndex
CREATE INDEX "SiteVisit_tehranDate_visitorHash_idx" ON "SiteVisit"("tehranDate", "visitorHash");
