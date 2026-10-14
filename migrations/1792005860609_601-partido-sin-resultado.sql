-- Up Migration

-- Feature #601: alerta nueva de operaciones — partido sincronizado que sigue
-- sin finalizar tras el último intento de actualización automática.
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada', 'intentos_acceso_repetidos', 'acta_irregular', 'partido_sin_resultado']));

INSERT INTO "public"."configuracion_alertas" ("codigo", "activa") VALUES ('partido_sin_resultado', true);

-- Down Migration

DELETE FROM "public"."configuracion_alertas" WHERE "codigo" = 'partido_sin_resultado';
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada', 'intentos_acceso_repetidos', 'acta_irregular']));
