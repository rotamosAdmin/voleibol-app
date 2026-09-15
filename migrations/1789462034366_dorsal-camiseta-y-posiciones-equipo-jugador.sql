-- Up Migration

-- Issue #281 (épica #24, F-005.5 · Dorsal y posiciones múltiples por
-- asignación a equipo): prerrequisito de datos para PersonHeader (#282) y
-- DataCard (#283).
--
-- "dorsal_camiseta" (y no "dorsal" a secas, como decía la issue original):
-- el club distingue el dorsal de la camiseta (fijo por asignación a equipo,
-- es el que se muestra en la ficha) del dorsal de juego (el que figura en
-- el acta de un partido concreto, que puede variar con una cinta adhesiva
-- sobre la camiseta). El de juego es un dato por partido, no por asignación
-- a equipo, y "partidos" hoy es un modelo preparado sin interfaz ni acta
-- propia (docs/DATABASE.md) — queda fuera de esta issue, ver docs/TODO.md.
ALTER TABLE "public"."equipo_jugadores"
  ADD COLUMN "dorsal_camiseta" integer;

-- Una jugadora o jugador puede ser polivalente y jugar en varias posiciones
-- dentro de la misma asignación a equipo, así que no puede ser un único
-- CHECK en equipo_jugadores — mismo patrón que persona_roles (varias filas
-- por persona). La base guarda un código neutro en minúscula; el texto
-- inclusivo que ve la persona usuaria es cosa de la UI.
CREATE TABLE "public"."equipo_jugador_posiciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "equipo_jugador_id" "uuid" NOT NULL,
    "posicion" "text" NOT NULL,
    "es_principal" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "equipo_jugador_posiciones_posicion_check" CHECK (("posicion" = ANY (ARRAY['colocador'::"text", 'central'::"text", 'receptor_atacante'::"text", 'opuesto'::"text", 'libero'::"text"])))
);

ALTER TABLE "public"."equipo_jugador_posiciones" OWNER TO "postgres";

ALTER TABLE ONLY "public"."equipo_jugador_posiciones"
    ADD CONSTRAINT "equipo_jugador_posiciones_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."equipo_jugador_posiciones"
    ADD CONSTRAINT "equipo_jugador_posiciones_equipo_jugador_id_fkey" FOREIGN KEY ("equipo_jugador_id") REFERENCES "public"."equipo_jugadores"("id") ON DELETE CASCADE;

CREATE INDEX "idx_equipo_jugador_posiciones_equipo_jugador_id" ON "public"."equipo_jugador_posiciones" USING "btree" ("equipo_jugador_id");

-- No repetir la misma posición dos veces en la misma asignación a equipo.
CREATE UNIQUE INDEX "equipo_jugador_posiciones_sin_repetir" ON "public"."equipo_jugador_posiciones" USING "btree" ("equipo_jugador_id", "posicion");

-- Como máximo una posición principal por asignación a equipo.
CREATE UNIQUE INDEX "equipo_jugador_posiciones_una_principal" ON "public"."equipo_jugador_posiciones" USING "btree" ("equipo_jugador_id") WHERE ("es_principal" = true);

ALTER TABLE "public"."equipo_jugador_posiciones" ENABLE ROW LEVEL SECURITY;

-- Mismo patrón decorativo que el resto de tablas gestionadas desde lib/db/
-- (épica #120): la protección real es el es_admin() explícito en la server
-- action, porque esa conexión corre como "postgres" y Postgres exime al
-- dueño de la tabla de RLS.
CREATE POLICY "Lectura para autenticados" ON "public"."equipo_jugador_posiciones" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona equipo_jugador_posiciones" ON "public"."equipo_jugador_posiciones" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

GRANT ALL ON TABLE "public"."equipo_jugador_posiciones" TO "anon";
GRANT ALL ON TABLE "public"."equipo_jugador_posiciones" TO "authenticated";
GRANT ALL ON TABLE "public"."equipo_jugador_posiciones" TO "service_role";

-- Down Migration

DROP TABLE "public"."equipo_jugador_posiciones";

ALTER TABLE "public"."equipo_jugadores"
  DROP COLUMN "dorsal_camiseta";
