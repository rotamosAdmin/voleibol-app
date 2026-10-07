-- Up Migration

-- Feature #630: categorías que faltaban para soportar cualquier club (la app
-- es multiclub) y completar la jerarquía de convocatorias puntuales entre
-- equipos (lib/entrenador/convocablesOtrosEquipos.ts): Benjamín por debajo
-- de Alevín, y Primera Nacional y Superliga 1 en la vía nacional.

ALTER TABLE "public"."equipos" DROP CONSTRAINT "equipos_categoria_check";

ALTER TABLE "public"."equipos"
    ADD CONSTRAINT "equipos_categoria_check" CHECK (("categoria" = ANY (ARRAY['benjamin'::"text", 'alevin'::"text", 'infantil'::"text", 'cadete'::"text", 'juvenil'::"text", 'junior'::"text", 'senior'::"text", 'primera_nacional'::"text", 'superliga2'::"text", 'superliga1'::"text"])));

-- Down Migration

-- Falla si algún equipo ya usa una de las categorías nuevas: hay que
-- reasignarlo antes de revertir.
ALTER TABLE "public"."equipos" DROP CONSTRAINT "equipos_categoria_check";

ALTER TABLE "public"."equipos"
    ADD CONSTRAINT "equipos_categoria_check" CHECK (("categoria" = ANY (ARRAY['alevin'::"text", 'infantil'::"text", 'cadete'::"text", 'juvenil'::"text", 'junior'::"text", 'senior'::"text", 'superliga2'::"text"])));
