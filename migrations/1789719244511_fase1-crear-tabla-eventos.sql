-- Up Migration

-- Fase 3 del análisis #239 (issue #325, desglosada en el análisis #289):
-- introduce "eventos" como cabecera física común a cualquier tipo de
-- actividad del calendario (hoy solo "entrenamiento" tiene datos reales;
-- partido/torneo/reunion/otro quedan preparados para fases futuras — la
-- tabla "partidos" existente no se toca, issue #242).
--
-- Esta es solo la Fase 1 (expand) de la implementación de la #325, partida
-- en pasos para no dejar la app en un estado roto a medio migrar: crea la
-- tabla, añade sesiones.evento_id y hace el backfill histórico. Ninguna
-- función, trigger, política RLS ni código de app se toca todavía — todo
-- sigue leyendo/escribiendo sesiones exactamente igual que hoy. La Fase 2
-- (siguiente) migrará las funciones y el código a leer/escribir eventos, y
-- la Fase 3 (contract) eliminará de sesiones las columnas ya movidas aquí.
CREATE TABLE "public"."eventos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" DEFAULT 'entrenamiento'::"text" NOT NULL,
    "equipo_id" "uuid" NOT NULL,
    "pabellon_id" "uuid",
    "cancha_id" "uuid" NOT NULL,
    "horario_planificado_id" "uuid",
    "fecha_hora" timestamp with time zone NOT NULL,
    "duracion_minutos" integer,
    -- "Estado del calendario": si este hueco horario/cancha sigue en pie o
    -- se ha cancelado — distinto del estado de ejecución de la sesión de
    -- entrenamiento (sesiones.estado: pendiente/en_curso/finalizada/
    -- cancelada), que no se toca en esta fase.
    "estado" "text" DEFAULT 'pendiente'::"text" NOT NULL,
    "motivo_cancelacion" "text",
    "conflicto_aviso" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "eventos_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "eventos_tipo_check" CHECK (("tipo" = ANY (ARRAY['entrenamiento'::"text", 'partido'::"text", 'torneo'::"text", 'reunion'::"text", 'otro'::"text"]))),
    CONSTRAINT "eventos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'cancelado'::"text"]))),
    CONSTRAINT "eventos_motivo_cancelacion_check" CHECK (("motivo_cancelacion" IS NULL OR "motivo_cancelacion" = ANY (ARRAY['ausencia_entrenador'::"text", 'faltan_jugadores'::"text", 'problema_pabellon'::"text", 'climatologia_adversa'::"text", 'material_insuficiente'::"text", 'otros'::"text"]))),
    CONSTRAINT "eventos_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE RESTRICT,
    CONSTRAINT "eventos_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE RESTRICT,
    CONSTRAINT "eventos_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE RESTRICT,
    CONSTRAINT "eventos_horario_planificado_id_fkey" FOREIGN KEY ("horario_planificado_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL,
    -- Mismo criterio que sesiones_horario_fecha_unica hoy: evita generar dos
    -- veces la ocurrencia de un mismo horario planificado para el mismo
    -- instante (ON CONFLICT DO NOTHING de lib/generarSesiones.ts pasará a
    -- apuntar aquí en la Fase 2).
    CONSTRAINT "eventos_horario_fecha_unica" UNIQUE ("horario_planificado_id", "fecha_hora")
);

ALTER TABLE "public"."eventos" OWNER TO "postgres";

-- RLS decorativa, mismo criterio que el resto de tablas (lib/db/, el driver
-- Postgres directo, es quien manda de verdad hoy — docs/DATABASE.md). Se
-- declara "cero acceso vía PostgREST" desde el primer momento, igual que
-- historial_cierres_automaticos/tokens_credencial (migración
-- 1789582083495): la Fase 2 no cambiará esto, porque el acceso real sigue
-- siendo exclusivamente vía lib/db/, nunca PostgREST.
ALTER TABLE "public"."eventos" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."eventos" FOR ALL TO "anon", "authenticated" USING (false);

-- sesiones.evento_id: nullable de momento para poder rellenarlo por debajo
-- antes de exigir NOT NULL.
ALTER TABLE "public"."sesiones" ADD COLUMN "evento_id" "uuid";

-- Backfill: una fila de eventos por cada sesión histórica ya existente,
-- reutilizando el mismo id (sesiones.id = eventos.id) para no necesitar
-- ningún mapeo aparte — un truco válido solo para este backfill puntual; en
-- adelante (Fase 2) cada eventos.id nuevo se genera independiente y
-- sesiones.evento_id lo referencia normalmente.
INSERT INTO "public"."eventos" (
    "id", "tipo", "equipo_id", "pabellon_id", "cancha_id", "horario_planificado_id",
    "fecha_hora", "duracion_minutos", "estado", "motivo_cancelacion", "conflicto_aviso",
    "created_at", "updated_at"
)
SELECT
    s."id", 'entrenamiento', s."equipo_id", c."pabellon_id", s."cancha_id", s."horario_planificado_id",
    s."fecha_hora", s."duracion_minutos",
    CASE WHEN s."estado" = 'cancelada' THEN 'cancelado' ELSE 'pendiente' END,
    s."motivo_cancelacion", s."conflicto_aviso",
    s."created_at", s."updated_at"
FROM "public"."sesiones" s
JOIN "public"."canchas" c ON c."id" = s."cancha_id";

UPDATE "public"."sesiones" SET "evento_id" = "id";

ALTER TABLE "public"."sesiones" ALTER COLUMN "evento_id" SET NOT NULL;

ALTER TABLE "public"."sesiones"
    ADD CONSTRAINT "sesiones_evento_id_fkey" FOREIGN KEY ("evento_id") REFERENCES "public"."eventos"("id") ON DELETE CASCADE;

-- Down Migration

ALTER TABLE "public"."sesiones" DROP CONSTRAINT "sesiones_evento_id_fkey";
ALTER TABLE "public"."sesiones" DROP COLUMN "evento_id";

DROP POLICY "Sin acceso vía PostgREST" ON "public"."eventos";

DROP TABLE "public"."eventos";
