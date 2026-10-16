-- Up Migration

-- Feature #831 (analysis #826 · liga de adultos): rol `arbitro` y resultados
-- de los partidos de liga. El árbitro es una persona con cuenta que puede ser
-- de fuera del club; su área (/arbitro) solo lista jornadas y partidos de las
-- ligas y deja introducir resultados. Qué puede hacer cada rol se decide en
-- lib/auth/permisos.ts.
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";
ALTER TABLE "public"."persona_roles" ADD CONSTRAINT "persona_roles_rol_check"
    CHECK (("rol" = ANY (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'arbitro'::"text", 'entrenador'::"text", 'tutor'::"text", 'deportista'::"text"])));

-- Estados del partido de liga: pendiente → en curso → finalizado, y «no
-- jugado» (antes `cancelado`): anulado por un no presentado, no puntúa y su
-- cruce y su franja vuelven a quedar libres.
DROP INDEX "public"."liga_partidos_edicion_cruce_key";
DROP INDEX "public"."liga_partidos_jornada_franja_cancha_key";
ALTER TABLE "public"."liga_partidos" DROP CONSTRAINT "liga_partidos_estado_check";
UPDATE "public"."liga_partidos" SET "estado" = 'no_jugado' WHERE "estado" = 'cancelado';
ALTER TABLE "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'en_curso'::"text", 'finalizado'::"text", 'no_jugado'::"text"])));

-- Marcador: sets ganados por cada lado y puntos de cada set (hasta 5, como
-- `partidos`), siempre desde el equipo local. `ausente_id` es el participante
-- que no se presentó (partido anulado o 0-2 al ausente).
ALTER TABLE "public"."liga_partidos"
    ADD COLUMN "sets_local" smallint,
    ADD COLUMN "sets_visitante" smallint,
    ADD COLUMN "set1_local" smallint, ADD COLUMN "set1_visitante" smallint,
    ADD COLUMN "set2_local" smallint, ADD COLUMN "set2_visitante" smallint,
    ADD COLUMN "set3_local" smallint, ADD COLUMN "set3_visitante" smallint,
    ADD COLUMN "set4_local" smallint, ADD COLUMN "set4_visitante" smallint,
    ADD COLUMN "set5_local" smallint, ADD COLUMN "set5_visitante" smallint,
    ADD COLUMN "ausente_id" "uuid";
-- Sin ON DELETE (NO ACTION), como local_id y visitante_id.
ALTER TABLE "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_ausente_id_fkey" FOREIGN KEY ("ausente_id") REFERENCES "public"."liga_participantes"("id");
ALTER TABLE "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_sets_check" CHECK ((("sets_local" IS NULL) = ("sets_visitante" IS NULL)));

-- Un cruce (A-B o B-A) una sola vez por edición, salvo que no se jugara.
CREATE UNIQUE INDEX "liga_partidos_edicion_cruce_key" ON "public"."liga_partidos" USING "btree" (
    "edicion_id",
    LEAST("local_id"::"text", "visitante_id"::"text"),
    GREATEST("local_id"::"text", "visitante_id"::"text")
) WHERE ("estado" <> 'no_jugado');
-- Una cancha y una franja, un solo partido.
CREATE UNIQUE INDEX "liga_partidos_jornada_franja_cancha_key" ON "public"."liga_partidos" USING "btree" ("jornada_id", "franja", "cancha") WHERE ("estado" <> 'no_jugado');

-- Down Migration

DROP INDEX "public"."liga_partidos_edicion_cruce_key";
DROP INDEX "public"."liga_partidos_jornada_franja_cancha_key";
ALTER TABLE "public"."liga_partidos" DROP CONSTRAINT "liga_partidos_sets_check";
ALTER TABLE "public"."liga_partidos" DROP CONSTRAINT "liga_partidos_ausente_id_fkey";
ALTER TABLE "public"."liga_partidos"
    DROP COLUMN "ausente_id",
    DROP COLUMN "set5_visitante", DROP COLUMN "set5_local",
    DROP COLUMN "set4_visitante", DROP COLUMN "set4_local",
    DROP COLUMN "set3_visitante", DROP COLUMN "set3_local",
    DROP COLUMN "set2_visitante", DROP COLUMN "set2_local",
    DROP COLUMN "set1_visitante", DROP COLUMN "set1_local",
    DROP COLUMN "sets_visitante", DROP COLUMN "sets_local";
ALTER TABLE "public"."liga_partidos" DROP CONSTRAINT "liga_partidos_estado_check";
UPDATE "public"."liga_partidos" SET "estado" = 'cancelado' WHERE "estado" = 'no_jugado';
UPDATE "public"."liga_partidos" SET "estado" = 'pendiente' WHERE "estado" = 'en_curso';
ALTER TABLE "public"."liga_partidos"
    ADD CONSTRAINT "liga_partidos_estado_check" CHECK (("estado" = ANY (ARRAY['pendiente'::"text", 'finalizado'::"text", 'cancelado'::"text"])));
CREATE UNIQUE INDEX "liga_partidos_edicion_cruce_key" ON "public"."liga_partidos" USING "btree" (
    "edicion_id",
    LEAST("local_id"::"text", "visitante_id"::"text"),
    GREATEST("local_id"::"text", "visitante_id"::"text")
) WHERE ("estado" <> 'cancelado');
CREATE UNIQUE INDEX "liga_partidos_jornada_franja_cancha_key" ON "public"."liga_partidos" USING "btree" ("jornada_id", "franja", "cancha") WHERE ("estado" <> 'cancelado');

-- Fallaría si queda alguna fila con rol `arbitro`: borrarlas antes a mano.
ALTER TABLE "public"."persona_roles" DROP CONSTRAINT "persona_roles_rol_check";
ALTER TABLE "public"."persona_roles" ADD CONSTRAINT "persona_roles_rol_check"
    CHECK (("rol" = ANY (ARRAY['admin'::"text", 'secretaria'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'tutor'::"text", 'deportista'::"text"])));
