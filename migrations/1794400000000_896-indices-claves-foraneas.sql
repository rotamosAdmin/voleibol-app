-- Up Migration

-- Techdebt #896 (auditoría #885): índices para las consultas por fecha de
-- `eventos` y para las claves foráneas de las tablas que crecen con la
-- actividad. Sin ellos, cada consulta por rango de `fecha_hora` recorre
-- `eventos` entera, y cada borrado del padre (eventos que se borran al
-- sincronizar partidos y caen en cascada a `sesiones`/`partidos` y sus
-- historiales, usuarios que se borran en la supresión RGPD) recorre cada
-- tabla hija una vez por fila borrada.
--
-- Quedan sin índice, a propósito, las FK de `club_id` (un club por base, la
-- fila no se borra), las de las tablas de catálogo y las que apuntan a una
-- tabla que nunca se borra sin usarse como filtro: criterio y lista en
-- docs/DATABASE.md §«Índices de las claves foráneas», y lo comprueba
-- tests/lib/clavesForaneasConIndice.test.ts.
--
-- Con los volúmenes de un club cada índice se crea en milisegundos: van en
-- la transacción de la migración, sin CONCURRENTLY.

CREATE INDEX IF NOT EXISTS "idx_aceptaciones_textos_legales_en_nombre_de_persona_id" ON "public"."aceptaciones_textos_legales" USING "btree" ("en_nombre_de_persona_id");
CREATE INDEX IF NOT EXISTS "idx_asistencias_evento_respondido_por" ON "public"."asistencias_evento" USING "btree" ("respondido_por");
CREATE INDEX IF NOT EXISTS "idx_cierres_pabellon_asignado_a" ON "public"."cierres_pabellon" USING "btree" ("asignado_a");
CREATE INDEX IF NOT EXISTS "idx_cierres_pabellon_completado_por" ON "public"."cierres_pabellon" USING "btree" ("completado_por");
CREATE INDEX IF NOT EXISTS "idx_cierres_pabellon_items_item_id" ON "public"."cierres_pabellon_items" USING "btree" ("item_id");
CREATE INDEX IF NOT EXISTS "idx_equipos_entrenador_principal_id" ON "public"."equipos" USING "btree" ("entrenador_principal_id");
CREATE INDEX IF NOT EXISTS "idx_equipos_entrenador_secundario_id" ON "public"."equipos" USING "btree" ("entrenador_secundario_id");
CREATE INDEX IF NOT EXISTS "idx_eventos_cancha_id_fecha_hora" ON "public"."eventos" USING "btree" ("cancha_id", "fecha_hora");
CREATE INDEX IF NOT EXISTS "idx_eventos_equipo_id_fecha_hora" ON "public"."eventos" USING "btree" ("equipo_id", "fecha_hora");
CREATE INDEX IF NOT EXISTS "idx_eventos_fecha_hora" ON "public"."eventos" USING "btree" ("fecha_hora");
CREATE INDEX IF NOT EXISTS "idx_eventos_pabellon_id" ON "public"."eventos" USING "btree" ("pabellon_id");
CREATE INDEX IF NOT EXISTS "idx_familia_tutores_persona_id" ON "public"."familia_tutores" USING "btree" ("persona_id");
CREATE INDEX IF NOT EXISTS "idx_historial_balones_cambiado_por" ON "public"."historial_balones" USING "btree" ("cambiado_por");
CREATE INDEX IF NOT EXISTS "idx_historial_balones_sesion_id" ON "public"."historial_balones" USING "btree" ("sesion_id");
CREATE INDEX IF NOT EXISTS "idx_historial_cancelaciones_actor_id" ON "public"."historial_cancelaciones" USING "btree" ("actor_id");
CREATE INDEX IF NOT EXISTS "idx_historial_cancelaciones_cancha_id" ON "public"."historial_cancelaciones" USING "btree" ("cancha_id");
CREATE INDEX IF NOT EXISTS "idx_historial_cancelaciones_equipo_id" ON "public"."historial_cancelaciones" USING "btree" ("equipo_id");
CREATE INDEX IF NOT EXISTS "idx_historial_cancelaciones_horario_planificado_id" ON "public"."historial_cancelaciones" USING "btree" ("horario_planificado_id");
CREATE INDEX IF NOT EXISTS "idx_historial_cancelaciones_sesion_id" ON "public"."historial_cancelaciones" USING "btree" ("sesion_id");
CREATE INDEX IF NOT EXISTS "idx_historial_intentos_acceso_bloqueado_usuario_id" ON "public"."historial_intentos_acceso_bloqueado" USING "btree" ("usuario_id");
CREATE INDEX IF NOT EXISTS "idx_historial_operaciones_responsable_cambiado_por" ON "public"."historial_operaciones_responsable" USING "btree" ("cambiado_por");
CREATE INDEX IF NOT EXISTS "idx_historial_operaciones_responsable_operacion_id" ON "public"."historial_operaciones_responsable" USING "btree" ("operacion_id");
CREATE INDEX IF NOT EXISTS "idx_historial_operaciones_responsable_responsable_anterior_id" ON "public"."historial_operaciones_responsable" USING "btree" ("responsable_anterior_id");
CREATE INDEX IF NOT EXISTS "idx_historial_operaciones_responsable_responsable_nuevo_id" ON "public"."historial_operaciones_responsable" USING "btree" ("responsable_nuevo_id");
CREATE INDEX IF NOT EXISTS "idx_historial_reasignaciones_entrenador_anterior_id" ON "public"."historial_reasignaciones" USING "btree" ("entrenador_anterior_id");
CREATE INDEX IF NOT EXISTS "idx_historial_reasignaciones_entrenador_nuevo_id" ON "public"."historial_reasignaciones" USING "btree" ("entrenador_nuevo_id");
CREATE INDEX IF NOT EXISTS "idx_historial_reasignaciones_equipo_id" ON "public"."historial_reasignaciones" USING "btree" ("equipo_id");
CREATE INDEX IF NOT EXISTS "idx_historial_reasignaciones_partido_id" ON "public"."historial_reasignaciones" USING "btree" ("partido_id");
CREATE INDEX IF NOT EXISTS "idx_historial_reasignaciones_reasignado_por" ON "public"."historial_reasignaciones" USING "btree" ("reasignado_por");
CREATE INDEX IF NOT EXISTS "idx_historial_reasignaciones_sesion_id" ON "public"."historial_reasignaciones" USING "btree" ("sesion_id");
CREATE INDEX IF NOT EXISTS "idx_incidencias_cancha_id" ON "public"."incidencias" USING "btree" ("cancha_id");
CREATE INDEX IF NOT EXISTS "idx_incidencias_pabellon_id" ON "public"."incidencias" USING "btree" ("pabellon_id");
CREATE INDEX IF NOT EXISTS "idx_incidencias_partido_id" ON "public"."incidencias" USING "btree" ("partido_id");
CREATE INDEX IF NOT EXISTS "idx_incidencias_reportado_por" ON "public"."incidencias" USING "btree" ("reportado_por");
CREATE INDEX IF NOT EXISTS "idx_incidencias_resuelta_por" ON "public"."incidencias" USING "btree" ("resuelta_por");
CREATE INDEX IF NOT EXISTS "idx_liga_arbitros_asignaciones_jornada_id_edicion_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("jornada_id", "edicion_id");
CREATE INDEX IF NOT EXISTS "idx_liga_arbitros_asignaciones_partido_id_edicion_id" ON "public"."liga_arbitros_asignaciones" USING "btree" ("partido_id", "edicion_id");
CREATE INDEX IF NOT EXISTS "idx_liga_partidos_ausente_id" ON "public"."liga_partidos" USING "btree" ("ausente_id");
CREATE INDEX IF NOT EXISTS "idx_liga_partidos_jornada_id_edicion_id" ON "public"."liga_partidos" USING "btree" ("jornada_id", "edicion_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_cancha_id" ON "public"."operaciones" USING "btree" ("cancha_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_creador_id" ON "public"."operaciones" USING "btree" ("creador_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_equipo_id" ON "public"."operaciones" USING "btree" ("equipo_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_pabellon_id" ON "public"."operaciones" USING "btree" ("pabellon_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_partido_id" ON "public"."operaciones" USING "btree" ("partido_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_persona_id" ON "public"."operaciones" USING "btree" ("persona_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_responsable_id" ON "public"."operaciones" USING "btree" ("responsable_id");
CREATE INDEX IF NOT EXISTS "idx_operaciones_resuelta_por" ON "public"."operaciones" USING "btree" ("resuelta_por");
CREATE INDEX IF NOT EXISTS "idx_operaciones_sesion_id" ON "public"."operaciones" USING "btree" ("sesion_id");
CREATE INDEX IF NOT EXISTS "idx_partidos_convocatoria_generada_por" ON "public"."partidos" USING "btree" ("convocatoria_generada_por");
CREATE INDEX IF NOT EXISTS "idx_partidos_entrenador_id" ON "public"."partidos" USING "btree" ("entrenador_id");
CREATE INDEX IF NOT EXISTS "idx_partidos_entrenador_real_id" ON "public"."partidos" USING "btree" ("entrenador_real_id");
CREATE INDEX IF NOT EXISTS "idx_sesiones_autenticacion_usuario_id" ON "public"."sesiones_autenticacion" USING "btree" ("usuario_id");
CREATE INDEX IF NOT EXISTS "idx_sesiones_entrenador_asignado_id" ON "public"."sesiones" USING "btree" ("entrenador_asignado_id");
CREATE INDEX IF NOT EXISTS "idx_sesiones_entrenador_real_id" ON "public"."sesiones" USING "btree" ("entrenador_real_id");
CREATE INDEX IF NOT EXISTS "idx_tokens_credencial_usuario_id_tipo" ON "public"."tokens_credencial" USING "btree" ("usuario_id", "tipo");

-- Down Migration

DROP INDEX IF EXISTS "public"."idx_aceptaciones_textos_legales_en_nombre_de_persona_id";
DROP INDEX IF EXISTS "public"."idx_asistencias_evento_respondido_por";
DROP INDEX IF EXISTS "public"."idx_cierres_pabellon_asignado_a";
DROP INDEX IF EXISTS "public"."idx_cierres_pabellon_completado_por";
DROP INDEX IF EXISTS "public"."idx_cierres_pabellon_items_item_id";
DROP INDEX IF EXISTS "public"."idx_equipos_entrenador_principal_id";
DROP INDEX IF EXISTS "public"."idx_equipos_entrenador_secundario_id";
DROP INDEX IF EXISTS "public"."idx_eventos_cancha_id_fecha_hora";
DROP INDEX IF EXISTS "public"."idx_eventos_equipo_id_fecha_hora";
DROP INDEX IF EXISTS "public"."idx_eventos_fecha_hora";
DROP INDEX IF EXISTS "public"."idx_eventos_pabellon_id";
DROP INDEX IF EXISTS "public"."idx_familia_tutores_persona_id";
DROP INDEX IF EXISTS "public"."idx_historial_balones_cambiado_por";
DROP INDEX IF EXISTS "public"."idx_historial_balones_sesion_id";
DROP INDEX IF EXISTS "public"."idx_historial_cancelaciones_actor_id";
DROP INDEX IF EXISTS "public"."idx_historial_cancelaciones_cancha_id";
DROP INDEX IF EXISTS "public"."idx_historial_cancelaciones_equipo_id";
DROP INDEX IF EXISTS "public"."idx_historial_cancelaciones_horario_planificado_id";
DROP INDEX IF EXISTS "public"."idx_historial_cancelaciones_sesion_id";
DROP INDEX IF EXISTS "public"."idx_historial_intentos_acceso_bloqueado_usuario_id";
DROP INDEX IF EXISTS "public"."idx_historial_operaciones_responsable_cambiado_por";
DROP INDEX IF EXISTS "public"."idx_historial_operaciones_responsable_operacion_id";
DROP INDEX IF EXISTS "public"."idx_historial_operaciones_responsable_responsable_anterior_id";
DROP INDEX IF EXISTS "public"."idx_historial_operaciones_responsable_responsable_nuevo_id";
DROP INDEX IF EXISTS "public"."idx_historial_reasignaciones_entrenador_anterior_id";
DROP INDEX IF EXISTS "public"."idx_historial_reasignaciones_entrenador_nuevo_id";
DROP INDEX IF EXISTS "public"."idx_historial_reasignaciones_equipo_id";
DROP INDEX IF EXISTS "public"."idx_historial_reasignaciones_partido_id";
DROP INDEX IF EXISTS "public"."idx_historial_reasignaciones_reasignado_por";
DROP INDEX IF EXISTS "public"."idx_historial_reasignaciones_sesion_id";
DROP INDEX IF EXISTS "public"."idx_incidencias_cancha_id";
DROP INDEX IF EXISTS "public"."idx_incidencias_pabellon_id";
DROP INDEX IF EXISTS "public"."idx_incidencias_partido_id";
DROP INDEX IF EXISTS "public"."idx_incidencias_reportado_por";
DROP INDEX IF EXISTS "public"."idx_incidencias_resuelta_por";
DROP INDEX IF EXISTS "public"."idx_liga_arbitros_asignaciones_jornada_id_edicion_id";
DROP INDEX IF EXISTS "public"."idx_liga_arbitros_asignaciones_partido_id_edicion_id";
DROP INDEX IF EXISTS "public"."idx_liga_partidos_ausente_id";
DROP INDEX IF EXISTS "public"."idx_liga_partidos_jornada_id_edicion_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_cancha_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_creador_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_equipo_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_pabellon_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_partido_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_persona_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_responsable_id";
DROP INDEX IF EXISTS "public"."idx_operaciones_resuelta_por";
DROP INDEX IF EXISTS "public"."idx_operaciones_sesion_id";
DROP INDEX IF EXISTS "public"."idx_partidos_convocatoria_generada_por";
DROP INDEX IF EXISTS "public"."idx_partidos_entrenador_id";
DROP INDEX IF EXISTS "public"."idx_partidos_entrenador_real_id";
DROP INDEX IF EXISTS "public"."idx_sesiones_autenticacion_usuario_id";
DROP INDEX IF EXISTS "public"."idx_sesiones_entrenador_asignado_id";
DROP INDEX IF EXISTS "public"."idx_sesiones_entrenador_real_id";
DROP INDEX IF EXISTS "public"."idx_tokens_credencial_usuario_id_tipo";
