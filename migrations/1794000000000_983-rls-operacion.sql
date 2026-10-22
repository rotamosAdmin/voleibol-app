-- Up Migration

-- Techdebt #983 (fase 3 de #892): RLS real en incidencias, operaciones e
-- historiales. Sustituye la política permisiva "Acceso de la aplicación (RLS
-- real pendiente)" y las que quedaban anuladas por ella, que en varios casos
-- solo dejaban pasar al admin y habrían dejado fuera a dirección técnica,
-- responsable de material y secretaría, que hoy usan estas tablas. Mismas
-- reglas que el código (lib/auth/permisos.ts, lib/operaciones/visibilidad.ts):
--
-- - Incidencias: las reporta y las ve el personal del club (los roles con
--   Entrenador o Administración, como puede_reportar_incidencia()); las
--   resuelve quien entra en Operaciones; las borra el admin. Deportistas y
--   familias no las ven.
-- - Operaciones: quien entra en Operaciones las ve todas (el código filtra
--   el ámbito de cada rol, y las alertas se deduplican mirando todas);
--   cada usuario, las que ha abierto o tiene asignadas; secretaría, las de
--   las personas de su club (resuelve sus solicitudes de restablecimiento).
--   Las resuelve quien entra en Operaciones; las borra el admin.
-- - Historiales: los ve quien gestiona lo suyo (balones y cancelaciones, el
--   admin; reasignaciones, lo deportivo o las personas; responsables de
--   operaciones, Operaciones; cierres automáticos, el personal del club;
--   sincronizaciones, lo deportivo) y los escribe el camino de sistema o
--   quien hace la acción. Las funciones SECURITY DEFINER que los rellenan
--   no pasan por el RLS.
--
-- Todas aceptan además el camino de sistema.

CREATE OR REPLACE FUNCTION "public"."puede_acceder_operaciones"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = app_current_user_id() and pr.rol in ('admin', 'director_tecnico', 'responsable_material')
  )
$$;

CREATE OR REPLACE FUNCTION "public"."es_personal_del_club"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
     where u.id = app_current_user_id()
       and pr.rol in ('admin', 'secretaria', 'director_tecnico', 'responsable_material', 'entrenador')
  )
$$;

DO $$
DECLARE
  v_firma text;
BEGIN
  FOREACH v_firma IN ARRAY ARRAY['puede_acceder_operaciones()', 'es_personal_del_club()'] LOOP
    EXECUTE format('ALTER FUNCTION public.%s OWNER TO postgres', v_firma);
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', v_firma);
    EXECUTE format('GRANT ALL ON FUNCTION public.%s TO service_role', v_firma);
    EXECUTE format('GRANT ALL ON FUNCTION public.%s TO app_voleibol', v_firma);
  END LOOP;
END
$$;


-- Incidencias
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."incidencias";
DROP POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias";
DROP POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias";
DROP POLICY "Solo admin actualiza o resuelve incidencias" ON "public"."incidencias";

CREATE POLICY "El personal del club ve las incidencias" ON "public"."incidencias" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR reportado_por = (select app_current_user_id()) OR (select es_personal_del_club()));
CREATE POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema())
              OR (reportado_por = (select app_current_user_id()) AND (select puede_reportar_incidencia(sesion_id, partido_id))));
CREATE POLICY "Operaciones resuelve las incidencias" ON "public"."incidencias" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_acceder_operaciones()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_acceder_operaciones()));
CREATE POLICY "Solo admin borra incidencias" ON "public"."incidencias" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()));

-- Operaciones
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."operaciones";
DROP POLICY "Ver operaciones propias o todas si admin" ON "public"."operaciones";
DROP POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."operaciones";
DROP POLICY "El sistema genera alertas" ON "public"."operaciones";
DROP POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones";
DROP POLICY "Solo admin crea tareas" ON "public"."operaciones";
DROP POLICY "Solo admin actualiza o resuelve operaciones" ON "public"."operaciones";

CREATE POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR creador_id = (select app_current_user_id()) OR responsable_id = (select app_current_user_id())
         OR (select puede_acceder_operaciones())
         OR ((select puede_gestionar_personas()) AND (select persona_es_de_mi_club(persona_id))));
-- Las alertas las crea también quien abre Operaciones (se detectan al cargar la bandeja).
CREATE POLICY "Se generan alertas sin creador" ON "public"."operaciones" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (tipo = 'alerta'::text AND creador_id IS NULL AND (select puede_acceder_operaciones())));
CREATE POLICY "Quien puede reportar abre la incidencia" ON "public"."operaciones" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema())
              OR (tipo = 'incidencia'::text AND creador_id = (select app_current_user_id())
                  AND (select puede_reportar_incidencia(sesion_id, partido_id))));
CREATE POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema())
              OR (tipo = 'solicitud'::text AND creador_id = (select app_current_user_id())
                  AND (select usuario_activo_con_rol(app_current_user_id(), ARRAY['entrenador'::text, 'tutor'::text]))));
CREATE POLICY "Operaciones crea tareas" ON "public"."operaciones" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema())
              OR (tipo = 'tarea'::text AND creador_id = (select app_current_user_id()) AND (select puede_acceder_operaciones())));
CREATE POLICY "Operaciones o secretaria resuelve operaciones" ON "public"."operaciones" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_acceder_operaciones())
         OR ((select puede_gestionar_personas()) AND (select persona_es_de_mi_club(persona_id))))
  WITH CHECK ((select app_es_sistema()) OR (select puede_acceder_operaciones())
         OR ((select puede_gestionar_personas()) AND (select persona_es_de_mi_club(persona_id))));
CREATE POLICY "Solo admin borra operaciones" ON "public"."operaciones" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()));

-- Historial de balones y de cancelaciones: solo el admin los consulta; los
-- escriben funciones SECURITY DEFINER.
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_balones";
DROP POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones";
CREATE POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()));

DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_cancelaciones";
DROP POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones";
CREATE POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_admin()));

-- Cierres automáticos de sesiones: los escribe el cron; los ve el personal.
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_cierres_automaticos";
CREATE POLICY "El personal del club ve los cierres automaticos" ON "public"."historial_cierres_automaticos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_personal_del_club()));
CREATE POLICY "El sistema registra los cierres automaticos" ON "public"."historial_cierres_automaticos" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()));

-- Responsables de operaciones: lo escribe quien reasigna en Operaciones.
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_operaciones_responsable";
DROP POLICY "Solo admin ve el historial de responsables de operaciones" ON "public"."historial_operaciones_responsable";
CREATE POLICY "Operaciones ve el historial de responsables" ON "public"."historial_operaciones_responsable" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_acceder_operaciones()));
CREATE POLICY "Operaciones registra los cambios de responsable" ON "public"."historial_operaciones_responsable" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select puede_acceder_operaciones()));

-- Reasignaciones: Admin › Reasignaciones (deportivo) y las fichas de
-- Admin › Personas; las escriben reasignar_sesion()/reasignar_partido().
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_reasignaciones";
DROP POLICY "Solo admin ve el historial de reasignaciones" ON "public"."historial_reasignaciones";
CREATE POLICY "Deportivo o personas ve el historial de reasignaciones" ON "public"."historial_reasignaciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select puede_gestionar_personas()));

-- Sincronizaciones de competiciones: el cron o quien gestiona lo deportivo.
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_sincronizaciones_competicion";
CREATE POLICY "Deportivo ve las sincronizaciones" ON "public"."historial_sincronizaciones_competicion" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Deportivo registra las sincronizaciones" ON "public"."historial_sincronizaciones_competicion" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));


-- Down Migration

DROP POLICY "Deportivo registra las sincronizaciones" ON "public"."historial_sincronizaciones_competicion";
DROP POLICY "Deportivo ve las sincronizaciones" ON "public"."historial_sincronizaciones_competicion";
DROP POLICY "Deportivo o personas ve el historial de reasignaciones" ON "public"."historial_reasignaciones";
DROP POLICY "Operaciones registra los cambios de responsable" ON "public"."historial_operaciones_responsable";
DROP POLICY "Operaciones ve el historial de responsables" ON "public"."historial_operaciones_responsable";
DROP POLICY "El sistema registra los cierres automaticos" ON "public"."historial_cierres_automaticos";
DROP POLICY "El personal del club ve los cierres automaticos" ON "public"."historial_cierres_automaticos";
DROP POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones";
DROP POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones";
DROP POLICY "Solo admin borra operaciones" ON "public"."operaciones";
DROP POLICY "Operaciones o secretaria resuelve operaciones" ON "public"."operaciones";
DROP POLICY "Operaciones crea tareas" ON "public"."operaciones";
DROP POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones";
DROP POLICY "Quien puede reportar abre la incidencia" ON "public"."operaciones";
DROP POLICY "Se generan alertas sin creador" ON "public"."operaciones";
DROP POLICY "Ver operaciones propias, asignadas o de Operaciones" ON "public"."operaciones";
DROP POLICY "Solo admin borra incidencias" ON "public"."incidencias";
DROP POLICY "Operaciones resuelve las incidencias" ON "public"."incidencias";
DROP POLICY "Quien puede reportar crea la incidencia" ON "public"."incidencias";
DROP POLICY "El personal del club ve las incidencias" ON "public"."incidencias";

CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_balones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_cancelaciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_cierres_automaticos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_operaciones_responsable" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_reasignaciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."historial_sincronizaciones_competicion" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."incidencias" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."operaciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias" FOR INSERT TO "app_voleibol" WITH CHECK ((("public"."app_current_user_id"() IS NOT NULL) AND ("reportado_por" = "public"."app_current_user_id"()) AND "public"."puede_reportar_incidencia"("sesion_id", "partido_id")));
CREATE POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((("public"."app_current_user_id"() IS NOT NULL) AND ("creador_id" = "public"."app_current_user_id"()) AND ("tipo" = 'incidencia'::"text") AND "public"."puede_reportar_incidencia"("sesion_id", "partido_id")));
CREATE POLICY "El sistema genera alertas" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((("tipo" = 'alerta'::"text") AND ("creador_id" IS NULL)));
CREATE POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK ((("creador_id" = "public"."app_current_user_id"()) AND ("tipo" = 'solicitud'::"text") AND (EXISTS ( SELECT 1
   FROM ("public"."usuarios" "u"
     JOIN "public"."persona_roles" "pr" ON (("pr"."persona_id" = "u"."persona_id")))
  WHERE (("u"."id" = "public"."app_current_user_id"()) AND ("pr"."rol" = ANY (ARRAY['entrenador'::"text", 'tutor'::"text"])))))));
CREATE POLICY "Solo admin actualiza o resuelve incidencias" ON "public"."incidencias" FOR UPDATE TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin actualiza o resuelve operaciones" ON "public"."operaciones" FOR UPDATE TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin crea tareas" ON "public"."operaciones" FOR INSERT TO "app_voleibol" WITH CHECK (("public"."es_admin"() AND ("creador_id" = "public"."app_current_user_id"()) AND ("tipo" = 'tarea'::"text")));
CREATE POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones" FOR SELECT TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones" FOR SELECT TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin ve el historial de reasignaciones" ON "public"."historial_reasignaciones" FOR SELECT TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin ve el historial de responsables de operaciones" ON "public"."historial_operaciones_responsable" FOR SELECT TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias" FOR SELECT TO "app_voleibol" USING ((("reportado_por" = "public"."app_current_user_id"()) OR "public"."es_admin"()));
CREATE POLICY "Ver operaciones propias o todas si admin" ON "public"."operaciones" FOR SELECT TO "app_voleibol" USING ((("creador_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

DROP FUNCTION IF EXISTS "public"."es_personal_del_club"();
DROP FUNCTION IF EXISTS "public"."puede_acceder_operaciones"();
