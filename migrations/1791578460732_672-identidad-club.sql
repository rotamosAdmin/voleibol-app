-- Up Migration

-- Feature #672 (épica #669 · Ajustes › Identidad): los datos institucionales
-- del club, editables desde la app. Se amplía la fila única de `clubes`
-- (instalación monoclub, #671: sin tabla nueva ni club_id). Se reutilizan
-- `escudo_url` (ya era el respaldo del escudo de los equipos) y `cif` (el
-- mismo del responsable del tratamiento, #575).
ALTER TABLE "public"."clubes"
  ADD COLUMN "nombre_corto" "text",
  ADD COLUMN "subtitulo" "text",
  ADD COLUMN "ciudad" "text",
  ADD COLUMN "email_contacto" "text",
  ADD COLUMN "telefono" "text",
  ADD COLUMN "web" "text",
  ADD COLUMN "descripcion" "text",
  ADD COLUMN "numero_registro" "text",
  ADD COLUMN "fecha_constitucion" "date",
  ADD COLUMN "red_instagram" "text",
  ADD COLUMN "red_x" "text",
  ADD COLUMN "red_facebook" "text",
  ADD COLUMN "red_youtube" "text",
  ADD COLUMN "login_imagen_url" "text";

-- Valores iniciales sin pisar nada: el nombre corto sale de la misma regla
-- que aplicaba hasta ahora lib/partirNombreClub.ts (las 2 primeras palabras
-- son el genérico, el resto el nombre propio), y las imágenes apuntan a las
-- que ya sirve public/ — así la app se ve igual que antes de la migración.
UPDATE "public"."clubes" c
   SET "nombre_corto" = CASE
         WHEN array_length(p.palabras, 1) <= 2 THEN btrim(c."nombre")
         ELSE array_to_string(p.palabras[3:], ' ')
       END
  FROM (SELECT "id", regexp_split_to_array(btrim("nombre"), '\s+') AS palabras FROM "public"."clubes") p
 WHERE p."id" = c."id";

UPDATE "public"."clubes" SET "escudo_url" = '/escudo.png' WHERE "escudo_url" IS NULL;
UPDATE "public"."clubes" SET "login_imagen_url" = '/login-hero.png';

ALTER TABLE "public"."clubes" ALTER COLUMN "nombre_corto" SET NOT NULL;

-- Bucket público de las imágenes del club (escudo e imagen del login): las
-- pinta también la pantalla de login, sin sesión, así que no puede ser
-- privado como `incidencias` (#590). Sin policy de SELECT sobre
-- storage.objects (un bucket público sirve por URL sin ella, y la policy
-- solo añadiría listado, ver la migración de la issue #308). Solo sube y
-- borra la app con la service role. Idempotente, como la de #308.
INSERT INTO "storage"."buckets" ("id", "name", "public")
VALUES ('club', 'club', true)
ON CONFLICT ("id") DO NOTHING;

-- Fila "Base de datos" del bloque "Versión de la aplicación": la última
-- migración aplicada por node-pg-migrate. `app_voleibol` no tiene acceso a
-- `pgmigrations` (tabla de bookkeeping), de ahí SECURITY DEFINER; devuelve
-- solo el nombre, nada más de la tabla. NULL si la tabla no existe (una base
-- montada sin node-pg-migrate).
CREATE FUNCTION "public"."ultima_migracion_aplicada"() RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nombre text;
begin
  if to_regclass('public.pgmigrations') is null then
    return null;
  end if;
  execute 'select name from public.pgmigrations order by run_on desc, id desc limit 1' into v_nombre;
  return v_nombre;
end;
$$;

ALTER FUNCTION "public"."ultima_migracion_aplicada"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."ultima_migracion_aplicada"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."ultima_migracion_aplicada"() TO "app_voleibol", "service_role";

-- Down Migration

DROP FUNCTION IF EXISTS "public"."ultima_migracion_aplicada"();

-- El bucket no se borra: con objetos dentro Supabase no deja hacerlo por SQL
-- (ver la migración de la techdebt #574); se vacía y borra a mano si hace falta.

ALTER TABLE "public"."clubes"
  DROP COLUMN "nombre_corto",
  DROP COLUMN "subtitulo",
  DROP COLUMN "ciudad",
  DROP COLUMN "email_contacto",
  DROP COLUMN "telefono",
  DROP COLUMN "web",
  DROP COLUMN "descripcion",
  DROP COLUMN "numero_registro",
  DROP COLUMN "fecha_constitucion",
  DROP COLUMN "red_instagram",
  DROP COLUMN "red_x",
  DROP COLUMN "red_facebook",
  DROP COLUMN "red_youtube",
  DROP COLUMN "login_imagen_url";
