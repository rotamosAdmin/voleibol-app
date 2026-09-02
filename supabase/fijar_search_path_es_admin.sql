-- ============================================================
-- Deuda técnica #47: fijar search_path en es_admin()
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama techdebt/47-funcion-sin-searchpath).
--
-- Qué hace:
--   es_admin() es una función SECURITY DEFINER de la que dependen 9
--   funciones SECURITY DEFINER y 16 policies de RLS (es la base de casi
--   toda la seguridad del esquema), pero era la única función SECURITY
--   DEFINER sin SET "search_path" TO 'public' — inconsistente con el
--   resto y una práctica de seguridad recomendada en Postgres para
--   funciones SECURITY DEFINER, que evita que el search_path de quien
--   la invoca decida a qué objeto resuelve "perfiles". Ver issue #47.
--
--   CREATE OR REPLACE no cambia el OID ni los GRANT existentes, así que
--   las 16 policies y las 9 funciones que la llaman por nombre siguen
--   funcionando sin cambios; solo se añade la cláusula SET, la lógica
--   es idéntica.
--
-- Rollback: el CREATE OR REPLACE FUNCTION original (sin la cláusula
-- SET) queda comentado justo debajo, por si hiciera falta revertir.
--
-- Tras aplicar: forzar la recarga de la caché de esquema de PostgREST
-- (NOTIFY pgrst, 'reload schema' al final de este script).
--
-- Seguro de re-ejecutar: CREATE OR REPLACE FUNCTION es idempotente.
-- Envuelto en una transacción — si la sentencia falla, no se aplica nada.
-- ============================================================

begin;

-- Rollback: descomentar para restaurar la versión sin search_path.
-- CREATE OR REPLACE FUNCTION "public"."es_admin"() RETURNS boolean
--     LANGUAGE "sql" STABLE SECURITY DEFINER
--     AS $$
--   select exists (
--     select 1 from perfiles
--     where id = auth.uid() and rol = 'admin'
--   );
-- $$;

CREATE OR REPLACE FUNCTION "public"."es_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from perfiles
    where id = auth.uid() and rol = 'admin'
  );
$$;

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
