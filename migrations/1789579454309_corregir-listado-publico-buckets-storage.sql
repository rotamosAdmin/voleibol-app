-- Up Migration

-- Issue #308 (avisos Supabase) — "Public Bucket Allows Listing" en los
-- buckets `incidencias` y `personas`: ambos son públicos (getPublicUrl(),
-- app/entrenador/incidencia/nueva/actions.ts y
-- app/admin/personas/actions.ts) y tenían una policy de SELECT amplia
-- (`USING (bucket_id = '<bucket>')`) sobre storage.objects que, además de
-- permitir leer un objeto conocido, permite LISTAR todos los ficheros del
-- bucket. Un bucket público no necesita esa policy para servir objetos por
-- URL — Supabase sirve `/storage/v1/object/public/<bucket>/<ruta>` sin
-- comprobar RLS — así que la policy solo aportaba superficie de listado
-- innecesaria. Confirmado que ningún código de la app hace `.list()` ni
-- lee vía cliente anon/authenticated (ambas subidas usan
-- `crearClienteSupabaseAdmin()`, que ignora RLS).
--
-- Ambos buckets y la policy de `incidencias` ya existen en Producción
-- (creados a mano desde el dashboard, fuera de cualquier migración — ver
-- docs/TODO.md). Solo el registro en `storage.buckets` falta en local
-- (Supabase local arranca con la policy heredada de la baseline congelada
-- en supabase/migrations/, pero sin el bucket en sí), y el bucket/policy
-- de `personas` no existe en local en absoluto. Los INSERT son
-- idempotentes (ON CONFLICT DO NOTHING) para no fallar en Producción.
INSERT INTO "storage"."buckets" ("id", "name", "public")
VALUES ('incidencias', 'incidencias', true), ('personas', 'personas', true)
ON CONFLICT ("id") DO NOTHING;

DROP POLICY IF EXISTS "Cualquiera puede ver fotos de incidencias" ON "storage"."objects";
DROP POLICY IF EXISTS "Cualquiera puede ver fotos de personas" ON "storage"."objects";

-- Down Migration

CREATE POLICY "Cualquiera puede ver fotos de incidencias" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING (("bucket_id" = 'incidencias'::"text"));

CREATE POLICY "Cualquiera puede ver fotos de personas" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING (("bucket_id" = 'personas'::"text"));
