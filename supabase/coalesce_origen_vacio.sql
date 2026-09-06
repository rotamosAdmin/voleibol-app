-- ============================================================
-- Bug #159: origen_cambio/origen_incidencia vuelven '' (no NULL) tras
-- reutilizar conexión, rompiendo el check de historial_balones
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama techdebt/150-app-current-user-id — detectado al
-- escribir los tests de regresión de esa historia, pero es un bug
-- independiente del shim de auth.uid()).
--
-- Problema:
--   registrar_cambio_balones() calcula
--     v_origen := coalesce(current_setting('app.origen_cambio', true), 'manual')
--   Confirmado en psql: una vez que set_config('app.origen_cambio',
--   'automatico', true) se ejecuta dentro de una transacción ya
--   confirmada (p. ej. al llamar a actualizar_balones_automatico()), en
--   esa MISMA conexión de Postgres current_setting('app.origen_cambio',
--   true) en una transacción posterior devuelve '' (cadena vacía), no
--   NULL — quirk conocido de los GUC personalizados de Postgres tras un
--   SET LOCAL/set_config(..., true). Como PostgREST reutiliza conexiones
--   de un pool entre peticiones no relacionadas, cualquier actualización
--   manual de balones que caiga en una conexión reutilizada que antes
--   ejecutó esa RPC falla con "violates check constraint
--   historial_balones_origen_check" al intentar insertar origen = ''.
--
--   Mismo patrón en registrar_resolucion_incidencia() (app.origen_incidencia),
--   aunque ahí no rompe nada hoy porque '' sigue evaluando distinto de
--   'automatico' y no hay check constraint sobre esa columna — se corrige
--   igual, de forma defensiva, para no dejar la misma trampa latente.
--
-- Qué hace:
--   coalesce(nullif(current_setting(...), ''), 'manual') en vez de
--   coalesce(current_setting(...), 'manual') — mismo patrón que ya usa
--   app_current_user_id() para app.current_user_id (techdebt #150). No
--   cambia ningún otro criterio de las dos funciones.
--
-- Test de regresión: tests/rpc/registrarCambioBalones.test.ts reproduce
-- el fallo bajo ejecución paralela de la suite completa (conexiones
-- reutilizadas entre ficheros de test) y debe quedar en verde de forma
-- estable con este fix, no solo en ejecución aislada.
--
-- Seguro de re-ejecutar: CREATE OR REPLACE FUNCTION es idempotente.
-- Envuelto en una transacción — si alguna sentencia falla, no se aplica
-- nada.
-- ============================================================

begin;

create or replace function "public"."registrar_cambio_balones"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_cambio', true), ''), 'manual');
  v_usuario uuid := case when v_origen = 'automatico' then null else app_current_user_id() end;
begin
  if new.balones_recibidos is distinct from old.balones_recibidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_recibidos', old.balones_recibidos, new.balones_recibidos, v_usuario, v_origen);
  end if;

  if new.balones_perdidos is distinct from old.balones_perdidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_perdidos', old.balones_perdidos, new.balones_perdidos, v_usuario, v_origen);
  end if;

  return new;
end;
$$;

alter function "public"."registrar_cambio_balones"() owner to "postgres";

grant all on function "public"."registrar_cambio_balones"() to "anon";
grant all on function "public"."registrar_cambio_balones"() to "authenticated";
grant all on function "public"."registrar_cambio_balones"() to "service_role";

create or replace function "public"."registrar_resolucion_incidencia"() returns "trigger"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_origen text := coalesce(nullif(current_setting('app.origen_incidencia', true), ''), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else app_current_user_id() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  return new;
end;
$$;

alter function "public"."registrar_resolucion_incidencia"() owner to "postgres";

grant all on function "public"."registrar_resolucion_incidencia"() to "anon";
grant all on function "public"."registrar_resolucion_incidencia"() to "authenticated";
grant all on function "public"."registrar_resolucion_incidencia"() to "service_role";

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
