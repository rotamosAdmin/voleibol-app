-- Up Migration

-- Bugfix #1030: la web pública ordena las competiciones de cada equipo
-- como la app (`sqlOrdenCompeticiones`): la que no ha terminado primero y
-- las terminadas después. Para eso la vista expone la fecha de fin y la de
-- alta de la competición, al final (CREATE OR REPLACE solo permite añadir
-- por detrás; los permisos se conservan). `datos.json` no cambia de forma:
-- solo el orden de `clasificaciones`.
CREATE OR REPLACE VIEW public.web_publica_clasificaciones AS
SELECT
  eq.club_id,
  c.equipo_id,
  c.id AS competicion_id,
  c.nombre AS competicion_nombre, c.categoria AS competicion_categoria, c.genero AS competicion_genero,
  c.division AS competicion_division, c.grupo AS competicion_grupo, c.tipo_competicion,
  pc.code AS proveedor_code,
  cf.equipo_nombre, cf.equipo_id AS fila_equipo_id, cf.posicion, cf.puntos,
  cf.partidos_jugados, cf.partidos_ganados, cf.partidos_perdidos, cf.club_id_externo,
  cf.partidos_ganados_3, cf.partidos_ganados_2, cf.partidos_perdidos_1, cf.partidos_perdidos_0,
  cf.sets_favor, cf.sets_contra, cf.puntos_favor, cf.puntos_contra,
  c.fecha_fin AS competicion_fecha_fin, c.created_at AS competicion_creada_en
FROM public.competiciones c
JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
JOIN public.equipos eq ON eq.id = c.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
JOIN public.clasificaciones cf ON cf.competicion_id = c.id;

-- Down Migration

-- Una vista no puede perder columnas con CREATE OR REPLACE: se recrea la
-- de la feature #742 con sus permisos.
DROP VIEW public.web_publica_clasificaciones;

CREATE VIEW public.web_publica_clasificaciones AS
SELECT
  eq.club_id,
  c.equipo_id,
  c.id AS competicion_id,
  c.nombre AS competicion_nombre, c.categoria AS competicion_categoria, c.genero AS competicion_genero,
  c.division AS competicion_division, c.grupo AS competicion_grupo, c.tipo_competicion,
  pc.code AS proveedor_code,
  cf.equipo_nombre, cf.equipo_id AS fila_equipo_id, cf.posicion, cf.puntos,
  cf.partidos_jugados, cf.partidos_ganados, cf.partidos_perdidos, cf.club_id_externo,
  cf.partidos_ganados_3, cf.partidos_ganados_2, cf.partidos_perdidos_1, cf.partidos_perdidos_0,
  cf.sets_favor, cf.sets_contra, cf.puntos_favor, cf.puntos_contra
FROM public.competiciones c
JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
JOIN public.equipos eq ON eq.id = c.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
JOIN public.clasificaciones cf ON cf.competicion_id = c.id;

REVOKE ALL ON public.web_publica_clasificaciones FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_clasificaciones TO web_publica;
