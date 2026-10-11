-- Up Migration

-- Techdebt #738: los escudos de los clubes de las competiciones (equipos
-- propios, rivales y filas de clasificación) se guardan en la aplicación en
-- vez de pedirlos a la federación en cada uso. Un PNG normalizado por club
-- en el bucket `escudos` (`<proveedor>/<clubIdExterno>.png`) y una fila por
-- club en `escudos_clubes`; la lógica vive en lib/competiciones/escudosGuardados.ts.
--
-- Sin refresco: un escudo guardado no se vuelve a pedir nunca. Un club del
-- que la federación no devolvió escudo (`url` NULL) solo se reintenta pasado
-- un plazo desde `intentado_en`. Para recoger un escudo cambiado, borrar su
-- fila y su fichero (docs/DATABASE.md).
--
-- Sin `club_id`: el escudo es de la federación, no de un club de la app, y
-- lo comparten todos los clubes de la misma base de datos.
CREATE TABLE "public"."escudos_clubes" (
    "proveedor_code" "text" NOT NULL,
    "club_id_externo" "text" NOT NULL,
    "url" "text",
    "descargado_en" timestamp with time zone,
    "intentado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "escudos_clubes_pkey" PRIMARY KEY ("proveedor_code", "club_id_externo"),
    CONSTRAINT "escudos_clubes_descargado_check" CHECK ((("url" IS NULL) = ("descargado_en" IS NULL)))
);

-- Mismo patrón que intentos_acceso: solo la app (servidor), nunca PostgREST.
ALTER TABLE "public"."escudos_clubes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."escudos_clubes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."escudos_clubes" TO "anon", "authenticated" USING (false);

-- La web pública (#728) lee los escudos ya guardados, nunca la federación.
CREATE VIEW "public"."web_publica_escudos" AS
SELECT "proveedor_code", "club_id_externo", "url"
FROM "public"."escudos_clubes"
WHERE "url" IS NOT NULL;

REVOKE ALL ON "public"."web_publica_escudos" FROM PUBLIC, "anon", "authenticated";
GRANT SELECT ON "public"."web_publica_escudos" TO "web_publica";

-- Bucket público, mismo motivo que `club` (#672): un escudo no es un dato
-- personal y se pinta también sin sesión (web pública). Sin policy de
-- SELECT sobre storage.objects (un bucket público sirve por URL sin ella).
-- Solo sube la app con la service role. Idempotente, como la de #308.
INSERT INTO "storage"."buckets" ("id", "name", "public")
VALUES ('escudos', 'escudos', true)
ON CONFLICT ("id") DO NOTHING;

-- Down Migration

-- El bucket no se borra: con objetos dentro Supabase no deja hacerlo por SQL
-- (ver la migración de la techdebt #574); se vacía y borra a mano si hace falta.

DROP VIEW "public"."web_publica_escudos";
DROP TABLE "public"."escudos_clubes";
