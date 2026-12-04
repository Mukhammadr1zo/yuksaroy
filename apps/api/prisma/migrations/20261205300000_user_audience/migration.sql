-- Mini App profili: mijoz yoki biznes (egasi qarori 2026-12-05). Faqat qo'shiladi, mavjud qatorlar o'zgarmaydi.
ALTER TABLE "User" ADD COLUMN "audience" TEXT;
ALTER TABLE "User" ADD COLUMN "bizKinds" TEXT[] DEFAULT ARRAY[]::TEXT[];
