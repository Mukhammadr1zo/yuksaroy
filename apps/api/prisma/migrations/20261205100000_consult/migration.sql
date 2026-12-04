-- Konsultatsiya va Hamroh so'rovlari (bot orqali), egasi qarori 2026-12-05. Faqat yangi jadvallar.
CREATE SEQUENCE consult_no_seq START 1001;

CREATE TABLE "Consult" (
    "id" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INTAKE',
    "chatId" BIGINT NOT NULL,
    "userId" TEXT,
    "lang" TEXT NOT NULL DEFAULT 'uz',
    "brief" JSONB,
    "summary" TEXT,
    "category" TEXT,
    "urgency" TEXT,
    "priceTiyin" BIGINT,
    "rating" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "Consult_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Consult_no_key" ON "Consult"("no");
CREATE INDEX "Consult_chatId_status_idx" ON "Consult"("chatId", "status");
CREATE INDEX "Consult_userId_idx" ON "Consult"("userId");

CREATE TABLE "ConsultMessage" (
    "id" TEXT NOT NULL,
    "consultId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ConsultMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ConsultMessage_consultId_createdAt_idx" ON "ConsultMessage"("consultId", "createdAt");
ALTER TABLE "ConsultMessage" ADD CONSTRAINT "ConsultMessage_consultId_fkey" FOREIGN KEY ("consultId") REFERENCES "Consult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
