-- Up Migration

-- Bugfix #823: la web pública (#728) muestra la franja de patrocinadores del
-- pie de la app (#815), con su «Orden aleatorio» (#819). Solo la franja: los
-- logotipos y adónde lleva pulsarlos. Nada de contacto (dirección, persona,
-- teléfono, email): la web es abierta y la modal de la cabecera (#814) no se
-- publica (decisión de la usuaria).
--
-- Mismo patrón que las vistas de la #728: de `postgres`, sin pasar por RLS,
-- solo columnas públicas y solo los activos.
CREATE VIEW public.web_publica_patrocinadores AS
SELECT
  p.id,
  p.club_id,
  p.nombre,
  p.logo_url,
  p.web,
  p.destino_logo,
  p.orden
FROM public.patrocinadores p
WHERE p.activo;

-- «Orden aleatorio» al final de la vista del club (CREATE OR REPLACE solo
-- deja añadir columnas al final).
CREATE OR REPLACE VIEW public.web_publica_club AS
SELECT
  cl.id,
  cl.nombre,
  cl.nombre_corto,
  cl.escudo_url,
  cl.paleta,
  t.id AS temporada_id,
  t.nombre AS temporada_nombre,
  cl.patrocinadores_orden_aleatorio
FROM public.clubes cl
LEFT JOIN public.temporadas t ON t.club_id = cl.id AND t.activa;

REVOKE ALL ON public.web_publica_patrocinadores FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_patrocinadores TO web_publica;

-- Down Migration

DROP VIEW public.web_publica_patrocinadores;

-- Quitar una columna exige recrear la vista (y sus permisos, como en la #728).
DROP VIEW public.web_publica_club;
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

REVOKE ALL ON public.web_publica_club FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_club TO web_publica;
