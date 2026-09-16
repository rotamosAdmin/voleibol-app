-- Up Migration

-- pgmigrations es la tabla de bookkeeping de node-pg-migrate (no forma
-- parte del esquema de la app, por eso no está en docs/schema.sql). Sin
-- RLS, PostgREST la expone a anon/authenticated (alerta ERROR del linter
-- de Supabase, issue #306). Se activa sin policies, mismo patrón que
-- sesiones_autenticacion/tokens_credencial/historial_cierres_automaticos:
-- node-pg-migrate corre como dueño de la tabla, así que no le afecta.
ALTER TABLE "public"."pgmigrations" ENABLE ROW LEVEL SECURITY;

-- Down Migration

ALTER TABLE "public"."pgmigrations" DISABLE ROW LEVEL SECURITY;
