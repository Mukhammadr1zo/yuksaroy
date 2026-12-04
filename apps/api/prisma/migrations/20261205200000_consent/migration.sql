-- Oferta va shaxsga doir ma'lumotlarga rozilik jurnali (egasi qarori 2026-12-05). Faqat yangi jadval.
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "chatId" BIGINT,
    "version" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Consent_userId_version_idx" ON "Consent"("userId", "version");
CREATE INDEX "Consent_chatId_version_idx" ON "Consent"("chatId", "version");
