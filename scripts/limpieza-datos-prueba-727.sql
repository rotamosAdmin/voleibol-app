-- ============================================================================
-- Limpieza puntual de usuarios/personas de prueba huérfanos en LOCAL
-- (techdebt #727)
-- ============================================================================
--
-- Esto NO es una migración: no toca el esquema, solo borra filas. No forma
-- parte de node-pg-migrate a propósito.
--
-- EJECUTAR SOLO CONTRA LA BASE LOCAL (127.0.0.1:54322), nunca contra
-- Producción. Como red de seguridad, el script aborta si no encuentra el
-- usuario fijo de tests admin@test.local (solo existe en la base de tests).
--
--   psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
--     -f scripts/limpieza-datos-prueba-727.sql
--
-- Dry-run por defecto: termina en ROLLBACK, así que no cambia nada aunque lo
-- ejecutes tal cual. Revisa los conteos que imprime; si tienen sentido,
-- cambia la última línea de "rollback;" a "commit;" y vuelve a ejecutarlo.
--
-- Por qué hay huérfanos: hasta la #727, `registroDeLimpieza().limpiar()`
-- borraba fila a fila y los usuarios iban los últimos; en la suite completa
-- el `afterAll` se pasaba del hookTimeout (10 s) y el resto de usuarios de
-- ese fichero se quedaba sin borrar (182 el 2026-10-10, 215 al escribir
-- esto). La #727 ya evita que se sigan acumulando; esto es solo la purga
-- de lo acumulado.
--
-- Qué identifica como "de prueba" (y qué NO toca):
--   - usuarios: email "<prefijo>-<uuid>@test.local" (crearPerfilDePrueba
--     en los tests: deportista-<uuid>, entrenador-587-<uuid>, ...). Los
--     usuarios fijos de tests/setup/seedUsuarios.ts (USUARIOS_PRUEBA) no
--     llevan UUID en el email, y además se excluyen por nombre. Se excluyen
--     los que tengan historial_balones a su nombre (FK sin cascada). Se
--     borra también su persona (roles, altas en equipo, vínculos de
--     familia, acuses... caen en cascada), sus intentos de acceso bloqueado
--     y sus operaciones (ambas FK son SET NULL, no CASCADE).
--   - personas sin cuenta con un UUID en el nombre ("Deportista de prueba
--     <uuid>", "Tutor <uuid>", ...): los datos dados de alta a mano no
--     llevan UUID en el nombre.
--   - auditoria_datos_personales: la de las personas borradas aquí y la que
--     apunta a una persona que ya no existe (en local, siempre restos de
--     tests). OJO: si en local has suprimido a mano a alguna persona y
--     quieres conservar su rastro de auditoría, comenta el bloque 2d.

begin;

do $$
begin
  if not exists (select 1 from usuarios where email = 'admin@test.local') then
    raise exception 'No es la base local de tests (no existe admin@test.local): abortado.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Localizar los ids de prueba
-- ---------------------------------------------------------------------------

create temporary table tmp_usuarios_prueba as
select u.id, u.email, u.persona_id
  from usuarios u
 where u.email ~ '^[a-z0-9-]+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@test\.local$'
   and u.email not in (
     'admin@test.local', 'secretaria@test.local', 'director-tecnico@test.local',
     'responsable-material@test.local', 'principal@test.local',
     'secundario@test.local', 'ajeno@test.local'
   )
   and not exists (select 1 from historial_balones hb where hb.cambiado_por = u.id);

create temporary table tmp_personas_prueba as
select persona_id as id from tmp_usuarios_prueba where persona_id is not null
union
select p.id
  from personas p
 where p.nombre ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
   and not exists (select 1 from usuarios u where u.persona_id = p.id);

select 'usuarios de prueba a borrar' as que, count(*) from tmp_usuarios_prueba
union all
select 'personas de prueba a borrar (con y sin cuenta)', count(*) from tmp_personas_prueba;

-- ---------------------------------------------------------------------------
-- 2. Borrar
-- ---------------------------------------------------------------------------

-- 2a. Dependientes con ON DELETE SET NULL (sobrevivirían a la persona).
delete from historial_intentos_acceso_bloqueado
 where usuario_id in (select id from tmp_usuarios_prueba)
    or email in (select email from tmp_usuarios_prueba);

delete from operaciones where persona_id in (select id from tmp_personas_prueba);

-- 2b. Usuarios y personas.
delete from usuarios where id in (select id from tmp_usuarios_prueba);
delete from personas where id in (select id from tmp_personas_prueba);

-- 2c. Auditoría de lo borrado arriba (incluye los DELETE que acaban de
--     escribir los propios triggers de auditoría al borrar).
delete from auditoria_datos_personales where persona_id in (select id from tmp_personas_prueba);

-- 2d. Auditoría huérfana (persona que ya no existe). Comentar este bloque si
--     se quiere conservar el rastro de supresiones hechas a mano.
delete from auditoria_datos_personales a
 where a.persona_id is not null
   and not exists (select 1 from personas p where p.id = a.persona_id);

-- ---------------------------------------------------------------------------
-- 3. Comprobación
-- ---------------------------------------------------------------------------

select 'usuarios <prefijo>-<uuid>@test.local restantes (deberían quedar 0 salvo excluidos)' as que, count(*)
  from usuarios
 where email ~ '-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@test\.local$'
union all
select 'usuarios restantes', count(*) from usuarios
union all
select 'personas restantes', count(*) from personas
union all
select 'auditoría restante', count(*) from auditoria_datos_personales;

rollback; -- cambiar a "commit;" tras revisar los conteos
