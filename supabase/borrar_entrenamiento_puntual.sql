-- ============================================================
-- Feature #1: Borrado de sesiones puntuales (Admin)
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama feature/1-borrado-entrenam-punt).
--
-- Qué hace:
--   Nueva RPC borrar_entrenamiento_puntual(p_sesion_id): sustituye a un
--   .delete() directo (que las policies de RLS ya permitirían al admin,
--   pero sin gestionar los efectos secundarios). Comprueba es_admin(),
--   rechaza sesiones que NO sean puntuales (horario_recurrente_id no nulo),
--   borra la sesión (el resto de sus incidencias, historial_balones e
--   historial_reasignaciones caen en cascada por FK ON DELETE CASCADE), y
--   revisa el resto de sesiones activas de la misma cancha con
--   conflicto_aviso no nulo, resolviéndolas (mismo mecanismo que
--   cancelar_entrenamiento() y borrar_horario_recurrente(), vía el helper
--   ya existente sesion_sigue_en_conflicto()) si ya no tienen con qué
--   solaparse. Devuelve los id de las incidencias resueltas, para que el
--   cliente dispare el email de "conflicto resuelto" por cada una.
--
-- Solo admin, y solo puntuales: si se llama sobre una sesión generada por
-- un horario recurrente, la función lanza una excepción sin borrar nada.
--
-- v2: corrige un bug de la v1 — si la propia sesión borrada tenía su propia
-- incidencia de conflicto abierta (no la de la sesión contraria, sino la
-- suya), el ON DELETE CASCADE de incidencias.sesion_id la borraba de golpe
-- al borrar la sesión, sin pasar nunca por 'resuelta' ni quedar disponible
-- para el email de "conflicto resuelto" (el cliente llamaba a
-- /api/notificar-conflicto-resuelto con un incidenciaId que ya no existía
-- en la base de datos, y el email nunca se enviaba). Corregido resolviendo
-- esa incidencia ANTES de borrar la sesión: se marca 'resuelta' y se
-- desvincula de la sesión (sesion_id = null), reasociándola a la
-- cancha/pabellón como incidencia general, para que sobreviva al borrado.
--
-- v3: la v2 desvinculaba la incidencia SIN conservar el equipo (solo
-- cancha/pabellón), así que tanto en /admin/incidencias como en el email
-- de "conflicto resuelto" el contexto pasaba a verse genérico ("Pista 1
-- (general)"), perdiendo el nombre del equipo que sí se veía mientras la
-- incidencia estaba abierta ("INFA M · Pabellón Pista 1 (entrenamiento)").
-- Corregido capturando ese mismo contexto (equipo/pabellón/cancha) ANTES
-- de borrar la sesión y guardándolo en la propia descripción de la
-- incidencia ya resuelta — es la única forma de conservarlo, porque una
-- vez borrada la sesión no hay ningún join del que derivarlo. De camino,
-- notificarConflictoResuelto() (lib/notificarIncidencia.ts) se corrige
-- para incluir esa descripción en el email — antes no la mostraba nunca,
-- ni siquiera para las incidencias resueltas por cancelar_entrenamiento()
-- o borrar_horario_recurrente().
--
-- v4: añade `perform set_config('app.origen_incidencia', 'automatico',
-- true)` antes de resolver incidencias — lo necesita el trigger
-- al_cambiar_estado_incidencia (creado en
-- supabase/seguimiento_resolucion_incidencias.sql, EJECUTA ESE SCRIPT
-- PRIMERO si todavía no lo has hecho) para distinguir un cierre automático
-- (resuelta_por queda null) de uno manual desde /admin/incidencias
-- (resuelta_por = auth.uid()). Sin esa marca, el trigger atribuiría estas
-- resoluciones automáticas al admin que ejecutó el borrado, como si las
-- hubiera resuelto a mano.
--
-- Seguro de re-ejecutar: es un CREATE OR REPLACE. Envuelto en una
-- transacción — si la sentencia falla, no se aplica nada.
-- ============================================================

begin;

create or replace function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") returns table("incidencia_id" "uuid")
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_recurrente_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.cancha_id, s.horario_recurrente_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_cancha_id, v_horario_recurrente_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    join canchas c on c.id = s.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_recurrente_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario recurrente';
  end if;

  perform set_config('app.origen_incidencia', 'automatico', true);

  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  return query
  update incidencias
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  delete from sesiones where id = p_sesion_id;

  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

alter function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") owner to "postgres";

grant all on function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") to "anon";
grant all on function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") to "authenticated";
grant all on function "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") to "service_role";

commit;
