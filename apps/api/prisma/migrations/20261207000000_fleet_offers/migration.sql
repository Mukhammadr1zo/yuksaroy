-- Vagon operatori (2026-12-07): bo'sh vagon e'lonlari va sutkalik stavka (turib qolish zarari).
ALTER TABLE "Organization" ADD COLUMN "fleetRates" JSONB;

CREATE TABLE "FleetOffer" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "station" TEXT NOT NULL,
    "stationId" TEXT,
    "rju" TEXT,
    "rod" TEXT,
    "count" INTEGER NOT NULL,
    "readyOn" DATE NOT NULL,
    "toText" TEXT,
    "priceSom" INTEGER,
    "note" TEXT,
    "phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "notified" INTEGER NOT NULL DEFAULT 0,
    "views" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "FleetOffer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "FleetOffer_status_expiresAt_idx" ON "FleetOffer"("status", "expiresAt");
CREATE INDEX "FleetOffer_orgId_createdAt_idx" ON "FleetOffer"("orgId", "createdAt");
ALTER TABLE "FleetOffer" ADD CONSTRAINT "FleetOffer_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
