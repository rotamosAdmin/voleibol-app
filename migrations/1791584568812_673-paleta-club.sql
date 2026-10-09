-- Up Migration

-- Feature #673 (épica #669 · Ajustes › Apariencia): paleta de colores del
-- club, editable desde la app. Un objeto `{ rol: "#RRGGBB" }` con los roles
-- de lib/paletaClub.ts (los tokens de @theme que sustituye, ver app/layout.tsx);
-- NULL = la paleta por defecto de app/globals.css. La validación de los
-- roles, del formato y del contraste la hace la aplicación (la misma función
-- en la acción y en el formulario); aquí solo se exige que sea un objeto.
ALTER TABLE "public"."clubes"
  ADD COLUMN "paleta" "jsonb",
  ADD CONSTRAINT "clubes_paleta_objeto" CHECK ("paleta" IS NULL OR "jsonb_typeof"("paleta") = 'object');

-- Down Migration

ALTER TABLE "public"."clubes"
  DROP CONSTRAINT "clubes_paleta_objeto",
  DROP COLUMN "paleta";
