-- Up Migration

-- Issue #467 (pestaña "Resultados" del detalle de Clasificación): adelanta
-- una porción mínima del "resultado, marcador" que el análisis #291 dejó
-- pendiente de la futura acta de partido (docs/TODO.md) — solo el marcador
-- en sets, no puntos por set ni dorsal de juego, que sí esperan a esa acta.
-- Nombrado "favor/contra" (no "local/visitante"): `partidos.rival` ya
-- normaliza a la perspectiva del equipo propio (igual que hace
-- `FMVBAdapter.getFixtures`), así que el marcador sigue el mismo criterio en
-- vez de obligar a cruzar con `es_local` para saber quién ganó.
ALTER TABLE "public"."partidos" ADD COLUMN "sets_favor" integer;
ALTER TABLE "public"."partidos" ADD COLUMN "sets_contra" integer;

-- Down Migration

ALTER TABLE "public"."partidos" DROP COLUMN "sets_favor";
ALTER TABLE "public"."partidos" DROP COLUMN "sets_contra";
