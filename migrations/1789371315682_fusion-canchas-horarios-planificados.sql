-- Up Migration

-- Issue #259 (Fase 2 del análisis #239): al crear/editar un horario
-- planificado cuyo equipo ya entrena a la vez en otra cancha del mismo
-- pabellón (motivo 'equipo' de comprobar_conflicto_horario, issue #164), el
-- admin puede decidir fusionar ambas pistas en un único entrenamiento en vez
-- de dejarlas como dos entrenamientos independientes.
--
-- IMPORTANTE: esto NO fusiona las canchas como recurso físico — "canchas" y
-- "pabellones" no se tocan, y cada horario conserva su propio cancha_id. Son
-- dos pistas físicamente independientes que se PRESENTAN como un único
-- entrenamiento; siguen pudiendo tratarse por separado (p. ej. al recolocar
-- entrenamientos por una incidencia de pabellón, ver TODO.md "Sugerir
-- dividir canchas fusionadas al recolocar entrenamientos por incidencia").
-- El efecto de esta fusión sobre la generación de sesiones, el cuadrante y
-- el reparto de balones es la issue #261, no esta.
ALTER TABLE "public"."horarios_planificados"
    ADD COLUMN "fusionado_con_id" "uuid";

ALTER TABLE "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_fusionado_con_id_fkey"
    FOREIGN KEY ("fusionado_con_id") REFERENCES "public"."horarios_planificados"("id") ON DELETE SET NULL;

-- Al borrar uno de los dos horarios fusionados, el ON DELETE SET NULL de
-- arriba ya limpia el enlace en el otro lado sin código adicional.
ALTER TABLE "public"."horarios_planificados"
    ADD CONSTRAINT "horarios_planificados_fusion_no_autorreferencia"
    CHECK ("fusionado_con_id" IS NULL OR "fusionado_con_id" <> "id");

-- Down Migration

ALTER TABLE "public"."horarios_planificados" DROP CONSTRAINT "horarios_planificados_fusion_no_autorreferencia";
ALTER TABLE "public"."horarios_planificados" DROP CONSTRAINT "horarios_planificados_fusionado_con_id_fkey";
ALTER TABLE "public"."horarios_planificados" DROP COLUMN "fusionado_con_id";
