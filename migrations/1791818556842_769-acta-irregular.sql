-- Up Migration

-- Feature #769: alerta nueva de operaciones — partido que el organizador da
-- por terminado sin que ningún equipo haya ganado 3 sets.
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada', 'intentos_acceso_repetidos', 'acta_irregular']));

INSERT INTO "public"."configuracion_alertas" ("codigo", "activa") VALUES ('acta_irregular', true);

-- Down Migration

DELETE FROM "public"."configuracion_alertas" WHERE "codigo" = 'acta_irregular';
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada', 'intentos_acceso_repetidos']));
