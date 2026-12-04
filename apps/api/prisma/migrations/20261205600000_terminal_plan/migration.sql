-- Terminallar ro'yxati alohida obuna bilan ochiladi (egasi qarori 2026-11-29).
--
-- Yangi ruxsat TERMINAL: tushirish, yuklash, saqlash va bojxona ombori terminallari
-- ro'yxati va kartasi Mini App'da faqat shu obunachiga ko'rinadi. Bugungi telefon+vagon
-- obunasi unga tegmaydi, ya'ni bu alohida tarif.
--
-- Narx 49 000 so'm O'RINBOSAR: egasi narxni aytgach admin "Tariflar" sahifasida
-- o'zgartiriladi (migratsiya qayta yozilmaydi). Sxema o'zgarmaydi, faqat bitta qator.
-- ON CONFLICT: kod band bo'lsa (admin qo'lda yaratgan) migratsiya yiqilmasin.
INSERT INTO "Plan" ("id", "code", "name", "features", "priceMonthSom", "grants", "limits", "maxMonths", "sort", "active", "createdAt", "updatedAt")
VALUES (
  'plan_terminal',
  'terminal',
  jsonb_build_object('uz', 'Terminallar', 'ru', 'Терминалы', 'en', 'Terminals'),
  jsonb_build_object(
    'uz', jsonb_build_array('Tushirish, yuklash, saqlash va bojxona ombori terminallari ro''yxati', 'Terminal kartasi: joyi, tariflar, bugungi bo''sh joy', 'Xaritada terminallar'),
    'ru', jsonb_build_array('Список терминалов выгрузки, погрузки, хранения и СВХ', 'Карточка терминала: адрес, тарифы, свободные места сегодня', 'Терминалы на карте'),
    'en', jsonb_build_array('List of unloading, loading, storage and bonded terminals', 'Terminal card: location, tariffs, free slots today', 'Terminals on the map')
  ),
  49000,
  ARRAY['TERMINAL']::text[],
  NULL,
  12,
  5,
  true,
  now(),
  now()
)
ON CONFLICT DO NOTHING;
