-- Up Migration

-- Issue #308 (avisos Supabase) — corrige la migración
-- 1789572393799_revocar-execute-rpc-funciones-internas: revocar EXECUTE de
-- "anon" y "authenticated" no bastaba. Postgres concede EXECUTE a PUBLIC
-- por defecto al crear una función (docs/schema.sql nunca tuvo un REVOKE
-- ALL ... FROM PUBLIC para ninguna de ellas), y todo rol — "anon" y
-- "authenticated" incluidos — es miembro implícito de PUBLIC. Verificado
-- contra la base local: tras la migración anterior, es_admin()/
-- entrenadores_activos()/etc. seguían apareciendo con
-- "PUBLIC | EXECUTE" en information_schema.routine_privileges, y el test
-- de regresión de tests/rpc/politicasLecturaAutenticados.test.ts seguía
-- en verde de más (sin error) precisamente por esa vía.
--
-- Se revoca EXECUTE de PUBLIC en las mismas 26 funciones de la migración
-- anterior. Las 6 que necesitan seguir siendo alcanzables por "anon" vía
-- `.rpc()` conservan su GRANT explícito a "anon" (nunca tocado); las 20
-- restantes quedan sin ningún camino de acceso para anon/authenticated.
REVOKE EXECUTE ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."club_unico_id"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."entrenadores_activos"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."es_admin"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."registrar_cambio_balones"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."registrar_resolucion_incidencia"() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION "public"."temporada_activa_id"() FROM PUBLIC;

-- Down Migration

GRANT EXECUTE ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."club_unico_id"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."entrenadores_activos"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."es_admin"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."registrar_cambio_balones"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."registrar_resolucion_incidencia"() TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."temporada_activa_id"() TO PUBLIC;
