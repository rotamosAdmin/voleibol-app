-- Up Migration

-- Techdebt #892 (fase 1): las tablas de credenciales y seguridad solo las
-- toca el camino de sistema (`conTransaccionSistema`, app_es_sistema()).
-- Sustituye la política permisiva "Acceso de la aplicación (RLS real
-- pendiente)": un usuario con sesión, aunque sea admin, ya no lee ni escribe
-- sesiones, tokens ni intentos de acceso. `(select …)` hace que la función se
-- evalúe una vez por consulta y no una por fila.
--
-- La única lectura de un usuario (la fecha de la última invitación en las
-- fichas de Admin › Personas) pasa por fecha_ultima_invitacion(), que
-- comprueba el permiso y el club.

DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."sesiones_autenticacion";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."tokens_credencial";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."intentos_acceso";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_intentos_acceso_bloqueado";
DROP POLICY "Solo admin ve el historial de intentos de acceso bloqueado" ON "public"."historial_intentos_acceso_bloqueado";

CREATE POLICY "Solo el camino de sistema" ON "public"."sesiones_autenticacion" TO "app_voleibol"
  USING ((select "public"."app_es_sistema"())) WITH CHECK ((select "public"."app_es_sistema"()));
CREATE POLICY "Solo el camino de sistema" ON "public"."tokens_credencial" TO "app_voleibol"
  USING ((select "public"."app_es_sistema"())) WITH CHECK ((select "public"."app_es_sistema"()));
CREATE POLICY "Solo el camino de sistema" ON "public"."intentos_acceso" TO "app_voleibol"
  USING ((select "public"."app_es_sistema"())) WITH CHECK ((select "public"."app_es_sistema"()));
CREATE POLICY "Solo el camino de sistema" ON "public"."historial_intentos_acceso_bloqueado" TO "app_voleibol"
  USING ((select "public"."app_es_sistema"())) WITH CHECK ((select "public"."app_es_sistema"()));


CREATE OR REPLACE FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select max(t.creado_en)
    from tokens_credencial t
    join usuarios u on u.id = t.usuario_id
   where t.usuario_id = p_usuario_id
     and t.tipo = 'invitacion'
     and puede_gestionar_personas()
     and persona_es_de_mi_club(u.persona_id)
$$;

ALTER FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid") TO "app_voleibol";


-- Down Migration

DROP FUNCTION IF EXISTS "public"."fecha_ultima_invitacion"("p_usuario_id" "uuid");

DROP POLICY "Solo el camino de sistema" ON "public"."sesiones_autenticacion";
DROP POLICY "Solo el camino de sistema" ON "public"."tokens_credencial";
DROP POLICY "Solo el camino de sistema" ON "public"."intentos_acceso";
DROP POLICY "Solo el camino de sistema" ON "public"."historial_intentos_acceso_bloqueado";

CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."sesiones_autenticacion" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."tokens_credencial" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."intentos_acceso" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_intentos_acceso_bloqueado" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Solo admin ve el historial de intentos de acceso bloqueado" ON "public"."historial_intentos_acceso_bloqueado" FOR SELECT TO "app_voleibol" USING ("public"."es_admin"());
