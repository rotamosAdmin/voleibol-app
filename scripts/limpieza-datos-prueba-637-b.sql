-- ============================================================================
-- Limpieza puntual de restos de tests acumulados en LOCAL (feature #637, 2/2)
-- ============================================================================
--
-- Complementa scripts/limpieza-datos-prueba-637.sql (personas/familias).
-- Esto NO es una migración: no toca el esquema, solo borra filas.
--
-- EJECUTAR SOLO CONTRA LA BASE LOCAL (127.0.0.1:54322), nunca contra
-- Producción. El script aborta si no encuentra admin@test.local (usuario
-- fijo que solo existe en la base de tests).
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -f scripts/limpieza-datos-prueba-637-b.sql
--
-- Dry-run por defecto: termina en ROLLBACK. Revisa los conteos que imprime
-- y, si tienen sentido, cambia la última línea a "commit;" y vuelve a
-- ejecutarlo.
--
-- Qué borra (y qué NO toca):
--   1. sesiones_autenticacion de usuarios @test.local (cada petición
--      simulada de los tests abría una). Las sesiones de tus cuentas reales
--      no se tocan.
--   2. historial_intentos_acceso_bloqueado de emails @test.local.
--   3. historial_cancelaciones sin sesión, equipo, horario ni cancha: restos
--      de cancelaciones de ocurrencias de equipos/canchas de prueba ya
--      borrados (las FK son SET NULL). OJO: una cancelación real de un
--      equipo real que hayas borrado a mano también quedaría así.
--   4. Equipos de prueba (con UUID en el nombre: "Equipo A <uuid>",
--      "Equipo activo <uuid>", ...) con sus horarios, eventos (sesiones y
--      partidos caen en cascada), altas de deportistas, mensajes y
--      competiciones (cascada). INFA FEM A y cualquier equipo sin UUID en
--      el nombre no se tocan.
--   5. Temporadas de prueba ("Temporada de prueba <uuid>...") sin equipos.
--   6. Proveedores de competición "prueba-inactivo-<uuid>" (con sus
--      competiciones e historial de sincronización).
--   7. Historial de sincronización de competiciones reales escrito por los
--      tests de sincronización (que recorrían TODAS las competiciones
--      activas): se conserva solo la fila más reciente de cada competición.
--   8. mensajes_equipo "Mensaje de prueba <uuid>" sin destinatarios.
--   9. Alertas sueltas (sin ningún vínculo vivo) que generaban los tests de
--      páginas huérfanas y de entrenamiento insuficiente sobre equipos de
--      prueba ya borrados.
--
-- La incidencia "Ayuntamiento..." y su operación, las alertas de
-- invitación no aceptada, tareas y solicitudes reales no se tocan.

begin;

do $$
begin
  if not exists (select 1 from usuarios where email = 'admin@test.local') then
    raise exception 'No es la base local de tests (no existe admin@test.local): abortado.';
  end if;
end $$;

-- 1. Sesiones de usuarios de prueba
with borradas as (
  delete from sesiones_autenticacion
   where usuario_id in (select id from usuarios where email like '%@test.local')
  returning 1
) select '1. sesiones de usuarios @test.local' as que, count(*) from borradas;

-- 2. Intentos de acceso bloqueado de emails de prueba
with borradas as (
  delete from historial_intentos_acceso_bloqueado where email like '%@test.local' returning 1
) select '2. intentos de acceso de emails @test.local' as que, count(*) from borradas;

-- 3. Cancelaciones huérfanas
with borradas as (
  delete from historial_cancelaciones
   where sesion_id is null and equipo_id is null and horario_planificado_id is null and cancha_id is null
  returning 1
) select '3. cancelaciones huérfanas' as que, count(*) from borradas;

-- 4. Equipos de prueba (mismo orden que tests/setup/limpiezaDatosPrueba.ts::borrarEquipoDePrueba)
create temporary table tmp_equipos_prueba as
select id, nombre from equipos
 where nombre ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

select '4. equipos de prueba' as que, count(*) from tmp_equipos_prueba;

delete from historial_cancelaciones
 where equipo_id in (select id from tmp_equipos_prueba)
    or horario_planificado_id in (select id from horarios_planificados where equipo_id in (select id from tmp_equipos_prueba));
delete from horarios_planificados where equipo_id in (select id from tmp_equipos_prueba);
delete from eventos where equipo_id in (select id from tmp_equipos_prueba);
delete from equipo_deportistas where equipo_id in (select id from tmp_equipos_prueba);
delete from mensajes_equipo m
 where exists (select 1 from mensajes_equipo_destinatarios d where d.mensaje_id = m.id and d.equipo_id in (select id from tmp_equipos_prueba))
   and not exists (select 1 from mensajes_equipo_destinatarios d where d.mensaje_id = m.id and d.equipo_id not in (select id from tmp_equipos_prueba));
delete from equipos where id in (select id from tmp_equipos_prueba);

-- 5. Temporadas de prueba sin equipos
with borradas as (
  delete from temporadas t
   where t.nombre like 'Temporada de prueba %'
     and not exists (select 1 from equipos e where e.temporada_id = t.id)
  returning 1
) select '5. temporadas de prueba' as que, count(*) from borradas;

-- 6. Proveedores de prueba inactivos
create temporary table tmp_proveedores_prueba as
select id from proveedores_competicion where code like 'prueba-inactivo-%';

select '6. proveedores de prueba' as que, count(*) from tmp_proveedores_prueba;

delete from historial_sincronizaciones_competicion where proveedor_id in (select id from tmp_proveedores_prueba);
delete from competiciones where proveedor_id in (select id from tmp_proveedores_prueba);
delete from proveedores_competicion where id in (select id from tmp_proveedores_prueba);

-- 7. Historial de sincronización: solo la fila más reciente por competición
with borradas as (
  delete from historial_sincronizaciones_competicion h
   where exists (
     select 1 from historial_sincronizaciones_competicion h2
      where h2.competicion_id = h.competicion_id
        and (h2.creado_en, h2.id) > (h.creado_en, h.id)
   )
  returning 1
) select '7. sincronizaciones antiguas' as que, count(*) from borradas;

-- 8. Mensajes de prueba sin destinatarios
with borradas as (
  delete from mensajes_equipo m
   where m.titulo like 'Mensaje de prueba %'
     and not exists (select 1 from mensajes_equipo_destinatarios d where d.mensaje_id = m.id)
  returning 1
) select '8. mensajes de prueba' as que, count(*) from borradas;

-- 9. Alertas sueltas generadas por tests
with borradas as (
  delete from operaciones o
   where o.tipo = 'alerta'
     and (o.descripcion like 'Entrenamiento insuficiente esta semana:%'
          or o.descripcion like 'Página no encontrada:%')
     and o.creador_id is null and o.responsable_id is null and o.persona_id is null
     and o.equipo_id is null and o.sesion_id is null and o.partido_id is null
     and o.pabellon_id is null and o.cancha_id is null
  returning 1
) select '9. alertas sueltas de tests' as que, count(*) from borradas;

-- Comprobación
select 'sesiones restantes' as que, count(*) from sesiones_autenticacion
union all select 'equipos restantes', count(*) from equipos
union all select 'temporadas restantes', count(*) from temporadas
union all select 'competiciones restantes', count(*) from competiciones
union all select 'proveedores restantes', count(*) from proveedores_competicion
union all select 'historial de sincronización restante', count(*) from historial_sincronizaciones_competicion
union all select 'operaciones restantes', count(*) from operaciones;

rollback; -- cambiar a "commit;" tras revisar los conteos
