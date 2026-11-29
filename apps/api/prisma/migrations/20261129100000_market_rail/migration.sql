-- Temir yo'l yuk so'rovi (board = 'RAIL'): yo'nalish, vagon turi va soni, qanday yordam kerak. Egasi qarori 2026-11-29.
ALTER TABLE "MarketRequest" ADD COLUMN "direction" TEXT;
ALTER TABLE "MarketRequest" ADD COLUMN "wagonType" TEXT;
ALTER TABLE "MarketRequest" ADD COLUMN "wagonsCount" INTEGER;
ALTER TABLE "MarketRequest" ADD COLUMN "needs" TEXT[] DEFAULT ARRAY[]::TEXT[];
