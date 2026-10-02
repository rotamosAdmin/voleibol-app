-- Up Migration

-- Feature #575 (épica #572, Compliance RGPD): cada club es el responsable
-- del tratamiento y la política de privacidad (#577) debe identificarlo
-- (deber de información, art. 13 RGPD). Los datos van por club, nunca fijos
-- en código: la app se venderá a varios clubs.
--
-- Todas nullables: un club nuevo puede darse de alta antes de tener estos
-- datos, y la futura pantalla de "Ajustes" los editará sin cambiar este
-- modelo. `dpd_contacto` es opcional por naturaleza (un club deportivo no
-- está obligado a tener DPD, art. 37 RGPD / art. 34 LOPDGDD).
ALTER TABLE "public"."clubes"
  ADD COLUMN "razon_social" "text",
  ADD COLUMN "cif" "text",
  ADD COLUMN "domicilio" "text",
  ADD COLUMN "email_proteccion_datos" "text",
  ADD COLUMN "dpd_contacto" "text";

-- Club piloto (único club hoy, sembrado por la migración de la techdebt
-- #240). El email de protección de datos es provisional (ver docs/TODO.md);
-- sin DPD por ahora.
UPDATE "public"."clubes"
SET
  "razon_social" = 'Club Voleibol Collado Villalba',
  "cif" = 'G80696065',
  "domicilio" = 'Calle las Águedas, 295, 28400 Collado Villalba, Madrid',
  "email_proteccion_datos" = 'oruizmo@gmail.com'
WHERE "nombre" = 'Club Voleibol Collado Villalba';

-- Down Migration

ALTER TABLE "public"."clubes"
  DROP COLUMN "dpd_contacto",
  DROP COLUMN "email_proteccion_datos",
  DROP COLUMN "domicilio",
  DROP COLUMN "cif",
  DROP COLUMN "razon_social";
