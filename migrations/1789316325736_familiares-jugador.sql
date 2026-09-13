-- Up Migration

-- Feature #251 (Fase 1 del análisis funcional #239): vínculo entre una
-- cuenta familiar (persona con rol `familia`, ya catalogado en
-- persona_roles.rol desde #247) y sus hijos jugadores (persona con rol
-- `jugador`, #250). Una familia puede tener varios hijos vinculados; un
-- jugador podría en teoría tener más de un familiar vinculado (p. ej. dos
-- tutores con cuenta propia cada uno), así que no hay unicidad sobre
-- persona_jugador_id sola.
--
-- Se indexan ambos sentidos: persona_familia_id es el camino caliente de
-- esta feature (listar los hijos de una familia al iniciar sesión);
-- persona_jugador_id lo pide la nota de diseño de la issue — dado un
-- jugador, poder resolver directamente qué familiares notificar (fase
-- posterior, no implementada aquí) sin tener que rediseñar el modelo.
CREATE TABLE "public"."familiares_jugador" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "persona_familia_id" "uuid" NOT NULL,
    "persona_jugador_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "familiares_jugador_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "familiares_jugador_persona_familia_id_fkey" FOREIGN KEY ("persona_familia_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE,
    CONSTRAINT "familiares_jugador_persona_jugador_id_fkey" FOREIGN KEY ("persona_jugador_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."familiares_jugador" OWNER TO "postgres";

CREATE INDEX "idx_familiares_jugador_persona_familia_id" ON "public"."familiares_jugador" ("persona_familia_id");
CREATE INDEX "idx_familiares_jugador_persona_jugador_id" ON "public"."familiares_jugador" ("persona_jugador_id");

-- No tiene sentido vincular dos veces a la misma familia con el mismo hijo.
CREATE UNIQUE INDEX "familiares_jugador_una_vez" ON "public"."familiares_jugador" ("persona_familia_id", "persona_jugador_id");

-- RLS decorativa (igual que equipo_jugadores, ver docs/DATABASE.md — la
-- conexión de lib/db/ corre como dueño de las tablas y no está sujeta a
-- policies): lectura para cualquier autenticado, gestión solo para admin.
-- La protección real de "una familia no ve un jugador no vinculado" es el
-- JOIN explícito de lib/familia/obtenerHijosFamilia.ts, no esta policy.
CREATE POLICY "Lectura para autenticados" ON "public"."familiares_jugador" FOR SELECT USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona familiares_jugador" ON "public"."familiares_jugador" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

ALTER TABLE "public"."familiares_jugador" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."familiares_jugador" TO "anon";
GRANT ALL ON TABLE "public"."familiares_jugador" TO "authenticated";
GRANT ALL ON TABLE "public"."familiares_jugador" TO "service_role";

-- Down Migration

DROP POLICY "Lectura para autenticados" ON "public"."familiares_jugador";
DROP POLICY "Solo admin gestiona familiares_jugador" ON "public"."familiares_jugador";

DROP TABLE "public"."familiares_jugador";
