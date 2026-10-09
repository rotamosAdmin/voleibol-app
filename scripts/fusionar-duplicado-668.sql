-- ============================================================================
-- Fusión puntual de una persona duplicada por la importación CSV (bugfix #668)
-- ============================================================================
--
-- Esto NO es una migración: no toca el esquema, solo corrige filas.
--
-- Contexto: la entrenadora "Paula Carrillo Bernal" también juega y venía en
-- un CSV de alta masiva de deportistas. La importación creó una segunda
-- persona con el mismo nombre y solo el rol `deportista`. Desde el bugfix
-- #668 la importación ya no lo hace (la fila da error).
--
-- Se usa en DOS pasos:
--
--   PASO 1 (solo lectura): ejecuta únicamente la consulta "PASO 1" de abajo.
--   Lista las personas cuyo nombre se parece (sin tildes ni mayúsculas, por
--   nombre de pila y el principio del apellido — la duplicada de Producción se
--   llama "Carrilllo", con tres eles), con sus roles, equipos y cuentas.
--   La ORIGINAL es la que tiene rol `entrenador`; el DUPLICADO, la que solo
--   tiene `deportista` (normalmente la creada más tarde, `created_at`).
--
--   PASO 2: copia los dos `id` en v_original y v_duplicado del bloque
--   "PASO 2" y ejecuta desde "begin;" hasta el final.
--
-- Qué hace el PASO 2, en una sola transacción:
--   1. Comprueba que v_original no es deportista y que v_duplicado tiene
--      `deportista` como único rol. Si no, aborta sin tocar nada.
--   2. Pasa del duplicado a la original: altas en equipo (con dorsal,
--      posiciones y capitanía, que cuelgan del alta), asistencias,
--      convocatorias, vínculos con familias, operaciones y DNI (si la
--      original no tiene). Si la original no tiene fecha de nacimiento, copia
--      la del duplicado.
--   3. Añade el rol `deportista` a la original.
--   4. Borra el duplicado, con su cuenta si tenía (en cascada).
--
-- La cuenta, el usuario y la contraseña de la original no se tocan: sigue
-- entrando igual. Si el duplicado tenía cuenta, esa cuenta desaparece.
--
-- Dry-run por defecto: el PASO 2 termina en ROLLBACK. Revisa lo que imprime
-- (NOTICE y la consulta final) y, si tiene sentido, cambia la última línea a
-- "commit;" y vuelve a ejecutarlo.
-- ============================================================================

-- PASO 1 (solo lectura) ------------------------------------------------------
select p.id, p.nombre, p.created_at, p.fecha_nacimiento,
       (select string_agg(pr.rol, ', ' order by pr.rol) from persona_roles pr where pr.persona_id = p.id) as roles,
       (select string_agg(e.nombre, ', ') from equipo_deportistas ed join equipos e on e.id = ed.equipo_id
         where ed.persona_id = p.id and ed.fecha_baja is null) as equipos,
       (select string_agg(coalesce(u.username, u.email), ', ') from usuarios u where u.persona_id = p.id) as cuentas
  from personas p
 where translate(lower(p.nombre_pila), 'áéíóúü', 'aeiouu') like '%paula%'
   and translate(lower(p.primer_apellido || ' ' || coalesce(p.segundo_apellido, '')), 'áéíóúü', 'aeiouu') like '%carril%'
 order by p.created_at;

-- PASO 2 ---------------------------------------------------------------------
begin;

do $$
declare
  v_original constant uuid := '00000000-0000-0000-0000-000000000000';  -- id de la entrenadora (PASO 1)
  v_duplicado constant uuid := '00000000-0000-0000-0000-000000000000'; -- id de la deportista duplicada (PASO 1)
  v_filas int;
begin
  if v_original = v_duplicado then
    raise exception 'v_original y v_duplicado son el mismo id. No se toca nada.';
  end if;
  if not exists (select 1 from personas where id = v_original)
     or exists (select 1 from persona_roles where persona_id = v_original and rol = 'deportista') then
    raise exception 'v_original no existe o ya es deportista. No se toca nada.';
  end if;
  if not exists (select 1 from persona_roles where persona_id = v_duplicado and rol = 'deportista')
     or exists (select 1 from persona_roles where persona_id = v_duplicado and rol <> 'deportista') then
    raise exception 'v_duplicado no existe o no tiene deportista como único rol. No se toca nada.';
  end if;
  raise notice 'Original: %  ·  Duplicado: %', v_original, v_duplicado;

  update equipo_deportistas set persona_id = v_original where persona_id = v_duplicado;
  get diagnostics v_filas = row_count;
  raise notice 'Altas en equipo movidas: %', v_filas;

  update asistencias_evento set deportista_id = v_original where deportista_id = v_duplicado;
  get diagnostics v_filas = row_count;
  raise notice 'Asistencias movidas: %', v_filas;

  update convocatorias_partido set deportista_id = v_original where deportista_id = v_duplicado;
  get diagnostics v_filas = row_count;
  raise notice 'Convocatorias movidas: %', v_filas;

  update familiares_deportista fd set persona_deportista_id = v_original
   where fd.persona_deportista_id = v_duplicado
     and not exists (
       select 1 from familiares_deportista otra
        where otra.familia_id = fd.familia_id and otra.persona_deportista_id = v_original
     );
  get diagnostics v_filas = row_count;
  raise notice 'Vínculos con familias movidos: %', v_filas;

  update operaciones set persona_id = v_original where persona_id = v_duplicado;
  get diagnostics v_filas = row_count;
  raise notice 'Operaciones movidas: %', v_filas;

  update datos_federativos_persona set persona_id = v_original
   where persona_id = v_duplicado
     and not exists (select 1 from datos_federativos_persona where persona_id = v_original);
  get diagnostics v_filas = row_count;
  raise notice 'DNI movido: %', v_filas;

  update personas o
     set fecha_nacimiento = d.fecha_nacimiento,
         fecha_nacimiento_solo_anio = d.fecha_nacimiento_solo_anio,
         mayor_de_14_sin_fecha = d.mayor_de_14_sin_fecha
    from personas d
   where o.id = v_original
     and d.id = v_duplicado
     and o.fecha_nacimiento is null
     and d.fecha_nacimiento is not null;
  get diagnostics v_filas = row_count;
  raise notice 'Fecha de nacimiento copiada: %', v_filas;

  insert into persona_roles (persona_id, rol, club_id)
  select id, 'deportista', club_id from personas where id = v_original;

  delete from personas where id = v_duplicado;
  raise notice 'Duplicado borrado.';
end $$;

-- Comprobación: debe quedar una sola persona, con los roles entrenador y
-- deportista y con su equipo (mismo filtro que el PASO 1).
select p.id, p.nombre, p.fecha_nacimiento,
       (select string_agg(pr.rol, ', ' order by pr.rol) from persona_roles pr where pr.persona_id = p.id) as roles,
       (select string_agg(e.nombre, ', ') from equipo_deportistas ed join equipos e on e.id = ed.equipo_id
         where ed.persona_id = p.id and ed.fecha_baja is null) as equipos,
       (select string_agg(coalesce(u.username, u.email), ', ') from usuarios u where u.persona_id = p.id) as cuentas
  from personas p
 where translate(lower(p.nombre_pila), 'áéíóúü', 'aeiouu') like '%paula%'
   and translate(lower(p.primer_apellido || ' ' || coalesce(p.segundo_apellido, '')), 'áéíóúü', 'aeiouu') like '%carril%';

rollback;
