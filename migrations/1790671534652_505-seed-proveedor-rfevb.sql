-- Up Migration

-- Issue #505: alta del proveedor "rfevb" (Real Federación Española de
-- Voleibol), consumido por RFEVBAdapter
-- (lib/competiciones/proveedores/RFEVBAdapter.ts). Migración de datos, no de
-- esquema — "rfevb" ya está en el CHECK de "adaptador" desde la #357
-- (migrations/1790013705627_357-modelo-datos-competiciones.sql). Mismo
-- patrón que el seed de "fmvb" en migrations/1790062524959_360-seed-proveedor-fmvb.sql.
INSERT INTO "public"."proveedores_competicion" ("code", "nombre", "tipo", "adaptador", "activo")
VALUES ('rfevb', 'Real Federación Española de Voleibol', 'federacion', 'rfevb', true);

-- Down Migration

DELETE FROM "public"."proveedores_competicion" WHERE "code" = 'rfevb';
