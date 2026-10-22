-- Up Migration

-- Techdebt #982 (fase 2 de #892): RLS real en los datos de personas de los
-- equipos — plantillas, posiciones, asistencias, convocatorias y mensajes
-- del entrenador. Sustituye la política permisiva "Acceso de la aplicación
-- (RLS real pendiente)" y las que quedaban anuladas por ella en las
-- plantillas ("Lectura para autenticados", "Solo admin gestiona …", que
-- además dejaban fuera a secretaría y dirección técnica). Mismo criterio que
-- las comprobaciones que ya hace el código:
--
-- - Plantillas y posiciones: las ve el club; las editan quienes gestionan lo
--   deportivo o las personas (Admin › Temporadas y Admin › Personas).
-- - Asistencias: la propia deportista o su familia (responde), el
--   entrenador del equipo (ve y, al convocar, retira las de las no
--   convocadas) y admin/secretaría de su club (exportación de datos).
-- - Convocatorias: las ve el club; las genera el entrenador del equipo
--   (que ya es del club: no se mira `club_id`, que por defecto sale de
--   club_unico_id()).
-- - Mensajes: los ven su autor, los entrenadores de los equipos
--   destinatarios y quienes tienen alta activa en ellos (o sus familias);
--   los publica y edita un entrenador de esos equipos. Las lecturas, cada
--   usuario las suyas.
--
-- Todas aceptan además el camino de sistema. Las funciones de apoyo son
-- SECURITY DEFINER para que una política no pase por las políticas de otra
-- tabla; `(select …)` las evalúa una vez por consulta cuando no dependen de
-- la fila.

CREATE OR REPLACE FUNCTION "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (select 1 from equipos e where e.id = p_equipo_id and e.club_id = app_club_id())
$$;

CREATE OR REPLACE FUNCTION "public"."entrena_equipo"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from equipos e
     where e.id = p_equipo_id
       and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id)
  )
$$;

CREATE OR REPLACE FUNCTION "public"."entrena_evento"("p_evento_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from eventos ev
      join equipos e on e.id = ev.equipo_id
     where ev.id = p_evento_id
       and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id)
  )
$$;

CREATE OR REPLACE FUNCTION "public"."entrena_partido"("p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from partidos p
      join eventos ev on ev.id = p.evento_id
      join equipos e on e.id = ev.equipo_id
     where p.id = p_partido_id
       and app_current_user_id() in (e.entrenador_principal_id, e.entrenador_secundario_id)
  )
$$;

CREATE OR REPLACE FUNCTION "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select p_persona_id = app_persona_id()
      or exists (
        select 1 from familia_tutores ft
          join familiares_deportista fj on fj.familia_id = ft.familia_id
         where ft.persona_id = app_persona_id() and fj.persona_deportista_id = p_persona_id
      )
$$;

CREATE OR REPLACE FUNCTION "public"."pertenece_a_equipo"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from equipo_deportistas ed
     where ed.equipo_id = p_equipo_id and ed.fecha_baja is null and persona_propia_o_a_cargo(ed.persona_id)
  )
$$;

CREATE OR REPLACE FUNCTION "public"."puede_editar_plantilla"("p_equipo_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select equipo_es_de_mi_club(p_equipo_id) and (puede_gestionar_deportivo() or puede_gestionar_personas())
$$;

DO $$
DECLARE
  v_firma text;
BEGIN
  FOREACH v_firma IN ARRAY ARRAY[
    'equipo_es_de_mi_club(uuid)', 'entrena_equipo(uuid)', 'entrena_evento(uuid)', 'entrena_partido(uuid)',
    'persona_propia_o_a_cargo(uuid)', 'pertenece_a_equipo(uuid)', 'puede_editar_plantilla(uuid)'
  ] LOOP
    EXECUTE format('ALTER FUNCTION public.%s OWNER TO postgres', v_firma);
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', v_firma);
    EXECUTE format('GRANT ALL ON FUNCTION public.%s TO service_role', v_firma);
    EXECUTE format('GRANT ALL ON FUNCTION public.%s TO app_voleibol', v_firma);
  END LOOP;
END
$$;


-- Plantillas
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."equipo_deportistas";
DROP POLICY "Lectura para autenticados" ON "public"."equipo_deportistas";
DROP POLICY "Solo admin gestiona equipo_deportistas" ON "public"."equipo_deportistas";

CREATE POLICY "Ver las plantillas del club" ON "public"."equipo_deportistas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select equipo_es_de_mi_club(equipo_id)));
CREATE POLICY "Gestion deportiva o de personas edita plantillas" ON "public"."equipo_deportistas" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_editar_plantilla(equipo_id)))
  WITH CHECK ((select app_es_sistema()) OR (select puede_editar_plantilla(equipo_id)));

-- Posiciones (siguen a su alta en la plantilla)
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."equipo_deportista_posiciones";
DROP POLICY "Lectura para autenticados" ON "public"."equipo_deportista_posiciones";
DROP POLICY "Solo admin gestiona equipo_deportista_posiciones" ON "public"."equipo_deportista_posiciones";

CREATE POLICY "Ver las posiciones de las plantillas visibles" ON "public"."equipo_deportista_posiciones" FOR SELECT TO "app_voleibol"
  USING (EXISTS (SELECT 1 FROM equipo_deportistas ed WHERE ed.id = equipo_deportista_id));
CREATE POLICY "Gestion deportiva o de personas edita posiciones" ON "public"."equipo_deportista_posiciones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR EXISTS (SELECT 1 FROM equipo_deportistas ed WHERE ed.id = equipo_deportista_id AND (select puede_editar_plantilla(ed.equipo_id))))
  WITH CHECK ((select app_es_sistema()) OR EXISTS (SELECT 1 FROM equipo_deportistas ed WHERE ed.id = equipo_deportista_id AND (select puede_editar_plantilla(ed.equipo_id))));

-- Asistencias
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."asistencias_evento";

CREATE POLICY "Ver asistencias propias, de su equipo o de su club" ON "public"."asistencias_evento" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select persona_propia_o_a_cargo(deportista_id)) OR (select entrena_evento(evento_id))
         OR ((select puede_gestionar_personas()) AND (select persona_es_de_mi_club(deportista_id))));
CREATE POLICY "Responder la asistencia propia o de un hijo" ON "public"."asistencias_evento" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select persona_propia_o_a_cargo(deportista_id)));
CREATE POLICY "Cambiar la respuesta propia o de un hijo" ON "public"."asistencias_evento" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select persona_propia_o_a_cargo(deportista_id)))
  WITH CHECK ((select app_es_sistema()) OR (select persona_propia_o_a_cargo(deportista_id)));
CREATE POLICY "El entrenador del equipo retira asistencias" ON "public"."asistencias_evento" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select entrena_evento(evento_id)));

-- Convocatorias
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."convocatorias_partido";

CREATE POLICY "Ver las convocatorias del club" ON "public"."convocatorias_partido" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR club_id = (select app_club_id()));
CREATE POLICY "El entrenador del equipo convoca" ON "public"."convocatorias_partido" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select entrena_partido(partido_id)));
CREATE POLICY "El entrenador del equipo desconvoca" ON "public"."convocatorias_partido" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select entrena_partido(partido_id)));

-- Destinatarios de los mensajes: qué equipo tiene qué mensaje no es un dato
-- personal; lo ve el club entero (el entrenador cuenta los destinatarios de
-- un comunicado compartido con equipos que no son suyos).
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."mensajes_equipo_destinatarios";

CREATE POLICY "Ver los destinatarios del club" ON "public"."mensajes_equipo_destinatarios" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select equipo_es_de_mi_club(equipo_id)));
CREATE POLICY "El entrenador del equipo publica" ON "public"."mensajes_equipo_destinatarios" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select entrena_equipo(equipo_id)));
CREATE POLICY "El entrenador del equipo retira" ON "public"."mensajes_equipo_destinatarios" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select entrena_equipo(equipo_id)));

-- Mensajes
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."mensajes_equipo";

CREATE POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR entrenador_id = (select app_current_user_id())
         OR EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d
                     WHERE d.mensaje_id = id AND ((select entrena_equipo(d.equipo_id)) OR (select pertenece_a_equipo(d.equipo_id)))));
CREATE POLICY "Un entrenador publica sus mensajes" ON "public"."mensajes_equipo" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema())
              OR (entrenador_id = (select app_current_user_id())
                  AND (select usuario_activo_con_rol(app_current_user_id(), ARRAY['entrenador'::text]))));
CREATE POLICY "Un entrenador de sus equipos edita el mensaje" ON "public"."mensajes_equipo" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR entrenador_id = (select app_current_user_id())
         OR EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d WHERE d.mensaje_id = id AND (select entrena_equipo(d.equipo_id))))
  WITH CHECK ((select app_es_sistema()) OR entrenador_id = (select app_current_user_id())
         OR EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d WHERE d.mensaje_id = id AND (select entrena_equipo(d.equipo_id))));
-- Al sustituir un comunicado, el entrenador borra el anterior en cuanto se
-- queda sin equipos destinatarios (aunque lo publicara otro entrenador).
CREATE POLICY "Un entrenador borra mensajes propios o sin destino" ON "public"."mensajes_equipo" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR entrenador_id = (select app_current_user_id())
         OR ((select usuario_activo_con_rol(app_current_user_id(), ARRAY['entrenador'::text]))
             AND NOT EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d WHERE d.mensaje_id = id)));

-- Lecturas
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."mensajes_equipo_lecturas";

CREATE POLICY "Cada usuario ve sus lecturas" ON "public"."mensajes_equipo_lecturas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR usuario_id = (select app_current_user_id()));
CREATE POLICY "Cada usuario marca sus lecturas" ON "public"."mensajes_equipo_lecturas" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR usuario_id = (select app_current_user_id()));


-- Down Migration

DROP POLICY "Cada usuario marca sus lecturas" ON "public"."mensajes_equipo_lecturas";
DROP POLICY "Cada usuario ve sus lecturas" ON "public"."mensajes_equipo_lecturas";
DROP POLICY "Un entrenador borra mensajes propios o sin destino" ON "public"."mensajes_equipo";
DROP POLICY "Un entrenador de sus equipos edita el mensaje" ON "public"."mensajes_equipo";
DROP POLICY "Un entrenador publica sus mensajes" ON "public"."mensajes_equipo";
DROP POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo";
DROP POLICY "El entrenador del equipo retira" ON "public"."mensajes_equipo_destinatarios";
DROP POLICY "El entrenador del equipo publica" ON "public"."mensajes_equipo_destinatarios";
DROP POLICY "Ver los destinatarios del club" ON "public"."mensajes_equipo_destinatarios";
DROP POLICY "El entrenador del equipo desconvoca" ON "public"."convocatorias_partido";
DROP POLICY "El entrenador del equipo convoca" ON "public"."convocatorias_partido";
DROP POLICY "Ver las convocatorias del club" ON "public"."convocatorias_partido";
DROP POLICY "El entrenador del equipo retira asistencias" ON "public"."asistencias_evento";
DROP POLICY "Cambiar la respuesta propia o de un hijo" ON "public"."asistencias_evento";
DROP POLICY "Responder la asistencia propia o de un hijo" ON "public"."asistencias_evento";
DROP POLICY "Ver asistencias propias, de su equipo o de su club" ON "public"."asistencias_evento";
DROP POLICY "Gestion deportiva o de personas edita posiciones" ON "public"."equipo_deportista_posiciones";
DROP POLICY "Ver las posiciones de las plantillas visibles" ON "public"."equipo_deportista_posiciones";
DROP POLICY "Gestion deportiva o de personas edita plantillas" ON "public"."equipo_deportistas";
DROP POLICY "Ver las plantillas del club" ON "public"."equipo_deportistas";

CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."asistencias_evento" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."convocatorias_partido" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."equipo_deportista_posiciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."equipo_deportistas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."mensajes_equipo" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."mensajes_equipo_destinatarios" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."mensajes_equipo_lecturas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Lectura para autenticados" ON "public"."equipo_deportista_posiciones" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."equipo_deportistas" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Solo admin gestiona equipo_deportista_posiciones" ON "public"."equipo_deportista_posiciones" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo admin gestiona equipo_deportistas" ON "public"."equipo_deportistas" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());

DROP FUNCTION IF EXISTS "public"."puede_editar_plantilla"("p_equipo_id" "uuid");
DROP FUNCTION IF EXISTS "public"."pertenece_a_equipo"("p_equipo_id" "uuid");
DROP FUNCTION IF EXISTS "public"."persona_propia_o_a_cargo"("p_persona_id" "uuid");
DROP FUNCTION IF EXISTS "public"."entrena_partido"("p_partido_id" "uuid");
DROP FUNCTION IF EXISTS "public"."entrena_evento"("p_evento_id" "uuid");
DROP FUNCTION IF EXISTS "public"."entrena_equipo"("p_equipo_id" "uuid");
DROP FUNCTION IF EXISTS "public"."equipo_es_de_mi_club"("p_equipo_id" "uuid");
