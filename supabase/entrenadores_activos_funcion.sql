-- ============================================================
-- Deuda técnica #49: exposición de email de entrenadores más
-- amplia de lo necesario (PASO 1 de 2 — solo aditivo)
-- ============================================================
-- Aplica sobre la base de datos de Supabase el primer paso del cambio ya
-- reflejado en docs/schema.sql (rama techdebt/49-exposicion-emails-innecesaria).
--
-- Problema:
--   La política "Ver entrenadores activos para poder reasignar" (SELECT
--   sobre perfiles) filtra filas (rol='entrenador' AND activo=true) pero
--   no columnas: RLS no puede restringir columnas, así que cualquier
--   autenticado puede pedir directamente a la API de Supabase el email de
--   todos los entrenadores activos, aunque la app solo necesita id y
--   nombre para el selector de reasignación. Ver issue #49.
--
-- Qué hace este script (PASO 1 de 2):
--   Crea entrenadores_activos(), función SECURITY DEFINER que expone solo
--   id y nombre de los entrenadores activos — mismo patrón ya usado por
--   cuadrante_entrenamientos_puntuales(). Es puramente aditivo: no toca
--   ninguna política existente ni ningún dato, así que no puede romper
--   nada de lo ya desplegado.
--
--   El PASO 2 (retirar la política "Ver entrenadores activos para poder
--   reasignar", que es lo que de verdad cierra la exposición) va en un
--   script aparte — quitar_policy_entrenadores_activos.sql — y solo debe
--   aplicarse una vez el código que ya llama a esta función esté
--   desplegado y verificado en funcionamiento. Aplicarlo antes de tiempo
--   dejaría el selector de reasignación del entrenador sin datos.
--
-- Rollback: drop function if exists "public"."entrenadores_activos"();
--
-- Seguro de re-ejecutar: CREATE OR REPLACE FUNCTION es idempotente.
-- Envuelto en una transacción — si la sentencia falla, no se aplica nada.
-- ============================================================

begin;

create or replace function "public"."entrenadores_activos"()
returns table("id" uuid, "nombre" text)
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  select id, nombre
  from perfiles
  where rol = 'entrenador' and activo = true
  order by nombre;
$$;

alter function "public"."entrenadores_activos"() owner to "postgres";

grant all on function "public"."entrenadores_activos"() to "anon";
grant all on function "public"."entrenadores_activos"() to "authenticated";
grant all on function "public"."entrenadores_activos"() to "service_role";

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
