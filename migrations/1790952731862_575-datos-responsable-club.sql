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

-- Techdebt #784: esta migración ya no rellena los datos del club piloto
-- (los tiene su base desde que se aplicó); en una base nueva quedan vacíos
-- hasta la instalación del club. La base de los tests los recibe de
-- tests/setup/clubPiloto.ts.

-- Down Migration

ALTER TABLE "public"."clubes"
  DROP COLUMN "dpd_contacto",
  DROP COLUMN "email_proteccion_datos",
  DROP COLUMN "domicilio",
  DROP COLUMN "cif",
  DROP COLUMN "razon_social";
