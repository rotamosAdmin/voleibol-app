-- Up Migration

-- Issue #360 (Fase B del análisis #356): alta del proveedor "fmvb"
-- (Federación Madrileña de Voleibol), consumido por FMVBAdapter
-- (lib/competiciones/proveedores/FMVBAdapter.ts). Migración de datos, no de
-- esquema — "fmvb" ya está en el CHECK de "adaptador" desde la #357
-- (migrations/1790013705627_357-modelo-datos-competiciones.sql). Mismo
-- patrón que el seed de "manual" en esa misma migración.
INSERT INTO "public"."proveedores_competicion" ("code", "nombre", "tipo", "adaptador", "activo")
VALUES ('fmvb', 'Federación Madrileña de Voleibol', 'federacion', 'fmvb', true);

-- Down Migration

DELETE FROM "public"."proveedores_competicion" WHERE "code" = 'fmvb';
