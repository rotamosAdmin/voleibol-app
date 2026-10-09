-- Techdebt #664: SOLO PARA LA BASE LOCAL. Lo ejecuta la usuaria, nunca Claude Code.
--
-- Corrige la versión 1 de `textos_legales` cuando se sembró desde una copia de
-- trabajo con CRLF (antes de `.gitattributes`): quita los `\r` y la línea del
-- DPD que el `replace(..., E'...\n', '')` de la migración 577 no llegó a
-- quitar, y recalcula `hash` (el trigger que lo fija solo actúa en INSERT).
-- Actualiza la fila en sitio — mismo `id`, así que los acuses locales
-- (`aceptaciones_textos_legales`) siguen apuntando a ella. No crea versión 2.
--
-- `textos_legales` es inmutable por trigger: se desactiva solo dentro de esta
-- transacción. Si no hay ninguna fila con `\r` (Producción, o una base local
-- ya correcta), aborta sin tocar nada.
--
-- Desde cmd.exe, sin psql instalado en Windows:
--   docker exec -i supabase_db_voleibol-app psql -U postgres -v ON_ERROR_STOP=1 < scripts\corregir-crlf-textos-legales-664.sql

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.textos_legales WHERE position(E'\r' IN contenido) > 0) THEN
    RAISE EXCEPTION 'textos_legales no tiene retornos de carro: nada que corregir';
  END IF;
END;
$$;

ALTER TABLE public.textos_legales DISABLE TRIGGER textos_legales_inmutable;

UPDATE public.textos_legales t
SET contenido = x.contenido,
    hash = encode(sha256(convert_to(x.contenido, 'UTF8')), 'hex')
FROM (
  SELECT t2.id,
         CASE WHEN c.dpd_contacto IS NULL
           THEN replace(replace(t2.contenido, E'\r', ''), E'- **Delegado de protección de datos:** \n', '')
           ELSE replace(t2.contenido, E'\r', '')
         END AS contenido
  FROM public.textos_legales t2
  JOIN public.clubes c ON c.id = t2.club_id
  WHERE t2.tipo = 'privacidad'
    AND t2.version = 1
    AND position(E'\r' IN t2.contenido) > 0
) x
WHERE t.id = x.id;

ALTER TABLE public.textos_legales ENABLE TRIGGER textos_legales_inmutable;

COMMIT;
