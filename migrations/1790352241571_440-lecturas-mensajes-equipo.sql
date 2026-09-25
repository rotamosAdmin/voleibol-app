-- Up Migration

-- Feature #440 (Mensaje del Entrenador, épica #430): tabla de lecturas por
-- deportista del mensaje vigente del equipo. `mensajes_equipo` (issue #431)
-- no tenía ningún dato de "quién ya lo ha visto" — el criterio de
-- aceptación "Estado leído/no leído" de la #440 lo exige. Mismo patrón que
-- `asistencias_evento`/`mensajes_equipo`: RLS activo con deny-all explícito
-- para PostgREST, la barrera real de permisos vive en código (ver
-- `lib/deportista/marcarMensajeEntrenadorLeido.ts`).
--
-- Único (mensaje_id, usuario_id): una sola marca de lectura por deportista
-- y mensaje, para poder hacer upsert al marcar como leído.

CREATE TABLE "public"."mensajes_equipo_lecturas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "mensaje_id" "uuid" NOT NULL,
    "usuario_id" "uuid" NOT NULL,
    "leido_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "mensajes_equipo_lecturas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mensajes_equipo_lecturas_mensaje_usuario_unico" UNIQUE ("mensaje_id", "usuario_id")
);

ALTER TABLE "public"."mensajes_equipo_lecturas" OWNER TO "postgres";

ALTER TABLE ONLY "public"."mensajes_equipo_lecturas"
    ADD CONSTRAINT "mensajes_equipo_lecturas_mensaje_id_fkey" FOREIGN KEY ("mensaje_id") REFERENCES "public"."mensajes_equipo"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mensajes_equipo_lecturas"
    ADD CONSTRAINT "mensajes_equipo_lecturas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;

CREATE INDEX "idx_mensajes_equipo_lecturas_usuario_id" ON "public"."mensajes_equipo_lecturas" USING "btree" ("usuario_id");

ALTER TABLE "public"."mensajes_equipo_lecturas" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo_lecturas"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Down Migration

DROP POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo_lecturas";

DROP TABLE "public"."mensajes_equipo_lecturas";
