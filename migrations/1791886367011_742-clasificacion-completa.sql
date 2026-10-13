-- Up Migration

-- Feature #742: clasificación completa. Además de puntos y partidos
-- jugados/ganados/perdidos, cada fila guarda lo que dan FMVB/RFEVB
-- (`competiciones/getClasificacionGrupo`): ganados 3-0/3-1 (`ganados3`) y
-- 3-2 (`ganados2`), perdidos 2-3 (`perdidos1`) y 0-3/1-3 (`perdidos0`),
-- sets y puntos a favor y en contra. Nulables: Manual/CSV no los dan y las
-- filas ya guardadas los rellenan en su siguiente sincronización (la
-- clasificación se reescribe entera cada vez).
ALTER TABLE "public"."clasificaciones"
    ADD COLUMN "partidos_ganados_3" integer,
    ADD COLUMN "partidos_ganados_2" integer,
    ADD COLUMN "partidos_perdidos_1" integer,
    ADD COLUMN "partidos_perdidos_0" integer,
    ADD COLUMN "sets_favor" integer,
    ADD COLUMN "sets_contra" integer,
    ADD COLUMN "puntos_favor" integer,
    ADD COLUMN "puntos_contra" integer;

-- La web pública pinta la misma tabla: columnas nuevas al final de la
-- vista (CREATE OR REPLACE solo permite añadir por detrás; los permisos se
-- conservan).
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
  cf.sets_favor, cf.sets_contra, cf.puntos_favor, cf.puntos_contra
FROM public.competiciones c
JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
JOIN public.equipos eq ON eq.id = c.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
JOIN public.clasificaciones cf ON cf.competicion_id = c.id;

-- Down Migration

-- Una vista no puede perder columnas con CREATE OR REPLACE: se recrea la
-- de la feature #728 con sus permisos.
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
  cf.partidos_jugados, cf.partidos_ganados, cf.partidos_perdidos, cf.club_id_externo
FROM public.competiciones c
JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
JOIN public.equipos eq ON eq.id = c.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
JOIN public.clasificaciones cf ON cf.competicion_id = c.id;

REVOKE ALL ON public.web_publica_clasificaciones FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_clasificaciones TO web_publica;

ALTER TABLE "public"."clasificaciones"
    DROP COLUMN "puntos_contra",
    DROP COLUMN "puntos_favor",
    DROP COLUMN "sets_contra",
    DROP COLUMN "sets_favor",
    DROP COLUMN "partidos_perdidos_0",
    DROP COLUMN "partidos_perdidos_1",
    DROP COLUMN "partidos_ganados_2",
    DROP COLUMN "partidos_ganados_3";
