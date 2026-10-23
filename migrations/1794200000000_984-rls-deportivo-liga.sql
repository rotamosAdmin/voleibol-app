-- Up Migration

-- Techdebt #984 (fase 4 de #892): RLS real en lo deportivo y en las ligas.
-- Sustituye la política permisiva "Acceso de la aplicación (RLS real
-- pendiente)" y las que quedaban anuladas por ella en sesiones, partidos y
-- horarios (solo el entrenador asignado o el admin: habrían dejado fuera a
-- dirección técnica, a los calendarios de deportistas y familias, a la
-- sesión fusionada de otro equipo y al cierre del pabellón).
--
-- - Lectura: cualquier usuario del club (calendarios, resultados y ligas,
--   sin datos personales).
-- - Eventos, horarios, canchas de los partidos y partidos de competición:
--   los escribe la gestión deportiva (o la sincronización, por el camino de
--   sistema). Una ocurrencia de horario la materializa también el personal
--   o un miembro del equipo (al responder la asistencia), que retira así su
--   cancelación pendiente.
-- - Sesiones y partidos: los crea y borra la gestión deportiva; los lleva el
--   personal del club (es_personal_del_club()); qué entrenador puede hacer
--   qué en cada uno lo comprueba el código (puedeEditarSesion, los
--   entrenadores del partido…).
-- - Ligas: el organizador (puede_gestionar_deportivo()); el resultado, los
--   puntos y las correcciones de un partido, también el árbitro asignado
--   (arbitra_partido_liga(), mismo criterio que usuarioArbitraPartido).
--
-- Todas aceptan además el camino de sistema.

CREATE OR REPLACE FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
      from liga_partidos lpa
      join liga_arbitros_asignaciones asg on asg.edicion_id = lpa.edicion_id
      join usuarios usr on usr.persona_id = asg.persona_id
     where lpa.id = p_partido_id
       and usr.id = app_current_user_id()
       and ((asg.jornada_id is null and asg.partido_id is null) or asg.jornada_id = lpa.jornada_id or asg.partido_id = lpa.id)
  )
$$;

ALTER FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."arbitra_partido_liga"("p_partido_id" "uuid") TO "app_voleibol";


DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."evento_canchas";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."eventos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."horarios_ocurrencias_canceladas";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."horarios_planificados";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_arbitros_asignaciones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_clubes";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_ediciones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_jornada_equipos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_jornadas";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_pabellones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_participantes";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos_correcciones";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos_puntos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_sorteos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."partidos";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."partidos_competicion";
DROP POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."sesiones";
DROP POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones";
DROP POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos";
DROP POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos";
DROP POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones";
DROP POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas";
DROP POLICY "Lectura para autenticados" ON "public"."horarios_planificados";
DROP POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones";
DROP POLICY "Solo admin borra partidos" ON "public"."partidos";
DROP POLICY "Solo admin borra sesiones" ON "public"."sesiones";
DROP POLICY "Solo admin crea o borra partidos" ON "public"."partidos";
DROP POLICY "Solo admin gestiona horarios" ON "public"."horarios_planificados";
DROP POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones";

CREATE POLICY "Lectura para los usuarios del club" ON "public"."eventos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "Se materializan las ocurrencias de horario" ON "public"."eventos" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (horario_planificado_id IS NOT NULL AND ((select es_personal_del_club()) OR (select pertenece_a_equipo(equipo_id)))));
CREATE POLICY "La gestion deportiva modifica eventos" ON "public"."eventos" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "La gestion deportiva borra eventos" ON "public"."eventos" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."evento_canchas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."evento_canchas" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."partidos_competicion" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."partidos_competicion" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."horarios_planificados" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva escribe" ON "public"."horarios_planificados" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."sesiones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "Se crean sesiones o se materializan" ON "public"."sesiones" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select es_personal_del_club()) OR EXISTS (SELECT 1 FROM eventos e WHERE e.id = evento_id AND e.horario_planificado_id IS NOT NULL AND (select pertenece_a_equipo(e.equipo_id))));
CREATE POLICY "El personal del club lleva las sesiones" ON "public"."sesiones" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_personal_del_club()))
  WITH CHECK ((select app_es_sistema()) OR (select es_personal_del_club()));
CREATE POLICY "La gestion deportiva borra sesiones" ON "public"."sesiones" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."partidos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva crea partidos" ON "public"."partidos" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "El personal del club lleva los partidos" ON "public"."partidos" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_personal_del_club()))
  WITH CHECK ((select app_es_sistema()) OR (select es_personal_del_club()));
CREATE POLICY "La gestion deportiva borra partidos" ON "public"."partidos" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."horarios_ocurrencias_canceladas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "La gestion deportiva cancela ocurrencias" ON "public"."horarios_ocurrencias_canceladas" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "La gestion deportiva cambia la cancelacion" ON "public"."horarios_ocurrencias_canceladas" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Se retira la cancelacion al materializar" ON "public"."horarios_ocurrencias_canceladas" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select es_personal_del_club()) OR EXISTS (SELECT 1 FROM horarios_planificados h WHERE h.id = horario_planificado_id AND (select pertenece_a_equipo(h.equipo_id))));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_arbitros_asignaciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_arbitros_asignaciones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_clubes" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_clubes" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_ediciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_ediciones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_jornada_equipos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_jornada_equipos" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_jornadas" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_jornadas" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_pabellones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_pabellones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_participantes" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_participantes" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador crea partidos de liga" ON "public"."liga_partidos" FOR INSERT TO "app_voleibol"
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "El organizador o su arbitro lleva el partido" ON "public"."liga_partidos" FOR UPDATE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select arbitra_partido_liga(id)))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select arbitra_partido_liga(id)));
CREATE POLICY "El organizador borra partidos de liga" ON "public"."liga_partidos" FOR DELETE TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_correcciones" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_correcciones" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select arbitra_partido_liga(partido_id)))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select arbitra_partido_liga(partido_id)));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_puntos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_puntos" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select arbitra_partido_liga(partido_id)))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()) OR (select arbitra_partido_liga(partido_id)));
CREATE POLICY "Lectura para los usuarios del club" ON "public"."liga_sorteos" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select app_club_id()) IS NOT NULL);
CREATE POLICY "El organizador de la liga escribe" ON "public"."liga_sorteos" TO "app_voleibol"
  USING ((select app_es_sistema()) OR (select puede_gestionar_deportivo()))
  WITH CHECK ((select app_es_sistema()) OR (select puede_gestionar_deportivo()));


-- Down Migration

DROP POLICY "Lectura para los usuarios del club" ON "public"."eventos";
DROP POLICY "Se materializan las ocurrencias de horario" ON "public"."eventos";
DROP POLICY "La gestion deportiva modifica eventos" ON "public"."eventos";
DROP POLICY "La gestion deportiva borra eventos" ON "public"."eventos";
DROP POLICY "Lectura para los usuarios del club" ON "public"."evento_canchas";
DROP POLICY "La gestion deportiva escribe" ON "public"."evento_canchas";
DROP POLICY "Lectura para los usuarios del club" ON "public"."partidos_competicion";
DROP POLICY "La gestion deportiva escribe" ON "public"."partidos_competicion";
DROP POLICY "Lectura para los usuarios del club" ON "public"."horarios_planificados";
DROP POLICY "La gestion deportiva escribe" ON "public"."horarios_planificados";
DROP POLICY "Lectura para los usuarios del club" ON "public"."sesiones";
DROP POLICY "Se crean sesiones o se materializan" ON "public"."sesiones";
DROP POLICY "El personal del club lleva las sesiones" ON "public"."sesiones";
DROP POLICY "La gestion deportiva borra sesiones" ON "public"."sesiones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."partidos";
DROP POLICY "La gestion deportiva crea partidos" ON "public"."partidos";
DROP POLICY "El personal del club lleva los partidos" ON "public"."partidos";
DROP POLICY "La gestion deportiva borra partidos" ON "public"."partidos";
DROP POLICY "Lectura para los usuarios del club" ON "public"."horarios_ocurrencias_canceladas";
DROP POLICY "La gestion deportiva cancela ocurrencias" ON "public"."horarios_ocurrencias_canceladas";
DROP POLICY "La gestion deportiva cambia la cancelacion" ON "public"."horarios_ocurrencias_canceladas";
DROP POLICY "Se retira la cancelacion al materializar" ON "public"."horarios_ocurrencias_canceladas";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_arbitros_asignaciones";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_arbitros_asignaciones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_clubes";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_clubes";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_ediciones";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_ediciones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_jornada_equipos";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_jornada_equipos";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_jornadas";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_jornadas";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_pabellones";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_pabellones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_participantes";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_participantes";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos";
DROP POLICY "El organizador crea partidos de liga" ON "public"."liga_partidos";
DROP POLICY "El organizador o su arbitro lleva el partido" ON "public"."liga_partidos";
DROP POLICY "El organizador borra partidos de liga" ON "public"."liga_partidos";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_correcciones";
DROP POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_correcciones";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_partidos_puntos";
DROP POLICY "El organizador o el arbitro del partido escribe" ON "public"."liga_partidos_puntos";
DROP POLICY "Lectura para los usuarios del club" ON "public"."liga_sorteos";
DROP POLICY "El organizador de la liga escribe" ON "public"."liga_sorteos";

CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."evento_canchas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."eventos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."horarios_ocurrencias_canceladas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."horarios_planificados" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_arbitros_asignaciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_clubes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_ediciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_jornada_equipos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_jornadas" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_pabellones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_participantes" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos_correcciones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_partidos_puntos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."liga_sorteos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."partidos" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."partidos_competicion" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."sesiones" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones" FOR INSERT TO "app_voleibol" WITH CHECK (("public"."es_admin"() OR ("entrenador_asignado_id" = "public"."app_current_user_id"())));
CREATE POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos" FOR UPDATE TO "app_voleibol" USING ((("entrenador_id" = "public"."app_current_user_id"()) OR ("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));
CREATE POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos" FOR SELECT TO "app_voleibol" USING ((("entrenador_id" = "public"."app_current_user_id"()) OR ("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));
CREATE POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones" FOR SELECT TO "app_voleibol" USING ((("entrenador_asignado_id" = "public"."app_current_user_id"()) OR ("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));
CREATE POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Lectura para autenticados" ON "public"."horarios_planificados" FOR SELECT TO "app_voleibol" USING (("public"."app_current_user_id"() IS NOT NULL));
CREATE POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones" FOR SELECT TO "app_voleibol" USING ((EXISTS ( SELECT 1
   FROM ("public"."eventos" "e"
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id")))
  WHERE (("e"."id" = "sesiones"."evento_id") AND ("eq"."entrenador_secundario_id" = "public"."app_current_user_id"())))));
CREATE POLICY "Solo admin borra partidos" ON "public"."partidos" FOR DELETE TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin borra sesiones" ON "public"."sesiones" FOR DELETE TO "app_voleibol" USING ("public"."es_admin"());
CREATE POLICY "Solo admin crea o borra partidos" ON "public"."partidos" FOR INSERT TO "app_voleibol" WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo admin gestiona horarios" ON "public"."horarios_planificados" TO "app_voleibol" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones" FOR UPDATE TO "app_voleibol" USING ((("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"())) WITH CHECK ((("entrenador_real_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

DROP FUNCTION IF EXISTS "public"."arbitra_partido_liga"("p_partido_id" "uuid");
