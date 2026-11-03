-- Up Migration

-- Feature #1062 (análisis #564): primer organizador que no es una federación.
-- ADS Sierra (Agrupación Deportiva de la Sierra) publica sus competiciones en
-- Clupik, que se lee de su web (lib/competiciones/proveedores/ClupikAdapter.ts).
--
-- - `adaptador = 'clupik'`: el lector de Clupik, que sirve para cualquier
--   organizador que use esa web con otra fila de esta tabla.
-- - `tipo = 'ads'`: no es una federación (sin catálogo de pabellones del club,
--   que es lo que distingue `tipo = 'federacion'`).
-- - `code` empieza por `clupik-`: es lo que dice de dónde pedir los
--   escudos (lib/competiciones/proveedores/construirAdaptador.ts), igual que
--   el `liga-<hex>` de las ligas.
-- - El logo es el del organizador, no el de Clupik: va en `logo_url`, un
--   fichero de `public/organizadores/`.
ALTER TABLE "public"."proveedores_competicion"
    DROP CONSTRAINT "proveedores_competicion_adaptador_check",
    ADD CONSTRAINT "proveedores_competicion_adaptador_check" CHECK (("adaptador" = ANY (ARRAY['manual'::"text", 'csv'::"text", 'fmvb'::"text", 'rfevb'::"text", 'liga'::"text", 'clupik'::"text"]))),
    DROP CONSTRAINT "proveedores_competicion_tipo_check",
    ADD CONSTRAINT "proveedores_competicion_tipo_check" CHECK (("tipo" = ANY (ARRAY['federacion'::"text", 'manual'::"text", 'csv'::"text", 'liga'::"text", 'ads'::"text"]))),
    ADD CONSTRAINT "proveedores_competicion_code_clupik_check" CHECK ((("adaptador" <> 'clupik'::"text") OR ("code" ~ '^clupik-[a-z0-9-]{1,40}$'::"text")));

INSERT INTO "public"."proveedores_competicion" ("code", "nombre", "descripcion", "tipo", "adaptador", "activo", "ofrece_acta", "logo_url")
VALUES ('clupik-ads-sierra', 'ADS Sierra', 'Agrupación Deportiva de la Sierra', 'ads', 'clupik', true, false, '/organizadores/ads-sierra.png');

-- Id del equipo propio en el organizador (`/team/<id>` de Clupik): Clupik no
-- asocia equipos a un club, así que se elige al enlazar la competición. `NULL`
-- en el resto de adaptadores, que reconocen al club por su id.
ALTER TABLE "public"."competiciones"
    ADD COLUMN "equipo_externo" "text",
    ADD CONSTRAINT "competiciones_equipo_externo_check" CHECK ((("equipo_externo" IS NULL) OR ("equipo_externo" ~ '^[0-9]{1,20}$'::"text")));

-- Down Migration

ALTER TABLE "public"."competiciones"
    DROP CONSTRAINT "competiciones_equipo_externo_check",
    DROP COLUMN "equipo_externo";

-- Fuera también lo que se haya sincronizado de ADS Sierra (`competiciones` es
-- ON DELETE RESTRICT sobre el proveedor).
DELETE FROM "public"."historial_sincronizaciones_competicion"
 WHERE "proveedor_id" IN (SELECT "id" FROM "public"."proveedores_competicion" WHERE "adaptador" = 'clupik');
DELETE FROM "public"."competiciones"
 WHERE "proveedor_id" IN (SELECT "id" FROM "public"."proveedores_competicion" WHERE "adaptador" = 'clupik');
DELETE FROM "public"."temporada_organizadores"
 WHERE "proveedor_id" IN (SELECT "id" FROM "public"."proveedores_competicion" WHERE "adaptador" = 'clupik');
DELETE FROM "public"."escudos_clubes" WHERE "proveedor_code" LIKE 'clupik-%';
DELETE FROM "public"."proveedores_competicion" WHERE "adaptador" = 'clupik';

ALTER TABLE "public"."proveedores_competicion"
    DROP CONSTRAINT "proveedores_competicion_code_clupik_check",
    DROP CONSTRAINT "proveedores_competicion_adaptador_check",
    ADD CONSTRAINT "proveedores_competicion_adaptador_check" CHECK (("adaptador" = ANY (ARRAY['manual'::"text", 'csv'::"text", 'fmvb'::"text", 'rfevb'::"text", 'liga'::"text"]))),
    DROP CONSTRAINT "proveedores_competicion_tipo_check",
    ADD CONSTRAINT "proveedores_competicion_tipo_check" CHECK (("tipo" = ANY (ARRAY['federacion'::"text", 'manual'::"text", 'csv'::"text", 'liga'::"text"])));
