-- Up Migration

-- Techdebt #574 (épica #572, Compliance RGPD): se retira por completo la
-- foto de persona (issue #280) por minimización de datos (art. 5.1.c RGPD)
-- — la app guardaba imágenes de personas, menores incluidos, sin necesidad.
-- No hay fotos reales en Producción (datos de personas hipotéticos).
--
-- Solo la columna: el bucket de Storage "personas" (creado a mano en el
-- dashboard de Producción; en local, por la migración
-- 1789579454309_corregir-listado-publico-buckets-storage) se vacía y borra
-- a mano (dashboard o API de Storage), fuera de esta migración — borrar
-- filas de storage.objects/storage.buckets con SQL no borra los ficheros
-- físicos del almacenamiento, y versiones recientes de Supabase lo bloquean.
--
-- No confundir con "incidencias"."foto_url", que se mantiene.
ALTER TABLE "public"."personas"
  DROP COLUMN "foto_url";

-- Down Migration

-- Recrea la columna vacía: las URLs que hubiera no se recuperan.
ALTER TABLE "public"."personas"
  ADD COLUMN "foto_url" "text";
