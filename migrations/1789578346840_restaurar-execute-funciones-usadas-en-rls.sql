-- Up Migration

-- Issue #308 (avisos Supabase) — segunda corrección sobre
-- 1789572393799_revocar-execute-rpc-funciones-internas y
-- 1789578073310_revocar-execute-public-funciones-security-definer.
--
-- El grep de `.rpc(` en app/ y lib/ (que descartó "es_admin" y
-- "puede_reportar_incidencia" como candidatas a revocar) no cubría un
-- segundo camino de invocación: ambas se llaman también DENTRO de
-- expresiones USING/WITH CHECK de policies de RLS (docs/schema.sql,
-- p.ej. "Solo admin gestiona canchas", "Cualquier autenticado puede
-- reportar una incidencia"). Postgres evalúa esas expresiones con el
-- rol que está ejecutando la consulta — para cualquier tabla con RLS
-- consultada vía PostgREST eso es "anon" o "authenticated" — así que
-- ese rol necesita EXECUTE sobre la función igualmente, aunque la app
-- nunca la invoque directamente vía `.rpc()`.
--
-- Confirmado por regresión real: tras revocar EXECUTE de PUBLIC,
-- tests/rpc/politicasLecturaAutenticados.test.ts pasó de "0 filas, sin
-- error" a "permission denied for function es_admin" (código 42501) en
-- canchas/pabellones/equipos/horarios_planificados — rompiendo el
-- contrato que ese fichero protege desde la techdebt #157: un cliente
-- PostgREST nunca debe ver un error de permisos de RLS, solo 0 filas.
--
-- Se restaura EXECUTE en "anon" y "authenticated" (no PUBLIC en general)
-- solo para estas dos funciones. Vuelven a aparecer en el linter de
-- Supabase como riesgo aceptado — mismo patrón que las 6 funciones de la
-- migración 1789572393799 que sí se llaman vía `.rpc()` — documentado en
-- docs/DATABASE.md y en la issue #308.
GRANT EXECUTE ON FUNCTION "public"."es_admin"() TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") TO "anon", "authenticated";

-- Down Migration

REVOKE EXECUTE ON FUNCTION "public"."es_admin"() FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") FROM "anon", "authenticated";
