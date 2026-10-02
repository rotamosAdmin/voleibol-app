-- Up Migration

-- Techdebt #590 (épica #572, Compliance RGPD, riesgo R5 de
-- compliance/06-analisis-riesgos-eipd.md): el bucket "incidencias" era
-- público — cualquiera con el enlace veía la foto sin autenticarse, y una
-- foto puede mostrar a una persona (incluso menores). Pasa a privado: la
-- app ya solo accede a él con la service role (`crearClienteSupabaseAdmin()`,
-- que ignora RLS), así que no hace falta ninguna policy nueva sobre
-- storage.objects — sin policy de SELECT, ni anon ni authenticated pueden
-- leerlo, y la URL pública `/object/public/incidencias/...` deja de servir.
UPDATE "storage"."buckets" SET "public" = false WHERE "id" = 'incidencias';

-- Se guarda la ruta del objeto dentro del bucket, no una URL: la URL
-- firmada (`createSignedUrl`) caduca y se genera bajo demanda en el
-- servidor. Se renombra la columna para que el nombre no mienta sobre lo
-- que contiene.
ALTER TABLE "public"."incidencias" RENAME COLUMN "foto_url" TO "foto_ruta";

-- Conversión de las filas existentes: el único escritor era
-- `crearIncidencia()` con `getPublicUrl()`, que da
-- `<SUPABASE_URL>/storage/v1/object/public/incidencias/<ruta>`. Las rutas
-- son `<usuario_id>/<uuid>.<ext>` (sin caracteres que haya que decodificar).
UPDATE "public"."incidencias"
   SET "foto_ruta" = substring("foto_ruta" from '/object/public/incidencias/(.+)$')
 WHERE "foto_ruta" LIKE '%/object/public/incidencias/%';

-- Down Migration

-- La ruta no se vuelve a convertir en URL pública: la URL lleva el host de
-- Supabase de cada entorno, que SQL no conoce. Tras el down, las fotos ya
-- existentes no se verán hasta reconstruir sus URLs a mano.
ALTER TABLE "public"."incidencias" RENAME COLUMN "foto_ruta" TO "foto_url";

UPDATE "storage"."buckets" SET "public" = true WHERE "id" = 'incidencias';
