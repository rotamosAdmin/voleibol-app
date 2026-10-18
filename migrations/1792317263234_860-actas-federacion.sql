-- Up Migration

-- Feature #860: enlace al acta de un partido finalizado.
--
-- `proveedores_competicion.ofrece_acta`: el organizador permite consultar el
-- acta de sus partidos. Sin marcar por defecto; la Federación Madrileña
-- (FMVB) sí la ofrece y la RFEVB no.
--
-- `partidos.acta_url`: enlace al acta, que la sincronización guarda cuando
-- el partido está finalizado (sin acta irregular) y el organizador ofrece
-- acta. Nunca se muestra si el organizador deja de ofrecerla.
ALTER TABLE "public"."proveedores_competicion"
    ADD COLUMN "ofrece_acta" boolean DEFAULT false NOT NULL;

UPDATE "public"."proveedores_competicion" SET "ofrece_acta" = true WHERE "adaptador" = 'fmvb';

ALTER TABLE "public"."partidos"
    ADD COLUMN "acta_url" text;

-- La web pública muestra el mismo enlace: columna nueva al final de la vista
-- (CREATE OR REPLACE solo permite añadir por detrás; los permisos se
-- conservan). Solo sale con el organizador que ofrece acta y el partido
-- finalizado.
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
  p.competicion_id, p.resultado_manual, p.posicion_propia, p.posicion_rival,
  CASE WHEN pc.ofrece_acta AND p.estado = 'finalizado' THEN p.acta_url END AS acta_url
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

REVOKE ALL ON public.web_publica_partidos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_partidos TO web_publica;

ALTER TABLE "public"."partidos" DROP COLUMN "acta_url";
ALTER TABLE "public"."proveedores_competicion" DROP COLUMN "ofrece_acta";
