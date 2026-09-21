-- Up Migration

-- Feature #357 (Fase A del análisis #356: capa genérica de integración con
-- proveedores de competición externos). Solo el modelo de datos: sin
-- interfaz ni lógica de sincronización todavía (eso llega en #358/#359/#360).
-- Las 5 tablas nuevas nacen sin ningún consumidor por PostgREST (ni admin ni
-- Entrenador/Jugador/Familia leen esto aún), así que se declaran con RLS
-- activo y deny-all explícito, mismo patrón que sesiones_autenticacion/
-- tokens_credencial/historial_cierres_automaticos (issue #309) — las
-- policies reales llegan con #359 (admin) y #363 (Entrenador/Jugador/
-- Familia) cuando exista quien las use.

CREATE TABLE "public"."proveedores_competicion" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "code" "text" NOT NULL,
    "nombre" "text" NOT NULL,
    "tipo" "text" NOT NULL,
    "adaptador" "text" NOT NULL,
    "activo" boolean DEFAULT true NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "proveedores_competicion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "proveedores_competicion_code_key" UNIQUE ("code"),
    CONSTRAINT "proveedores_competicion_tipo_check" CHECK (("tipo" = ANY (ARRAY['federacion'::"text", 'manual'::"text", 'csv'::"text"]))),
    CONSTRAINT "proveedores_competicion_adaptador_check" CHECK (("adaptador" = ANY (ARRAY['manual'::"text", 'csv'::"text", 'fmvb'::"text", 'rfevb'::"text"])))
);

ALTER TABLE "public"."proveedores_competicion" OWNER TO "postgres";

ALTER TABLE ONLY "public"."proveedores_competicion"
    ADD CONSTRAINT "proveedores_competicion_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;

CREATE INDEX "idx_proveedores_competicion_club_id" ON "public"."proveedores_competicion" USING "btree" ("club_id");

INSERT INTO "public"."proveedores_competicion" ("code", "nombre", "tipo", "adaptador", "activo")
VALUES ('manual', 'Manual', 'manual', 'manual', true);


CREATE TABLE "public"."competiciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "external_id" "text" NOT NULL,
    "temporada_externa" "text",
    "categoria" "text",
    "genero" "text",
    "division" "text",
    "grupo" "text",
    "nombre" "text",
    "estado_sync" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "ultima_sincronizacion_en" timestamp with time zone,
    "ultimo_error" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "competiciones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "competiciones_equipo_proveedor_external_key" UNIQUE ("equipo_id", "proveedor_id", "external_id"),
    CONSTRAINT "competiciones_estado_sync_check" CHECK (("estado_sync" = ANY (ARRAY['pendiente'::"text", 'sincronizado'::"text", 'error'::"text"])))
);

ALTER TABLE "public"."competiciones" OWNER TO "postgres";

ALTER TABLE ONLY "public"."competiciones"
    ADD CONSTRAINT "competiciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."competiciones"
    ADD CONSTRAINT "competiciones_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE RESTRICT;

CREATE INDEX "idx_competiciones_equipo_id" ON "public"."competiciones" USING "btree" ("equipo_id");
CREATE INDEX "idx_competiciones_proveedor_id" ON "public"."competiciones" USING "btree" ("proveedor_id");


CREATE TABLE "public"."catalogo_competiciones_proveedor" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "external_id" "text" NOT NULL,
    "temporada_externa" "text" NOT NULL,
    "categoria" "text",
    "genero" "text",
    "division" "text",
    "grupo" "text",
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "catalogo_competiciones_proveedor_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "catalogo_competiciones_proveedor_unico" UNIQUE ("proveedor_id", "temporada_externa", "external_id")
);

ALTER TABLE "public"."catalogo_competiciones_proveedor" OWNER TO "postgres";

ALTER TABLE ONLY "public"."catalogo_competiciones_proveedor"
    ADD CONSTRAINT "catalogo_competiciones_proveedor_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE CASCADE;

CREATE INDEX "idx_catalogo_competiciones_proveedor_proveedor_id" ON "public"."catalogo_competiciones_proveedor" USING "btree" ("proveedor_id");


CREATE TABLE "public"."clasificaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "competicion_id" "uuid" NOT NULL,
    "equipo_nombre" "text" NOT NULL,
    "equipo_id" "uuid",
    "posicion" integer,
    "puntos" integer,
    "partidos_jugados" integer,
    "partidos_ganados" integer,
    "partidos_perdidos" integer,
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "clasificaciones_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "public"."clasificaciones" OWNER TO "postgres";

ALTER TABLE ONLY "public"."clasificaciones"
    ADD CONSTRAINT "clasificaciones_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."clasificaciones"
    ADD CONSTRAINT "clasificaciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE SET NULL;

CREATE INDEX "idx_clasificaciones_competicion_id" ON "public"."clasificaciones" USING "btree" ("competicion_id");
CREATE INDEX "idx_clasificaciones_equipo_id" ON "public"."clasificaciones" USING "btree" ("equipo_id");


CREATE TABLE "public"."historial_sincronizaciones_competicion" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "competicion_id" "uuid" NOT NULL,
    "proveedor_id" "uuid" NOT NULL,
    "resultado" "text" NOT NULL,
    "detalle" "text",
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "historial_sincronizaciones_competicion_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "historial_sincronizaciones_competicion_resultado_check" CHECK (("resultado" = ANY (ARRAY['exito'::"text", 'error'::"text"])))
);

ALTER TABLE "public"."historial_sincronizaciones_competicion" OWNER TO "postgres";

ALTER TABLE ONLY "public"."historial_sincronizaciones_competicion"
    ADD CONSTRAINT "historial_sincronizaciones_competicion_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."historial_sincronizaciones_competicion"
    ADD CONSTRAINT "historial_sincronizaciones_competicion_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores_competicion"("id") ON DELETE RESTRICT;

CREATE INDEX "idx_historial_sincronizaciones_competicion_competicion_id" ON "public"."historial_sincronizaciones_competicion" USING "btree" ("competicion_id");
CREATE INDEX "idx_historial_sincronizaciones_competicion_proveedor_id" ON "public"."historial_sincronizaciones_competicion" USING "btree" ("proveedor_id");


-- partidos: enlace opcional a una competición sincronizada (#345/#291 dejó
-- jornada/competicion como texto libre sin integración externa — sigue
-- existiendo tal cual, esto añade el enlace real en paralelo, sin tocarlas).
ALTER TABLE "public"."partidos" ADD COLUMN "competicion_id" "uuid";
ALTER TABLE "public"."partidos" ADD COLUMN "external_id" "text";
ALTER TABLE "public"."partidos" ADD COLUMN "origen" "text" DEFAULT 'manual'::"text" NOT NULL;

ALTER TABLE "public"."partidos"
    ADD CONSTRAINT "partidos_origen_check" CHECK (("origen" = ANY (ARRAY['manual'::"text", 'sincronizado'::"text"])));

ALTER TABLE ONLY "public"."partidos"
    ADD CONSTRAINT "partidos_competicion_id_fkey" FOREIGN KEY ("competicion_id") REFERENCES "public"."competiciones"("id") ON DELETE SET NULL;

CREATE INDEX "idx_partidos_competicion_id" ON "public"."partidos" USING "btree" ("competicion_id");

-- Deduplicación por sincronización: un external_id no puede repetirse dos
-- veces bajo la misma competición (partido ya importado). Parcial porque
-- los partidos manuales (external_id NULL, la mayoría) no participan.
CREATE UNIQUE INDEX "partidos_competicion_external_id_unico" ON "public"."partidos" USING "btree" ("competicion_id", "external_id") WHERE ("external_id" IS NOT NULL);


-- RLS: activo sin ningún consumidor todavía por PostgREST (deny-all
-- explícito, issue #309 — ver docs/DATABASE.md).
ALTER TABLE "public"."proveedores_competicion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."competiciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."catalogo_competiciones_proveedor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."clasificaciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."historial_sincronizaciones_competicion" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."proveedores_competicion"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."competiciones"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."catalogo_competiciones_proveedor"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."clasificaciones"
  FOR ALL TO "anon", "authenticated" USING (false);

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."historial_sincronizaciones_competicion"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Down Migration

DROP POLICY "Sin acceso vía PostgREST" ON "public"."historial_sincronizaciones_competicion";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."clasificaciones";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."catalogo_competiciones_proveedor";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."competiciones";
DROP POLICY "Sin acceso vía PostgREST" ON "public"."proveedores_competicion";

DROP INDEX "public"."partidos_competicion_external_id_unico";
DROP INDEX "public"."idx_partidos_competicion_id";
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_competicion_id_fkey";
ALTER TABLE "public"."partidos" DROP CONSTRAINT "partidos_origen_check";
ALTER TABLE "public"."partidos"
    DROP COLUMN "origen",
    DROP COLUMN "external_id",
    DROP COLUMN "competicion_id";

DROP TABLE "public"."historial_sincronizaciones_competicion";
DROP TABLE "public"."clasificaciones";
DROP TABLE "public"."catalogo_competiciones_proveedor";
DROP TABLE "public"."competiciones";
DROP TABLE "public"."proveedores_competicion";
