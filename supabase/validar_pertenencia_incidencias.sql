-- ============================================================
-- Deuda técnica #48: política RLS de INSERT en incidencias no
-- valida pertenencia del origen
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama techdebt/48-politica-rls-invalida).
--
-- Problema:
--   La política "Cualquier autenticado puede reportar una incidencia"
--   (INSERT sobre incidencias) solo exigía auth.role() = 'authenticated'.
--   Cualquier usuario autenticado podía insertar una incidencia con un
--   sesion_id o partido_id ajeno (confirmado: FormularioIncidencia.tsx
--   toma sesionId/partidoId de un query param de la URL sin que el
--   servidor valide que pertenezcan a quien reporta), y con un
--   reportado_por distinto de sí mismo. Ver issue #48.
--
-- Qué hace:
--   - Nueva función puede_reportar_incidencia(p_sesion_id, p_partido_id):
--     mismo criterio de pertenencia que ya usan cancelar_entrenamiento()
--     y funciones similares (admin, entrenador asignado/real de la
--     sesión, o principal/secundario del equipo; equivalente para
--     partido_id vía partidos.entrenador_id y el equipo del partido).
--     Si ambos parámetros son NULL (incidencia general de pabellón/
--     cancha, sin sesión ni partido), no hay "propietario" natural que
--     restringir y devuelve true siempre — igual que hoy.
--   - La política de INSERT de incidencias pasa a exigir, además de
--     autenticación: reportado_por = auth.uid() (incluida aunque no
--     estaba en los criterios de aceptación originales de la issue, a
--     petición del usuario, para no dejar la misma clase de problema
--     abierta en otra historia) y puede_reportar_incidencia(sesion_id,
--     partido_id).
--
-- Por qué no afecta a las incidencias automáticas:
--   comprobar_conflicto_al_generar_sesion() y crear_entrenamiento_puntual()
--   insertan en incidencias directamente en SQL. Ambas son SECURITY
--   DEFINER propiedad de "postgres", que en Supabase tiene BYPASSRLS —
--   nunca pasan por esta política, con o sin el cambio. Confirmar tras
--   desplegar que ambos flujos (conflicto al generar sesión recurrente,
--   conflicto al crear puntual) siguen creando su incidencia con
--   normalidad.
--
-- Rollback: la política original (sin las comprobaciones nuevas) queda
-- comentada justo debajo, por si hiciera falta revertir. La función
-- puede_reportar_incidencia() no hace falta borrarla en un rollback: si
-- no la usa ninguna política, queda simplemente sin uso.
--
-- Seguro de re-ejecutar: CREATE OR REPLACE FUNCTION es idempotente;
-- DROP POLICY IF EXISTS + CREATE POLICY también. Envuelto en una
-- transacción — si alguna sentencia falla, no se aplica nada.
-- ============================================================

begin;

create or replace function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) returns boolean
    language "plpgsql" stable security definer
    set "search_path" to 'public'
    as $$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select equipo_id, entrenador_asignado_id, entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones
     where id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
    ) into v_pertenece_equipo;

    return v_asignado = auth.uid() or v_real = auth.uid() or v_pertenece_equipo;
  end if;

  if p_partido_id is not null then
    select equipo_id, entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos
     where id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
    ) into v_pertenece_equipo;

    return v_entrenador_partido = auth.uid() or v_pertenece_equipo;
  end if;

  return true;
end;
$$;

alter function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) owner to "postgres";

grant all on function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) to "anon";
grant all on function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) to "authenticated";
grant all on function "public"."puede_reportar_incidencia"("p_sesion_id" uuid, "p_partido_id" uuid) to "service_role";

-- Rollback: descomentar para restaurar la política original (sin
-- restricción de pertenencia ni de reportado_por).
-- drop policy if exists "Cualquier autenticado puede reportar una incidencia" on "public"."incidencias";
-- create policy "Cualquier autenticado puede reportar una incidencia" on "public"."incidencias"
--   for insert with check (auth.role() = 'authenticated');

drop policy if exists "Cualquier autenticado puede reportar una incidencia" on "public"."incidencias";

create policy "Cualquier autenticado puede reportar una incidencia" on "public"."incidencias"
  for insert with check (
    auth.role() = 'authenticated'
    and reportado_por = auth.uid()
    and puede_reportar_incidencia(sesion_id, partido_id)
  );

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
