-- Up Migration

-- Feature #764: fecha de fin (sin sincronizar desde el día siguiente),
-- modalidad pista/playa y sets por partido (5, 3 o nulo = sin número fijo,
-- amistosos). Las competiciones existentes quedan como hoy: pista, a 5 sets.
ALTER TABLE "public"."competiciones"
    ADD COLUMN "fecha_fin" "date",
    ADD COLUMN "modalidad" "text" DEFAULT 'pista'::"text" NOT NULL,
    ADD COLUMN "sets_por_partido" smallint DEFAULT 5,
    ADD CONSTRAINT "competiciones_modalidad_check" CHECK (("modalidad" = ANY (ARRAY['pista'::"text", 'playa'::"text"]))),
    ADD CONSTRAINT "competiciones_sets_por_partido_check" CHECK ((("sets_por_partido" IS NULL) OR ("sets_por_partido" = ANY (ARRAY[3, 5])))),
    ADD CONSTRAINT "competiciones_sets_playa_check" CHECK ((("modalidad" <> 'playa'::"text") OR ("sets_por_partido" IS DISTINCT FROM 5)));

-- Down Migration

ALTER TABLE "public"."competiciones"
    DROP CONSTRAINT "competiciones_sets_playa_check",
    DROP CONSTRAINT "competiciones_sets_por_partido_check",
    DROP CONSTRAINT "competiciones_modalidad_check",
    DROP COLUMN "sets_por_partido",
    DROP COLUMN "modalidad",
    DROP COLUMN "fecha_fin";
