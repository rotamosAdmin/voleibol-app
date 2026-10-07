-- Up Migration

-- Feature #640: capitanía de equipo. Es un dato del alta en el equipo, como
-- el dorsal: una sola columna (y no dos booleanos) para que un mismo
-- deportista no pueda ser capitán y subcapitán a la vez. Opcional (null =
-- sin capitanía).

ALTER TABLE "public"."equipo_deportistas"
    ADD COLUMN "capitania" "text",
    ADD CONSTRAINT "equipo_deportistas_capitania_check" CHECK (("capitania" = ANY (ARRAY['capitan'::"text", 'subcapitan'::"text"])));

-- Como mucho un capitán y un subcapitán activos por equipo. Las altas dadas
-- de baja conservan el dato (histórico) sin ocupar el cargo.
CREATE UNIQUE INDEX "equipo_deportistas_una_capitania_activa" ON "public"."equipo_deportistas" USING "btree" ("equipo_id", "capitania") WHERE (("fecha_baja" IS NULL) AND ("capitania" IS NOT NULL));

-- Down Migration

DROP INDEX "public"."equipo_deportistas_una_capitania_activa";

ALTER TABLE "public"."equipo_deportistas"
    DROP CONSTRAINT "equipo_deportistas_capitania_check",
    DROP COLUMN "capitania";
