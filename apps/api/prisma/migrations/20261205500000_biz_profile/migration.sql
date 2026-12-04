-- Biznes profillar (2026-12-05): ekspeditor tafsilotlari, narx ro'yxati, baholar va 0-100 ball, admin tasdig'i.
-- Mavjud profillar ACTIVE qoladi; yangilari PENDING bilan yaratiladi (admin tasdiqlaydi).
ALTER TABLE "ServiceProfile" ALTER COLUMN "status" SET DEFAULT 'PENDING';
ALTER TABLE "ServiceProfile" ADD COLUMN "reviewNote" TEXT;
ALTER TABLE "ServiceProfile" ADD COLUMN "details" JSONB;
ALTER TABLE "ServiceProfile" ADD COLUMN "prices" JSONB;
ALTER TABLE "ServiceProfile" ADD COLUMN "ratingAvg" DOUBLE PRECISION;
ALTER TABLE "ServiceProfile" ADD COLUMN "ratingCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ServiceProfile" ADD COLUMN "score" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "ServiceProfile_status_score_idx" ON "ServiceProfile"("status", "score");

CREATE TABLE "ServiceProfileReview" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "text" TEXT,
    "reply" TEXT,
    "repliedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ServiceProfileReview_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ServiceProfileReview_profileId_userId_key" ON "ServiceProfileReview"("profileId", "userId");
CREATE INDEX "ServiceProfileReview_profileId_createdAt_idx" ON "ServiceProfileReview"("profileId", "createdAt");
ALTER TABLE "ServiceProfileReview" ADD CONSTRAINT "ServiceProfileReview_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "ServiceProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceProfileReview" ADD CONSTRAINT "ServiceProfileReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
