-- Up Migration

-- Feature #750: `nombre` ya era el nombre largo de la federación, así que la
-- `descripcion` de 1791725020012_750-organizadores-temporada lo repetía. Como
-- el mockup de Temporadas: siglas en `nombre`, nombre largo en `descripcion`.
-- Las siglas se ven también en Competiciones y en el origen de la dirección
-- de Pabellones.
UPDATE "public"."proveedores_competicion"
SET "nombre" = 'FMVB', "descripcion" = 'Federación Madrileña de Voleibol'
WHERE "code" = 'fmvb';

UPDATE "public"."proveedores_competicion"
SET "nombre" = 'RFEVB', "descripcion" = 'Real Federación Española de Voleibol'
WHERE "code" = 'rfevb';

-- Down Migration

UPDATE "public"."proveedores_competicion"
SET "nombre" = 'Federación Madrileña de Voleibol'
WHERE "code" = 'fmvb';

UPDATE "public"."proveedores_competicion"
SET "nombre" = 'Real Federación Española de Voleibol'
WHERE "code" = 'rfevb';
