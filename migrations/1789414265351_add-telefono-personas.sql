-- Up Migration

-- Issue #276 (épica #24, F-005.1 · Módulo Personas): el mockup contractual
-- (F051/F052/F053) muestra una columna "Teléfono" en el listado de
-- entrenadores/deportistas/familias que hoy no tiene ninguna fuente de
-- datos — ni "personas" ni "usuarios" tenían columna de teléfono.
ALTER TABLE "public"."personas"
  ADD COLUMN "telefono" "text";

-- Down Migration

ALTER TABLE "public"."personas"
  DROP COLUMN "telefono";
