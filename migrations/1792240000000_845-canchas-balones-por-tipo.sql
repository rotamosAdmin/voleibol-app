-- Up Migration

-- Feature #845: la cantidad esperada de balones de cada cancha pasa de dos
-- columnas fijas (`balones_v4000`, `balones_v5000`, NOT NULL DEFAULT 0) a una
-- fila por cancha y tipo. Así se pueden añadir tipos sin otra migración y una
-- cantidad sin configurar (sin fila) se distingue de una configurada a cero.
-- Es la cantidad esperada, no inventario: lo perdido sigue en sesiones y
-- partidos, y `balones_disponibles_cancha` lo resta de aquí.
CREATE TABLE "public"."canchas_balones" (
    "cancha_id" "uuid" NOT NULL REFERENCES "public"."canchas"("id") ON DELETE CASCADE,
    "tipo_balon" "text" NOT NULL,
    "cantidad" integer NOT NULL,
    PRIMARY KEY ("cancha_id", "tipo_balon"),
    CONSTRAINT "canchas_balones_tipo_valido" CHECK (("tipo_balon" ~ '^[a-z0-9_]{1,30}$')),
    CONSTRAINT "canchas_balones_cantidad_no_negativa" CHECK (("cantidad" >= 0))
);

ALTER TABLE "public"."canchas_balones" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."canchas_balones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."canchas_balones" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."canchas_balones" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."canchas_balones" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."canchas_balones" TO "app_voleibol";

-- Las columnas antiguas no distinguían «sin configurar» de 0: un 0 pasa a
-- «sin configurar» y solo se copian las cantidades positivas.
INSERT INTO "public"."canchas_balones" ("cancha_id", "tipo_balon", "cantidad")
SELECT "id", 'v4000', "balones_v4000" FROM "public"."canchas" WHERE "balones_v4000" > 0;
INSERT INTO "public"."canchas_balones" ("cancha_id", "tipo_balon", "cantidad")
SELECT "id", 'v5000', "balones_v5000" FROM "public"."canchas" WHERE "balones_v5000" > 0;

CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    coalesce((
        select b.cantidad
        from canchas_balones b
        where b.cancha_id = c.id and b.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(s.balones_perdidos)
        from sesiones s
        join eventos e on e.id = s.evento_id
        where e.cancha_id = p_cancha_id and s.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(p.balones_no_devueltos)
        from partidos p
        join eventos e on e.id = p.evento_id
        where e.cancha_id = p_cancha_id and p.tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;

ALTER TABLE "public"."canchas"
    DROP COLUMN "balones_v4000",
    DROP COLUMN "balones_v5000";

-- Down Migration

ALTER TABLE "public"."canchas"
    ADD COLUMN "balones_v4000" integer DEFAULT 0 NOT NULL,
    ADD COLUMN "balones_v5000" integer DEFAULT 0 NOT NULL;

UPDATE "public"."canchas" c
   SET "balones_v4000" = b."cantidad"
  FROM "public"."canchas_balones" b
 WHERE b."cancha_id" = c."id" AND b."tipo_balon" = 'v4000';
UPDATE "public"."canchas" c
   SET "balones_v5000" = b."cantidad"
  FROM "public"."canchas_balones" b
 WHERE b."cancha_id" = c."id" AND b."tipo_balon" = 'v5000';

CREATE OR REPLACE FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS integer
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select
    case when p_tipo_balon = 'v5000' then c.balones_v5000 else c.balones_v4000 end
    - coalesce((
        select sum(s.balones_perdidos)
        from sesiones s
        join eventos e on e.id = s.evento_id
        where e.cancha_id = p_cancha_id and s.tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(p.balones_no_devueltos)
        from partidos p
        join eventos e on e.id = p.evento_id
        where e.cancha_id = p_cancha_id and p.tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$$;

DROP TABLE "public"."canchas_balones";
