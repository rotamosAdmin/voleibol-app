-- Up Migration

-- Feature #1109: el partido de `marcador.rotamos.es` con el que se anota en
-- directo un partido del club. La fila se guarda antes de llamar al marcador
-- (con `codigo` y `enlace_seguir` a NULL hasta que responde), para que dos
-- familias que pulsan «Anotar» a la vez acaben en el mismo.
--
-- - `marcador_id`: id del partido en el marcador; lo genera Rotamos.
-- - `clave_edicion`: 16 bytes aleatorios en base64url. Permite cambiar el
--   partido: solo la lee el camino de sistema (lib/marcador/).
-- - `ultimo_cambio_en`: último cambio según el marcador; `consultado_en`,
--   última vez que se le preguntó (como mucho cada 30 segundos).
--
-- Un partido entre dos equipos del club (derbi) son dos filas de `partidos` y
-- un solo marcador, en la de menor id.
CREATE TABLE "public"."marcadores_partido" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "partido_id" "uuid" NOT NULL,
    "marcador_id" "uuid" NOT NULL,
    "clave_edicion" "text" NOT NULL,
    "codigo" "text",
    "enlace_seguir" "text",
    "estado" "text" DEFAULT 'sin_empezar'::"text" NOT NULL,
    "ultimo_cambio_en" timestamp with time zone,
    "consultado_en" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "marcadores_partido_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "marcadores_partido_marcador_id_key" UNIQUE ("marcador_id"),
    CONSTRAINT "marcadores_partido_partido_id_key" UNIQUE ("partido_id"),
    CONSTRAINT "marcadores_partido_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE,
    CONSTRAINT "marcadores_partido_codigo_enlace_check" CHECK ((("codigo" IS NULL) = ("enlace_seguir" IS NULL))),
    CONSTRAINT "marcadores_partido_estado_check" CHECK (("estado" = ANY (ARRAY['sin_empezar'::"text", 'en_juego'::"text", 'terminado'::"text"])))
);

CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."marcadores_partido" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');

ALTER TABLE "public"."marcadores_partido" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Solo el camino de sistema" ON "public"."marcadores_partido" TO "app_voleibol" USING ((SELECT "public"."app_es_sistema"())) WITH CHECK ((SELECT "public"."app_es_sistema"()));
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."marcadores_partido" TO "authenticated", "anon" USING (false);

-- Qué puede hacer con el marcador de un partido quien tiene la sesión:
-- 'anotar' (y seguir), 'seguir' o NULL. Anotan el entrenador principal, el
-- segundo y quien lleva el partido, y la familia de un deportista del equipo o
-- convocado a ese partido; el propio deportista solo lo sigue.
CREATE FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with deportistas as (
    select ed.persona_id
      from partidos p
      join eventos ev on ev.id = p.evento_id
      join equipo_deportistas ed on ed.equipo_id = ev.equipo_id and ed.fecha_baja is null
     where p.id = p_partido_id
    union
    select cp.deportista_id from convocatorias_partido cp where cp.partido_id = p_partido_id
  )
  select case
    when exists (
      select 1 from partidos p
        join eventos ev on ev.id = p.evento_id
        join equipos e on e.id = ev.equipo_id
       where p.id = p_partido_id
         and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id, coalesce(p.entrenador_real_id, p.entrenador_id))
    ) then 'anotar'
    when exists (
      select 1 from familia_tutores ft
        join familiares_deportista fd on fd.familia_id = ft.familia_id
        join deportistas d on d.persona_id = fd.persona_deportista_id
       where ft.persona_id = app_persona_id() and fd.persona_deportista_id <> ft.persona_id
    ) then 'anotar'
    when exists (select 1 from deportistas d where d.persona_id = app_persona_id()) then 'seguir'
  end
$$;

ALTER FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid") TO "app_voleibol";

-- Down Migration

DROP FUNCTION "public"."relacion_marcador_partido"("p_partido_id" "uuid");

DROP TABLE "public"."marcadores_partido";
