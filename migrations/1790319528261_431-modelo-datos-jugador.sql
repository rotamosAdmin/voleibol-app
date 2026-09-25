-- Up Migration

-- Feature #431 (modelo de datos para la experiencia del Jugador): solo el
-- esquema, sin interfaz ni Server Actions todavía. Las 2 tablas nuevas nacen
-- sin ningún consumidor por PostgREST, así que se declaran con RLS activo y
-- deny-all explícito, mismo patrón que proveedores_competicion/competiciones
-- (issue #357) — las policies reales llegan con la feature que las consuma.
--
-- asistencias_evento.evento_id referencia "eventos" directamente, sin un
-- "tipo_evento" propio: desde la Fase 3/5 del análisis #239, eventos.tipo ya
-- distingue entrenamiento/partido/... y es la única fuente de verdad de esa
-- cabecera — duplicarlo aquí solo abriría la puerta a que se desincronizara.

CREATE TABLE "public"."asistencias_evento" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "evento_id" "uuid" NOT NULL,
    "jugador_id" "uuid" NOT NULL,
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "motivo" "text",
    "respondido_en" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "asistencias_evento_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "asistencias_evento_evento_jugador_unico" UNIQUE ("evento_id", "jugador_id"),
    CONSTRAINT "asistencias_evento_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'confirmado'::"text", 'rechazado'::"text"])))
);

ALTER TABLE "public"."asistencias_evento" OWNER TO "postgres";

ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."asistencias_evento"
    ADD CONSTRAINT "asistencias_evento_jugador_id_fkey" FOREIGN KEY ("jugador_id") REFERENCES "public"."usuarios"("id") ON DELETE CASCADE;

CREATE INDEX "idx_asistencias_evento_evento_id" ON "public"."asistencias_evento" USING "btree" ("evento_id");
CREATE INDEX "idx_asistencias_evento_jugador_id" ON "public"."asistencias_evento" USING "btree" ("jugador_id");


CREATE TABLE "public"."mensajes_equipo" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "entrenador_id" "uuid",
    "titulo" "text" NOT NULL,
    "contenido" "text" NOT NULL,
    "publicado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expira_en" timestamp with time zone,
    "activo" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "mensajes_equipo_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "mensajes_equipo_vigencia_check" CHECK ((("expira_en" IS NULL) OR ("expira_en" > "publicado_en")))
);

ALTER TABLE "public"."mensajes_equipo" OWNER TO "postgres";

ALTER TABLE ONLY "public"."mensajes_equipo"
    ADD CONSTRAINT "mensajes_equipo_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mensajes_equipo"
    ADD CONSTRAINT "mensajes_equipo_entrenador_id_fkey" FOREIGN KEY ("entrenador_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

CREATE INDEX "idx_mensajes_equipo_equipo_id" ON "public"."mensajes_equipo" USING "btree" ("equipo_id");
CREATE INDEX "idx_mensajes_equipo_equipo_id_publicado_en" ON "public"."mensajes_equipo" USING "btree" ("equipo_id", "publicado_en");


-- RLS: activo sin ningún consumidor todavía por PostgREST (deny-all
-- explícito, issue #309 — ver docs/DATABASE.md).
ALTER TABLE "public"."asistencias_evento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."mensajes_equipo" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."asistencias_evento"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Down Migration

DROP POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."asistencias_evento";

DROP TABLE "public"."mensajes_equipo";
DROP TABLE "public"."asistencias_evento";
