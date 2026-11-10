-- Up Migration

-- Feature #1063 (análisis #564): Clupik pone un reto anti-bots a toda visita
-- que no sea un navegador, así que la app no lee su web. El admin guarda desde
-- su navegador el calendario y la clasificación de cada grupo y los sube a
-- este bucket, en `<temporada>/<categoría>/<fase>/<grupo>/`
-- (lib/competiciones/proveedores/almacenClupik.ts).
--
-- Privado y sin políticas sobre storage.objects: solo lo lee (y crea las
-- carpetas de las categorías) la app con la service role; el admin sube desde
-- el panel de Supabase. Idempotente, como el de escudos (#738).
INSERT INTO "storage"."buckets" ("id", "name", "public")
VALUES ('clupik', 'clupik', false)
ON CONFLICT ("id") DO NOTHING;

-- Down Migration

-- El bucket no se borra: con objetos dentro Supabase no deja hacerlo por SQL
-- (ver la migración de la techdebt #574); se vacía y borra a mano si hace falta.
SELECT 1;
