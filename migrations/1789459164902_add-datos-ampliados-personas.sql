-- Up Migration

-- Issue #280 (épica #24, F-005.5 · Datos ampliados de persona): los mockups
-- contractuales PersonHeader/DataCard (F055) muestran DNI, email de
-- contacto, dirección y foto de perfil que hoy no tienen ninguna fuente de
-- datos. "email" es un contacto propio de la persona, independiente del
-- email de login de "usuarios" (no toda persona tiene "usuarios",
-- techdebt #247). Igual que "telefono" (issue #276), ninguna columna lleva
-- validación de formato ni restricción UNIQUE.
ALTER TABLE "public"."personas"
  ADD COLUMN "dni" "text",
  ADD COLUMN "email" "text",
  ADD COLUMN "direccion" "text",
  ADD COLUMN "foto_url" "text";

-- Down Migration

ALTER TABLE "public"."personas"
  DROP COLUMN "dni",
  DROP COLUMN "email",
  DROP COLUMN "direccion",
  DROP COLUMN "foto_url";
