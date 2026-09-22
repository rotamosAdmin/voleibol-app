-- ============================================================================
-- Limpieza puntual de datos de prueba acumulados en LOCAL (issue #368)
-- ============================================================================
--
-- Esto NO es una migración: no toca el esquema, solo borra filas. No forma
-- parte de node-pg-migrate ni de supabase/migrations/ a propósito.
--
-- EJECUTAR SOLO CONTRA LA BASE LOCAL (127.0.0.1:54322), nunca contra
-- Producción. Ver docs/CI.md: .env.local apunta al pooler remoto incluso en
-- reposo — no lo uses aquí.
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -f scripts/limpieza-datos-prueba-368.sql
--
-- El script es un dry-run por defecto: termina en ROLLBACK, así que no
-- cambia nada aunque lo ejecutes tal cual. psql imprime cada SELECT de la
-- sección 2 según va corriendo — revisa esos conteos. Si tienen sentido,
-- abre este fichero, cambia la última línea de "rollback;" a "commit;", y
-- vuelve a ejecutarlo.
--
-- Qué identifica como "de prueba" (y qué NO toca):
--   - equipos / pabellones: por los prefijos de nombre literales que usan
--     los ficheros de tests/ (ver tests/lib/*.test.ts, tests/api/*.test.ts).
--   - usuarios / personas: por el dominio @test.local, EXCLUYENDO los 4
--     usuarios fijos de tests/setup/seedUsuarios.ts (USUARIOS_PRUEBA), que
--     son fixtures permanentes reutilizadas por toda la suite, no basura.
--   - incidencias: por pabellón/cancha de prueba, o por descripción literal
--     conocida (cubre las creadas contra el pabellón semilla fijo, que no se
--     toca). Su "operacion" asociada se borra sola vía trigger
--     (al_borrar_incidencia_borrar_operacion, techdebt #332) — no hace falta
--     borrarla aparte.
--   - operaciones sueltas (tipo tarea/alerta/solicitud, issue #334): por
--     descripción literal conocida, o —de respaldo— cualquier operación que
--     ya no tenga ningún vínculo vivo (creador/responsable/equipo/pabellón/
--     cancha/persona/sesión/partido todos nulos).
--   - El pabellón semilla (00000000-0000-0000-0000-000000000001) y sus
--     canchas NUNCA se tocan.
--
-- Esta lista de patrones es la de hoy (2026-09-22): si tests/ añade nuevas
-- formas de nombrar datos de prueba, este script puede dejar de capturarlas.
-- No pasa nada — el fix de la issue #368 ya evita que seguir acumulando esa
-- basura sea el comportamiento normal; esto es solo la purga del backlog
-- previo al fix.

begin;

-- ---------------------------------------------------------------------------
-- 1. Localizar los ids de prueba
-- ---------------------------------------------------------------------------

create temporary table tmp_equipos_prueba as
select id, nombre from equipos
where nombre ~ '^Equipo (de prueba|CSV|Export|hijo|jugador|propio) ';

create temporary table tmp_pabellones_prueba as
select id, nombre from pabellones
where nombre ~ '^Pabellón (de prueba|CSV|Export|general) '
  and id <> '00000000-0000-0000-0000-000000000001'; -- pabellón semilla: nunca tocar

create temporary table tmp_canchas_prueba as
select c.id, c.pabellon_id
from canchas c
where c.pabellon_id in (select id from tmp_pabellones_prueba)
   or c.nombre ~ '^Cancha de prueba ';

create temporary table tmp_usuarios_prueba as
select u.id, u.persona_id, u.email
from usuarios u
where u.email like '%@test.local'
  and u.email not in ('admin@test.local', 'principal@test.local', 'secundario@test.local', 'ajeno@test.local');

-- Descripciones literales usadas por tests/ para incidencias/operaciones
-- sueltas (ver tests/lib/operacionesActions.test.ts, crearSolicitud.test.ts,
-- detectarAlertasEntrenamientoInsuficiente.test.ts, incidenciasActions.test.ts,
-- pabellonesActions.test.ts, registrarResolucionIncidencia.test.ts,
-- politicasLecturaAutenticados.test.ts).
create temporary table tmp_descripciones_prueba (descripcion text);
insert into tmp_descripciones_prueba (descripcion) values
  ('Comprar una red nueva'),
  ('Revisar el material de la sala'),
  ('Tarea de prueba'),
  ('Incidencia de prueba'),
  ('Incidencia de prueba para borrar'),
  ('Incidencia anónima de prueba'),
  ('Incidencia autenticada de prueba'),
  ('Prueba bandeja operaciones'),
  ('Conflicto de prueba'),
  ('Detalle del conflicto'),
  ('Farola fundida'),
  ('Red rota'),
  ('Solicitud no permitida');

create temporary table tmp_incidencias_prueba as
select i.id
from incidencias i
where i.pabellon_id in (select id from tmp_pabellones_prueba)
   or i.cancha_id in (select id from tmp_canchas_prueba)
   or i.descripcion in (select descripcion from tmp_descripciones_prueba)
   or i.descripcion like 'Entrenamiento insuficiente esta semana%';

-- ---------------------------------------------------------------------------
-- 2. Vista previa — revisa estos conteos antes de decidir commit/rollback
-- ---------------------------------------------------------------------------

select 'equipos de prueba detectados' as detectado, count(*) as total from tmp_equipos_prueba
union all
select 'pabellones de prueba detectados', count(*) from tmp_pabellones_prueba
union all
select 'usuarios/entrenadores de prueba detectados', count(*) from tmp_usuarios_prueba
union all
select 'incidencias de prueba detectadas', count(*) from tmp_incidencias_prueba
union all
select 'operaciones sueltas de prueba (por descripción)', count(*)
  from operaciones
  where descripcion in (select descripcion from tmp_descripciones_prueba)
union all
select 'operaciones ya huérfanas (sin ningún vínculo vivo)', count(*)
  from operaciones
  where creador_id is null and responsable_id is null and resuelta_por is null
    and persona_id is null and equipo_id is null and pabellon_id is null
    and cancha_id is null and sesion_id is null and partido_id is null;

-- ---------------------------------------------------------------------------
-- 3. Borrado, en el mismo orden que tests/setup/limpiezaDatosPrueba.ts
-- ---------------------------------------------------------------------------

delete from horarios_planificados
where equipo_id in (select id from tmp_equipos_prueba)
   or cancha_id in (select id from tmp_canchas_prueba);

-- Cada incidencia borrada se lleva su "operacion" por delante sola
-- (trigger al_borrar_incidencia_borrar_operacion, techdebt #332).
delete from incidencias
where id in (select id from tmp_incidencias_prueba);

delete from eventos
where equipo_id in (select id from tmp_equipos_prueba)
   or cancha_id in (select id from tmp_canchas_prueba);
-- Arrastra en cascada sesiones/partidos, y las incidencias/operaciones
-- que colgaran de ellos.

delete from equipo_jugadores where equipo_id in (select id from tmp_equipos_prueba);
delete from equipos where id in (select id from tmp_equipos_prueba);
delete from pabellones where id in (select id from tmp_pabellones_prueba); -- canchas caen en cascada

delete from usuarios where id in (select id from tmp_usuarios_prueba);
delete from personas where id in (select persona_id from tmp_usuarios_prueba);

-- Operaciones sueltas (tarea/alerta/solicitud) de prueba: por descripción
-- conocida, o de respaldo cualquiera que ya haya quedado sin ningún vínculo
-- vivo tras los borrados de arriba.
delete from operaciones
where descripcion in (select descripcion from tmp_descripciones_prueba)
   or (
        creador_id is null and responsable_id is null and resuelta_por is null
    and persona_id is null and equipo_id is null and pabellon_id is null
    and cancha_id is null and sesion_id is null and partido_id is null
   );

-- ---------------------------------------------------------------------------
-- 4. Por defecto no se aplica nada. Revisa los conteos del paso 2; si tienen
--    sentido, cambia esta línea a "commit;" y vuelve a ejecutar el script.
-- ---------------------------------------------------------------------------

rollback;
