-- Up Migration

-- Issue #416: la migración anterior (1790270096869) solo hizo
-- REVOKE ALL ... FROM PUBLIC al crear existe_solape() — pero Supabase
-- concede EXECUTE a "anon" y "authenticated" por defecto en toda función
-- nueva de "public" (misma trampa que la issue #308, ver
-- docs/DATABASE.md § "GRANT EXECUTE en funciones RPC"), y ese grant es
-- independiente de PUBLIC: REVOKE ... FROM PUBLIC no lo retira. Confirmado
-- tras aplicar en Producción y regenerar docs/schema.sql: existe_solape()
-- apareció con EXECUTE concedido a "anon" y "authenticated"
-- (`GRANT ALL ON FUNCTION ... existe_solape ...`), algo no pretendido —
-- es una función puramente interna (mismo criterio que
-- comprobar_conflicto_al_generar_sesion(), que nunca tuvo ese grant),
-- nadie la llama vía `.rpc()`. Mismo patrón que la migración
-- 1789572393799_revocar-execute-rpc-funciones-internas.
REVOKE EXECUTE ON FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) FROM "anon", "authenticated";

-- Down Migration

GRANT EXECUTE ON FUNCTION "public"."existe_solape"("p_cancha_id" "uuid", "p_equipo_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer, "p_horario_planificado_id" "uuid", "p_excluir_sesion_id" "uuid", "p_excluir_fusionados" boolean) TO "anon", "authenticated";
