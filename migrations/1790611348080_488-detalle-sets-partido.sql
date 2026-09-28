-- Up Migration

-- Issue #488: desglose de puntos por set de "Últimos resultados"
-- (Deportista), p. ej. "20-25 / 25-17 / 18-25 / 25-23 / 12-15" debajo del
-- marcador en sets. Continúa el mismo criterio "favor/contra" (perspectiva
-- del equipo propio, no local/visitante) que `partidos.sets_favor`/
-- `sets_contra` (issue #467). El análisis #291 dejó "puntos por set" fuera
-- de esa issue a propósito, pendiente de la futura acta de partido (issue
-- #281, épica #24 — dorsal de juego, resultado introducido a mano por el
-- entrenador); esto no es esa acta: son solo los puntos por set que FMVB ya
-- devuelve tal cual en `getPartidosByJornada`
-- (`puntos_local_juego_1..5`/`puntos_visitante_juego_1..5`) para un partido
-- sincronizado, sin ningún flujo de introducción manual. 5 pares de columna
-- (máximo de sets en un partido de voleibol), no una tabla ni una columna
-- jsonb — mismo criterio de columnas planas ya establecido en `partidos`
-- para esta tabla (`sets_favor`/`sets_contra`), sin precedente de jsonb en
-- el resto del esquema. `NULL` en partidos manuales/amistosos, o en un
-- partido sincronizado sin este detalle (proveedor distinto de FMVB, o
-- partido `finalizado` sincronizado antes de esta issue).
ALTER TABLE "public"."partidos" ADD COLUMN "set1_favor" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set1_contra" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set2_favor" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set2_contra" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set3_favor" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set3_contra" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set4_favor" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set4_contra" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set5_favor" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "set5_contra" integer;

-- Down Migration

ALTER TABLE "public"."partidos" DROP COLUMN "set1_favor";
ALTER TABLE "public"."partidos" DROP COLUMN "set1_contra";
ALTER TABLE "public"."partidos" DROP COLUMN "set2_favor";
ALTER TABLE "public"."partidos" DROP COLUMN "set2_contra";
ALTER TABLE "public"."partidos" DROP COLUMN "set3_favor";
ALTER TABLE "public"."partidos" DROP COLUMN "set3_contra";
ALTER TABLE "public"."partidos" DROP COLUMN "set4_favor";
ALTER TABLE "public"."partidos" DROP COLUMN "set4_contra";
ALTER TABLE "public"."partidos" DROP COLUMN "set5_favor";
ALTER TABLE "public"."partidos" DROP COLUMN "set5_contra";
