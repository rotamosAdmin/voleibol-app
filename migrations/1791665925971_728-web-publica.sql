-- Up Migration

-- Feature #728: web pública de partidos y clasificación (GitHub Pages,
-- rotamos.github.io/<slug>/). Un workflow de GitHub Actions lee estas vistas
-- y publica un `datos.json` estático por club: la web nunca consulta la base
-- de datos desde el navegador (anon/authenticated siguen sin acceso, #656).
--
-- Rol `web_publica`: solo lectura y solo de estas 4 vistas. Se crea sin
-- LOGIN ni contraseña (nunca van en una migración), igual que `app_voleibol`
-- (#583): en cada entorno, `ALTER ROLE web_publica WITH LOGIN PASSWORD ...`
-- a mano (docs/CI.md).
--
-- Las vistas son de `postgres` (sin `security_invoker`): leen con los
-- permisos de su dueño, sin pasar por RLS, y exponen solo columnas públicas
-- — nada de personas (entrenadores, convocatoria, asistencia), incidencias
-- ni material. Limitadas a la temporada activa de cada club.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'web_publica') THEN
    CREATE ROLE web_publica NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

-- Club e identidad (Ajustes › Identidad y Apariencia) con su temporada activa.
CREATE VIEW public.web_publica_club AS
SELECT
  cl.id,
  cl.nombre,
  cl.nombre_corto,
  cl.escudo_url,
  cl.paleta,
  t.id AS temporada_id,
  t.nombre AS temporada_nombre
FROM public.clubes cl
LEFT JOIN public.temporadas t ON t.club_id = cl.id AND t.activa;

-- Equipos de la temporada activa (opciones de "elegir equipos" y del filtro).
CREATE VIEW public.web_publica_equipos AS
SELECT eq.club_id, eq.id, eq.nombre
FROM public.equipos eq
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa;

-- Partidos de los equipos de la temporada activa: las mismas columnas que
-- `consultarPartidosCalendario` (lib/deportista/obtenerCalendarioPartidosDeportista.ts)
-- y la etiqueta de competición de `obtenerPartidosAdmin`, sin entrenador,
-- asistencia ni convocatoria.
CREATE VIEW public.web_publica_partidos AS
SELECT
  eq.club_id,
  p.id, p.evento_id, p.rival, p.es_local, p.lugar, p.direccion, p.estado, p.jornada,
  p.origen, p.club_id_externo, p.rival_club_id_externo, p.fecha_por_confirmar,
  p.sets_favor, p.sets_contra,
  p.set1_favor, p.set1_contra, p.set2_favor, p.set2_contra, p.set3_favor, p.set3_contra,
  p.set4_favor, p.set4_contra, p.set5_favor, p.set5_contra,
  e.fecha_hora, e.duracion_minutos,
  eq.id AS equipo_id, eq.nombre AS equipo_nombre, eq.tipo_liga, eq.categoria,
  p.competicion AS competicion_libre,
  c.id IS NOT NULL AS tiene_competicion,
  c.nombre AS competicion_nombre, c.categoria AS competicion_categoria, c.genero AS competicion_genero,
  c.division AS competicion_division, c.grupo AS competicion_grupo, c.tipo_competicion,
  pc.code AS proveedor_code,
  ca.nombre AS cancha_nombre, pa.nombre AS pabellon_nombre, pa.direccion AS pabellon_direccion
FROM public.partidos p
JOIN public.eventos e ON e.id = p.evento_id
JOIN public.equipos eq ON eq.id = e.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
LEFT JOIN public.competiciones c ON c.id = p.competicion_id
LEFT JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
LEFT JOIN public.canchas ca ON ca.id = e.cancha_id
LEFT JOIN public.pabellones pa ON pa.id = ca.pabellon_id;

-- Filas de clasificación de las competiciones de los equipos de la temporada
-- activa — mismas columnas que `obtenerClasificaciones`
-- (lib/competiciones/obtenerClasificaciones.ts).
CREATE VIEW public.web_publica_clasificaciones AS
SELECT
  eq.club_id,
  c.equipo_id,
  c.id AS competicion_id,
  c.nombre AS competicion_nombre, c.categoria AS competicion_categoria, c.genero AS competicion_genero,
  c.division AS competicion_division, c.grupo AS competicion_grupo, c.tipo_competicion,
  pc.code AS proveedor_code,
  cf.equipo_nombre, cf.equipo_id AS fila_equipo_id, cf.posicion, cf.puntos,
  cf.partidos_jugados, cf.partidos_ganados, cf.partidos_perdidos, cf.club_id_externo
FROM public.competiciones c
JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
JOIN public.equipos eq ON eq.id = c.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
JOIN public.clasificaciones cf ON cf.competicion_id = c.id;

-- Nadie más que `web_publica` (y la app, por los privilegios por defecto de
-- #583) las lee: fuera PUBLIC, anon y authenticated explícitamente, aunque
-- los privilegios por defecto ya no se los den (#656).
REVOKE ALL ON public.web_publica_club, public.web_publica_equipos, public.web_publica_partidos, public.web_publica_clasificaciones
  FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA public TO web_publica;
GRANT SELECT ON public.web_publica_club, public.web_publica_equipos, public.web_publica_partidos, public.web_publica_clasificaciones
  TO web_publica;

-- Down Migration

DROP VIEW public.web_publica_clasificaciones;
DROP VIEW public.web_publica_partidos;
DROP VIEW public.web_publica_equipos;
DROP VIEW public.web_publica_club;
REVOKE USAGE ON SCHEMA public FROM web_publica;
DROP ROLE web_publica;
