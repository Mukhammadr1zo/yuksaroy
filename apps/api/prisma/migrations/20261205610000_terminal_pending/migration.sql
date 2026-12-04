-- Terminal moderatsiyasi (egasi qarori 2026-12-05, OLX modeli): egasi kiritgan terminal PENDING,
-- admin tasdiqlagach ACTIVE va ochiq joyda ko'rinadi. Mavjud ACTIVE qatorlar o'zgarmaydi.
ALTER TYPE "TerminalStatus" ADD VALUE IF NOT EXISTS 'PENDING' AFTER 'DRAFT';
