-- Up Migration

-- Feature #1110: el resultado y la cronología de un partido anotado en el
-- marcador en directo, que los borra a los 30 días. Sin datos de personas: ni
-- quién anotó ni dorsales.
--
-- - `partido_derbi_id`: la otra fila de `partidos` si es un derbi.
-- - `sets_local`/`sets_visitante`: sets ganados, solo con el partido terminado.
-- - `puntos_sets`: por cada set terminado, `{"local", "visitante"}`, o `null` si
--   se jugó antes de empezar a anotar y no se saben sus puntos.
-- - `inicio`: `{"set", "local", "visitante"}` si se anotó con el partido ya comenzado.
-- - `cronologia`: lista de eventos (`EventoCronologia`, lib/marcador/cronologia.ts).
-- - `recogido_en`: a las 24 horas del partido se cierra la recogida y se borra
--   la clave de edición.
ALTER TABLE "public"."marcadores_partido"
    ALTER COLUMN "clave_edicion" DROP NOT NULL,
    ADD COLUMN "partido_derbi_id" "uuid",
    ADD COLUMN "sets_local" smallint,
    ADD COLUMN "sets_visitante" smallint,
    ADD COLUMN "puntos_sets" "jsonb",
    ADD COLUMN "inicio" "jsonb",
    ADD COLUMN "cronologia" "jsonb",
    ADD COLUMN "recogido_en" timestamp with time zone,
    ADD CONSTRAINT "marcadores_partido_clave_check" CHECK ((("recogido_en" IS NULL) = ("clave_edicion" IS NOT NULL))),
    ADD CONSTRAINT "marcadores_partido_derbi_check" CHECK (("partido_derbi_id" <> "partido_id")),
    ADD CONSTRAINT "marcadores_partido_sets_local_check" CHECK ((("sets_local" >= 0) AND ("sets_local" <= 20))),
    ADD CONSTRAINT "marcadores_partido_sets_visitante_check" CHECK ((("sets_visitante" >= 0) AND ("sets_visitante" <= 20))),
    ADD CONSTRAINT "marcadores_partido_resultado_check" CHECK (((("sets_local" IS NULL) = ("sets_visitante" IS NULL)) AND (("sets_local" IS NULL) OR ("estado" = 'terminado'::"text")))),
    ADD CONSTRAINT "marcadores_partido_partido_derbi_id_fkey" FOREIGN KEY ("partido_derbi_id") REFERENCES "public"."partidos"("id") ON DELETE SET NULL;

CREATE INDEX "idx_marcadores_partido_partido_derbi_id" ON "public"."marcadores_partido" USING "btree" ("partido_derbi_id") WHERE ("partido_derbi_id" IS NOT NULL);

-- Quién ve la cronología: Administración, y quien puede anotar o seguir el
-- partido (cualquiera de los dos, si es un derbi).
CREATE FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select puede_gestionar_deportivo()
      or puede_gestionar_personas()
      or relacion_marcador_partido(p_partido_id) is not null
      or exists (
        select 1 from marcadores_partido m
         where p_partido_id in (m.partido_id, m.partido_derbi_id)
           and (relacion_marcador_partido(m.partido_id) is not null or relacion_marcador_partido(m.partido_derbi_id) is not null)
      );
$$;

ALTER FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid") TO "app_voleibol";

-- El resultado que dejó el marcador en cada partido, para las listas. Nunca
-- devuelve la clave de edición ni la cronología. `pendiente`: se está anotando
-- (o se acaba de terminar) y todavía no se ha recogido el final.
CREATE FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) RETURNS TABLE("partido_id" "uuid", "sets_local" smallint, "sets_visitante" smallint, "puntos_sets" "jsonb", "pendiente" boolean, "con_cronologia" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select distinct on (p.id)
         p.id,
         m.sets_local,
         m.sets_visitante,
         case when m.estado = 'terminado' then m.puntos_sets end,
         m.codigo is not null and m.recogido_en is null and m.estado <> 'terminado'
           and ev.fecha_hora <= now() + interval '1 hour' and ev.fecha_hora > now() - interval '24 hours',
         case
           when m.cronologia is null then false
           when m.estado <> 'terminado' and ev.fecha_hora > now() - interval '24 hours' then false
           else ve_cronologia_marcador(p.id)
         end
    from marcadores_partido m
    join partidos p on p.id in (m.partido_id, m.partido_derbi_id)
    join eventos ev on ev.id = p.evento_id
   where p.id = any(p_partido_ids)
     and ((select app_es_sistema()) or (select app_club_id()) is not null)
   order by p.id, (m.partido_id = p.id) desc;
$$;

ALTER FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]) TO "app_voleibol";

-- La cronología de un partido, o ninguna fila si no la hay o quien pregunta no puede verla.
CREATE FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") RETURNS TABLE("terminado" boolean, "sets_local" smallint, "sets_visitante" smallint, "puntos_sets" "jsonb", "inicio" "jsonb", "cronologia" "jsonb")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select m.estado = 'terminado', m.sets_local, m.sets_visitante, m.puntos_sets, m.inicio, m.cronologia
    from resultados_marcador(array[p_partido_id]) r
    join marcadores_partido m on p_partido_id in (m.partido_id, m.partido_derbi_id)
   where r.con_cronologia
   order by (m.partido_id = p_partido_id) desc
   limit 1;
$$;

ALTER FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid") TO "app_voleibol";

-- Down Migration

DROP FUNCTION "public"."cronologia_marcador"("p_partido_id" "uuid");
DROP FUNCTION "public"."resultados_marcador"("p_partido_ids" "uuid"[]);
DROP FUNCTION "public"."ve_cronologia_marcador"("p_partido_id" "uuid");

-- Sin clave no hay forma de volver al marcador: esas filas ya no sirven sin su cronología.
DELETE FROM "public"."marcadores_partido" WHERE "clave_edicion" IS NULL;

ALTER TABLE "public"."marcadores_partido"
    DROP CONSTRAINT "marcadores_partido_clave_check",
    DROP COLUMN "partido_derbi_id",
    DROP COLUMN "sets_local",
    DROP COLUMN "sets_visitante",
    DROP COLUMN "puntos_sets",
    DROP COLUMN "inicio",
    DROP COLUMN "cronologia",
    DROP COLUMN "recogido_en",
    ALTER COLUMN "clave_edicion" SET NOT NULL;
