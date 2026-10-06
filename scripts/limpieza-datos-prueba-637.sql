-- ============================================================================
-- Limpieza puntual de personas/familias de prueba acumuladas en LOCAL
-- (feature #637)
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
--     -f scripts/limpieza-datos-prueba-637.sql
--
-- Dry-run por defecto: termina en ROLLBACK, así que no cambia nada aunque lo
-- ejecutes tal cual. Revisa los conteos que imprime la sección 3; si tienen
-- sentido, cambia la última línea de "rollback;" a "commit;" y vuelve a
-- ejecutarlo.
--
-- Qué identifica como "de prueba" (y qué NO toca):
--   - personas: las que llevan un UUID en el nombre ("Persona de prueba
--     <uuid>", "Jugador de prueba <uuid>", "Deportista de prueba <uuid>",
--     "Hijo de prueba <uuid>", "tutor-<uuid>@test.local", ...) Y que, si
--     tienen cuenta, es con un email @test.local. Los datos dados de alta a
--     mano no llevan UUID en el nombre; los usuarios fijos de
--     tests/setup/seedUsuarios.ts (USUARIOS_PRUEBA) tampoco, así que nunca se
--     tocan. Se excluyen las que tengan historial_balones a su nombre (FK sin
--     cascada). Sus usuarios, roles, vínculos de familia, altas en equipo,
--     DNI, acuses, etc. caen en cascada.
--   - familias: las que, tras lo anterior, se quedan sin ningún tutor y sin
--     ningún hijo (una familia real siempre tiene al menos un tutor).
--   - auditoria_datos_personales:
--       a) la de las personas y familias borradas aquí;
--       b) los UPDATE de solo password_hash/activo sobre los usuarios fijos
--          de tests (los dejaba crearUsuariosDePrueba() en cada fichero, y
--          tests/lib/proxy.test.ts al desactivar/reactivar a "ajeno");
--       c) las que apuntan a una persona o familia que ya no existe — en
--          local son siempre restos de tests que borraban personas/familias
--          sin su auditoría. OJO: si en local has suprimido a mano a alguna
--          persona y quieres conservar su rastro de auditoría, comenta el
--          bloque 2c.
--
-- Esta lista de patrones es la de hoy (2026-10-06). El fix de la feature
-- #637 ya evita que la suite siga acumulando estas filas; esto es solo la
-- purga del backlog previo.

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

create temporary table tmp_personas_prueba as
select p.id, p.nombre
  from personas p
 where p.nombre ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
   and not exists (
     select 1 from usuarios u
      where u.persona_id = p.id
        and (u.email is null or u.email not like '%@test.local')
   )
   and not exists (
     select 1 from historial_balones hb
       join usuarios u on u.id = hb.cambiado_por
      where u.persona_id = p.id
   );

create temporary table tmp_personas_fijas as
select u.persona_id
  from usuarios u
 where u.email in (
   'admin@test.local', 'secretaria@test.local', 'director-tecnico@test.local',
   'responsable-material@test.local', 'principal@test.local',
   'secundario@test.local', 'ajeno@test.local'
 );

select 'personas de prueba a borrar' as que, count(*) from tmp_personas_prueba;

-- ---------------------------------------------------------------------------
-- 2. Borrar
-- ---------------------------------------------------------------------------

delete from personas where id in (select id from tmp_personas_prueba);

create temporary table tmp_familias_vacias as
select f.id
  from familias f
 where not exists (select 1 from familia_tutores t where t.familia_id = f.id)
   and not exists (select 1 from familiares_deportista d where d.familia_id = f.id);

select 'familias vacías a borrar' as que, count(*) from tmp_familias_vacias;

delete from familias where id in (select id from tmp_familias_vacias);

-- 2a. Auditoría de lo borrado arriba (incluye los DELETE que acaban de
--     escribir los propios triggers de auditoría al borrar).
delete from auditoria_datos_personales
 where persona_id in (select id from tmp_personas_prueba)
    or (tabla = 'familias' and registro_id in (select id from tmp_familias_vacias));

-- 2b. UPDATE de solo password_hash/activo sobre los usuarios fijos de tests.
delete from auditoria_datos_personales a
 where a.persona_id in (select persona_id from tmp_personas_fijas)
   and a.tabla = 'usuarios'
   and a.operacion = 'UPDATE'
   and (select array_agg(k) from jsonb_object_keys(coalesce(a.valores_anteriores, '{}'::jsonb)) k)
       <@ array['password_hash', 'activo'];

-- 2c. Auditoría huérfana (persona o familia que ya no existe). Comentar este
--     bloque si se quiere conservar el rastro de supresiones hechas a mano.
delete from auditoria_datos_personales a
 where (a.persona_id is not null and not exists (select 1 from personas p where p.id = a.persona_id))
    or (a.tabla = 'familias' and not exists (select 1 from familias f where f.id = a.registro_id));

-- ---------------------------------------------------------------------------
-- 3. Comprobación
-- ---------------------------------------------------------------------------

select 'personas con UUID en el nombre (deberían quedar 0 salvo excluidas)' as que, count(*)
  from personas where nombre ~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
union all
select 'personas restantes', count(*) from personas
union all
select 'familias restantes', count(*) from familias
union all
select 'auditoría restante', count(*) from auditoria_datos_personales;

rollback; -- cambiar a "commit;" tras revisar los conteos
