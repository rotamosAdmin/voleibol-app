-- Up Migration

-- Feature #799: información adicional en cada partido.
--
-- `resultado_manual`: el marcador de un partido sincronizado lo ha puesto
-- a mano un administrador (la federación tarda en subirlo o el acta tiene
-- errores). La sincronización no lo pisa hasta que el organizador da el
-- partido por finalizado con un marcador válido; entonces el suyo lo
-- sustituye y la marca vuelve a `false`. Mientras está marcado, la
-- clasificación (la oficial) no incluye ese partido: asterisco.
--
-- `posicion_propia` / `posicion_rival`: posición de nuestro equipo y del
-- rival en la clasificación con la que llegan al partido. Cada
-- sincronización la actualiza solo en los partidos que aún no han
-- empezado; después queda fija (la clasificación se reescribe entera y no
-- guarda histórico). `null` sin jornadas disputadas, sin clasificación o
-- con el rival no encontrado en ella.
ALTER TABLE "public"."partidos"
    ADD COLUMN "resultado_manual" boolean DEFAULT false NOT NULL,
    ADD COLUMN "posicion_propia" integer,
    ADD COLUMN "posicion_rival" integer,
    ADD CONSTRAINT "partidos_posicion_propia_check" CHECK ("posicion_propia" > 0),
    ADD CONSTRAINT "partidos_posicion_rival_check" CHECK ("posicion_rival" > 0);

-- La web pública muestra lo mismo: columnas nuevas al final de la vista
-- (CREATE OR REPLACE solo permite añadir por detrás; los permisos se
-- conservan). `competicion_id` para el análisis del rival (clasificación y
-- enfrentamientos de la misma competición).
CREATE OR REPLACE VIEW public.web_publica_partidos AS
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
  ca.nombre AS cancha_nombre, pa.nombre AS pabellon_nombre, pa.direccion AS pabellon_direccion,
  p.competicion_id, p.resultado_manual, p.posicion_propia, p.posicion_rival
FROM public.partidos p
JOIN public.eventos e ON e.id = p.evento_id
JOIN public.equipos eq ON eq.id = e.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa
LEFT JOIN public.competiciones c ON c.id = p.competicion_id
LEFT JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
LEFT JOIN public.canchas ca ON ca.id = e.cancha_id
LEFT JOIN public.pabellones pa ON pa.id = ca.pabellon_id;

-- Down Migration

-- Una vista no puede perder columnas con CREATE OR REPLACE: se recrea con
-- sus permisos (los de la feature #728).
DROP VIEW public.web_publica_partidos;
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

REVOKE ALL ON public.web_publica_partidos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_partidos TO web_publica;

ALTER TABLE "public"."partidos"
    DROP COLUMN "posicion_rival",
    DROP COLUMN "posicion_propia",
    DROP COLUMN "resultado_manual";
