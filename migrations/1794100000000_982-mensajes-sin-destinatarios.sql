-- Up Migration

-- Techdebt #982 (corrección): un entrenador que sustituye el comunicado de
-- otro entrenador borra el anterior en cuanto se queda sin equipos
-- destinatarios (guardarMensajeEquipo). La política de DELETE ya lo
-- permitía, pero un DELETE con WHERE solo alcanza las filas que deja ver la
-- de SELECT, y ese mensaje ya no lo veía nadie salvo su autor: se quedaba
-- huérfano. Los entrenadores ven también los mensajes sin destinatarios.

DROP POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo";

CREATE POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR entrenador_id = (select app_current_user_id())
         OR EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d
                     WHERE d.mensaje_id = id AND ((select entrena_equipo(d.equipo_id)) OR (select pertenece_a_equipo(d.equipo_id))))
         OR ((select usuario_activo_con_rol(app_current_user_id(), ARRAY['entrenador'::text]))
             AND NOT EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d WHERE d.mensaje_id = id)));


-- Down Migration

DROP POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo";

CREATE POLICY "Ver los mensajes propios o de sus equipos" ON "public"."mensajes_equipo" FOR SELECT TO "app_voleibol"
  USING ((select app_es_sistema()) OR entrenador_id = (select app_current_user_id())
         OR EXISTS (SELECT 1 FROM mensajes_equipo_destinatarios d
                     WHERE d.mensaje_id = id AND ((select entrena_equipo(d.equipo_id)) OR (select pertenece_a_equipo(d.equipo_id)))));
