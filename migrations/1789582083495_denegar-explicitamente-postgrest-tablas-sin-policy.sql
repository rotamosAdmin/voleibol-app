-- Up Migration

-- historial_cierres_automaticos, pgmigrations, sesiones_autenticacion y
-- tokens_credencial tienen RLS activo sin ninguna policy (patrón "RLS
-- decorativo" de la épica #120/issue #181, docs/DATABASE.md): son de uso
-- exclusivo del driver Postgres directo de lib/db/ (dueño de las tablas,
-- ajeno a RLS); ni anon ni authenticated deben ver una fila vía PostgREST.
-- Ese "cero policies" ya bloqueaba a ambos roles, pero el linter de
-- Supabase lo marca como INFO (rls_enabled_no_policy, issue #309) porque
-- no puede distinguir "acceso cero a propósito" de un olvido. Se declara
-- explícitamente con una policy de rechazo (USING (false), la opción que
-- el propio linter recomienda para este caso) — no cambia ningún
-- comportamiento observable.

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."historial_cierres_automaticos"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."pgmigrations"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."sesiones_autenticacion"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."tokens_credencial"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Down Migration

DROP POLICY "Sin acceso vía PostgREST" ON "public"."historial_cierres_automaticos";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."pgmigrations";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."sesiones_autenticacion";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."tokens_credencial";
