-- Up Migration

-- Feature #877 (épica #871): el acta de un partido de liga se ve fuera del
-- área del árbitro. `partidos.acta_liga` la guarda la sincronización
-- (`LigaAdapter`, #833) junto al resultado: horas, sets, evolución de los
-- puntos y, como dato de la app, el nombre del árbitro y de quien corrigió el
-- resultado. Solo la rellena un partido de una competición de liga ya
-- finalizado; deja de existir si el partido deja de estarlo.
ALTER TABLE "public"."partidos"
    ADD COLUMN "acta_liga" jsonb;

-- La web pública muestra el acta SIN el nombre del árbitro ni ningún dato de
-- personas: la vista quita `arbitroInicia`, `arbitroFinaliza` y
-- `correcciones` (quién corrigió), de modo que no salen de la base de datos.
-- Columna nueva al final (CREATE OR REPLACE solo permite añadir por detrás;
-- los permisos se conservan).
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
  CASE WHEN pc.ofrece_acta AND p.estado = 'finalizado' THEN p.acta_url END AS acta_url,
  CASE WHEN p.estado = 'finalizado' THEN p.acta_liga - 'arbitroInicia' - 'arbitroFinaliza' - 'correcciones' END AS acta_liga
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

REVOKE ALL ON public.web_publica_partidos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_partidos TO web_publica;

ALTER TABLE "public"."partidos" DROP COLUMN "acta_liga";
