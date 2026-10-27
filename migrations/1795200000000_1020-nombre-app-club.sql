-- Up Migration

-- Feature #1020: nombre con el que se instala la aplicación en el móvil
-- (`short_name` del manifiesto y título de iOS), editable en Ajustes ›
-- Identidad. Opcional: sin él se usa `nombre_corto`. Columna nueva y nula: no
-- hay datos que validar. Longitud acotada en código (lib/identidadClub.ts),
-- como el resto de la identidad.
ALTER TABLE "public"."clubes" ADD COLUMN "nombre_app" "text";

-- Down Migration

ALTER TABLE "public"."clubes" DROP COLUMN "nombre_app";
