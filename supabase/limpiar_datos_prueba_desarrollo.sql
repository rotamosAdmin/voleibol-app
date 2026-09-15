-- ============================================================
-- Techdebt #296: Limpieza puntual de datos de prueba en desarrollo
-- ============================================================
-- Esto NO es una migración de esquema (no toca docs/schema.sql ni
-- migrations/) — es un script de DATOS, de ejecución manual, pensado
-- para vaciar la acumulación de basura en la base de datos de desarrollo
-- (Supabase local): más de 6000 filas en equipos, más de 5000 en
-- pabellones y casi 1000 en incidencias en el momento de escribir esto,
-- ninguna de ellas sembrada por supabase/seed.sql. El volumen hacía
-- ilegible el cuadrante al probar la app.
--
-- Por qué existía esta basura: los 34 ficheros de tests/ que insertan
-- filas en equipos/pabellones/incidencias no las borraban después. Ya
-- corregido (misma issue #296): ahora usan tests/setup/limpiezaDatosPrueba.ts
-- (equivalente de borrarUsuarioDePrueba para estas tres tablas), así que la
-- suite ya no vuelve a acumular basura. Este script solo resuelve el
-- síntoma ya acumulado ANTES de esa corrección — ejecútalo una vez para
-- limpiar el arrastre histórico.
--
-- Qué borra: TODO equipos, pabellones (salvo el pabellón semilla
-- '00000000-0000-0000-0000-000000000001' y su cancha semilla
-- '00000000-0000-0000-0000-000000000002', usados como fixtures fijos por
-- varios tests) e incidencias, junto con las filas que dependen de ellos
-- por FK ON DELETE RESTRICT (sesiones, partidos, horarios_planificados,
-- equipo_jugadores) para poder borrar los equipos. El resto de
-- dependientes (historial_balones, historial_reasignaciones,
-- historial_cancelaciones, equipo_jugador_posiciones,
-- horarios_ocurrencias_canceladas) caen solos vía ON DELETE CASCADE.
--
-- Qué NO toca: personas, usuarios, clubes, temporadas, ni cualquier otra
-- tabla no mencionada en la issue #296.
--
-- CLAUDE.md: Claude Code nunca ejecuta esto — lo ejecuta el usuario,
-- confirmando antes contra qué entorno apunta DATABASE_URL/.env activo
-- (ver "trampa conocida" de .env.local en docs/CI.md).
-- ============================================================

-- Un único bloque DO: es una sola sentencia (necesario para poder lanzarlo
-- con `supabase db query --file`, que no admite varias sentencias sueltas
-- en la misma consulta preparada) y ya se ejecuta de forma atómica por sí
-- solo, sin necesitar un begin/commit explícito alrededor.
do $$
declare
  v_pabellon_seed uuid := '00000000-0000-0000-0000-000000000001';
begin
  raise notice 'Antes de borrar: % equipos, % pabellones, % incidencias',
    (select count(*) from equipos),
    (select count(*) from pabellones),
    (select count(*) from incidencias);

  delete from incidencias;
  delete from sesiones;
  delete from partidos;
  delete from horarios_planificados;
  delete from equipo_jugadores;
  delete from equipos;

  -- Las canchas de los pabellones borrados caen en cascada
  -- (canchas_pabellon_id_fkey ON DELETE CASCADE).
  delete from pabellones where id <> v_pabellon_seed;

  raise notice 'Después de borrar: % equipos, % pabellones, % incidencias',
    (select count(*) from equipos),
    (select count(*) from pabellones),
    (select count(*) from incidencias);
end $$;
