-- Up Migration

-- Techdebt #413 (Fase 3 de la auditoría #402): las 6 funciones que
-- conservaban EXECUTE en "anon" a propósito
-- (1789572393799_revocar-execute-rpc-funciones-internas,
-- 1789578073310_revocar-execute-public-funciones-security-definer) porque
-- se seguían llamando vía `.rpc()` desde el servidor con la anon key
-- (balones_disponibles_cancha, comprobar_conflicto_horario,
-- cuadrante_entrenamientos_puntuales, entrenadores_activos,
-- nombres_usuarios, sesion_sigue_en_conflicto) ya no se invocan así: la
-- techdebt #413 las migró a `pg` directo (mismo patrón que las funciones de
-- escritura, técnicas #151-#176). Quedan en la misma situación que
-- club_unico_id (sin ningún camino de acceso para anon/authenticated/PUBLIC)
-- — deja de haber ningún punto del código de aplicación que dependa de
-- PostgREST/RLS para acceder a datos.
REVOKE EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") FROM "anon";
REVOKE EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") FROM "anon";
REVOKE EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") FROM "anon";
REVOKE EXECUTE ON FUNCTION "public"."entrenadores_activos"() FROM "anon";
REVOKE EXECUTE ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) FROM "anon";
REVOKE EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") FROM "anon";

-- Down Migration

GRANT EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"("p_cancha_id" "uuid", "p_tipo_balon" "text") TO "anon";
GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_equipo_id" "uuid") TO "anon";
GRANT EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") TO "anon";
GRANT EXECUTE ON FUNCTION "public"."entrenadores_activos"() TO "anon";
GRANT EXECUTE ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "anon";
GRANT EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") TO "anon";
