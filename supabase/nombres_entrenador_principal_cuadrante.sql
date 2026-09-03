-- ============================================================
-- Bug: en el cuadrante del entrenador, "Entrenador principal" aparece
-- como "Sin asignar" para cualquiera que no sea ese propio entrenador
-- ============================================================
-- Reportado por el usuario tras probar el bug #71: al reasignar el
-- entrenador de un horario planificado, el entrenador ANTIGUO veía
-- "Entrenador principal: Sin asignar" en /entrenador/cuadrante (tanto en
-- las ocurrencias de hoy como en las futuras), mientras que el NUEVO
-- entrenador sí veía su propio nombre correctamente.
--
-- Causa (no relacionada con el bug #71 ni con horarios_recurrentes.
-- entrenador_habitual_id): app/entrenador/cuadrante/page.tsx resuelve el
-- nombre del entrenador principal de cada equipo con un join embebido de
-- PostgREST — `entrenador_principal:perfiles!equipos_entrenador_principal_id_fkey
-- (nombre)` — ejecutado con la sesión del propio entrenador que mira la
-- pantalla. La policy de SELECT de "perfiles" ("Ver el propio perfil o
-- todos si admin") solo deja ver la fila de perfiles propia o, si eres
-- admin, todas — así que ese join devuelve null (y por tanto "Sin
-- asignar") para cualquier entrenador que consulte el equipo de OTRA
-- persona. No es un bug nuevo introducido por el cambio de entrenador: le
-- pasa a cualquier entrenador que no sea el principal del equipo que está
-- mirando, para cualquier equipo — el caso de la reasignación solo lo hizo
-- visible porque el entrenador que antes SÍ era el principal (y por tanto
-- veía su propio nombre bien) dejó de serlo.
--
-- Las páginas de admin que hacen el mismo join (app/admin/equipos/*,
-- app/admin/cuadrante/page.tsx) no tienen este problema porque
-- `es_admin()` ya da acceso a todas las filas de "perfiles" en esa
-- policy. El cuadrante de puntuales tampoco lo tiene, porque
-- cuadrante_entrenamientos_puntuales() ya es SECURITY DEFINER y expone el
-- nombre directamente.
--
-- Corrección: nueva función nombres_perfiles(p_ids uuid[]), mismo patrón
-- que entrenadores_activos() (SECURITY DEFINER, solo expone id + nombre,
-- nunca email) pero por lista explícita de ids en vez de "todos los
-- entrenadores activos" — necesaria porque el entrenador principal de un
-- equipo podría, en teoría, estar desactivado y aun así hay que seguir
-- mostrando su nombre correctamente. app/entrenador/cuadrante/page.tsx
-- deja de embeber "perfiles" directamente en la consulta de
-- horarios_recurrentes y en su lugar resuelve los nombres de los
-- entrenadores principales con una única llamada a esta función.
--
-- Seguro de re-ejecutar. Envuelto en una transacción — si cualquier
-- sentencia falla, no se aplica nada.
-- ============================================================

begin;

create or replace function "public"."nombres_perfiles"("p_ids" uuid[]) returns table("id" uuid, "nombre" text)
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  select id, nombre
  from perfiles
  where id = any(p_ids);
$$;

alter function "public"."nombres_perfiles"("p_ids" uuid[]) owner to "postgres";

grant all on function "public"."nombres_perfiles"("p_ids" uuid[]) to "anon";
grant all on function "public"."nombres_perfiles"("p_ids" uuid[]) to "authenticated";
grant all on function "public"."nombres_perfiles"("p_ids" uuid[]) to "service_role";

commit;
