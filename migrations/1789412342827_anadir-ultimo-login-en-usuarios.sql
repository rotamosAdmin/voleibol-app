-- Up Migration

-- Issue #275 (sub-issue de análisis #273, épica #24, F-005.1 · Módulo
-- Personas): prerrequisito de la columna "Última actividad". No se puede
-- usar sesiones_autenticacion para esto porque destruirSesion() borra
-- físicamente la fila al hacer logout, así que no queda ninguna fuente
-- fiable de "cuándo fue el último login" para alguien sin sesión activa.
ALTER TABLE "public"."usuarios"
  ADD COLUMN "ultimo_login_en" timestamp with time zone;

-- Down Migration

ALTER TABLE "public"."usuarios"
  DROP COLUMN "ultimo_login_en";
