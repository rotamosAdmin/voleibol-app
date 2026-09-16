-- Up Migration

-- Issue #308 (avisos Supabase): "Public Can Execute SECURITY DEFINER
-- Function" / "Signed-In Users Can Execute SECURITY DEFINER Function".
-- Desde la épica #120 el navegador no instancia ningún cliente Supabase:
-- todo el acceso a datos pasa por lib/db/conTransaccion() (driver `pg`
-- directo, conecta como dueño de las tablas, ajeno a los roles
-- anon/authenticated de PostgREST). El rol `authenticated` de Supabase
-- Auth no existe en este modelo de identidad propia (RLS lo bloquea por
-- completo — ver tests/rpc/politicasLecturaAutenticados.test.ts), así
-- que revocarle EXECUTE nunca rompe nada. `anon` sí sigue siendo
-- necesario para las funciones que aún se llaman vía `.rpc()` desde el
-- servidor con la anon key tras comprobar la sesión propia de la app.
--
-- 20 funciones no se invocan vía `.rpc()` en ningún sitio (grep sobre
-- app/ y lib/): se llaman por SQL directo dentro de lib/db/, o son
-- funciones trigger (comprobar_conflicto_al_generar_sesion,
-- registrar_cambio_balones, registrar_resolucion_incidencia) que ni
-- siquiera son invocables como RPC. Se les revoca EXECUTE de anon y de
-- authenticated.
REVOKE EXECUTE ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."club_unico_id"() FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."es_admin"() FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."registrar_cambio_balones"() FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."registrar_resolucion_incidencia"() FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) FROM "anon", "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."temporada_activa_id"() FROM "anon", "authenticated";

-- 6 funciones sí se siguen llamando vía `.rpc()` con la anon key
-- (balones_disponibles_cancha, comprobar_conflicto_horario,
-- cuadrante_entrenamientos_puntuales, entrenadores_activos,
-- nombres_usuarios, sesion_sigue_en_conflicto): mantienen EXECUTE en
-- anon a propósito (seguirán apareciendo en el linter de Supabase como
-- riesgo aceptado, documentado en la issue #308 — mismo patrón que el
-- "RLS decorativo" aceptado en la épica #120). Solo se les revoca
-- authenticated, que es un grant muerto en este modelo de identidad
-- propia.
REVOKE EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") FROM "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") FROM "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."entrenadores_activos"() FROM "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) FROM "authenticated";
REVOKE EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") FROM "authenticated";

-- Down Migration

GRANT EXECUTE ON FUNCTION "public"."actualizar_balones_automatico"("p_sesion_id" "uuid", "p_valor" integer) TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."club_unico_id"() TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer, "p_tipo_balon" "text") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."equipos_sesiones_afectados_por_cierre"("p_pabellon_id" "uuid", "p_cancha_id" "uuid") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."es_admin"() TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"("p_sesion_id" "uuid", "p_partido_id" "uuid") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."reasignar_sesion"("p_sesion_id" "uuid", "p_nuevo_entrenador_id" "uuid") TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."registrar_cambio_balones"() TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."registrar_resolucion_incidencia"() TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean) TO "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."temporada_activa_id"() TO "anon", "authenticated";

GRANT EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."entrenadores_activos"() TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "authenticated";
GRANT EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") TO "authenticated";
