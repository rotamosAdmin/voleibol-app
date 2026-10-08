-- Up Migration

-- Techdebt #656 (auditoría de seguridad #650): defensa en profundidad para
-- no depender de que la Data API (PostgREST) siga desactivada en el panel de
-- Producción. La app conecta con `app_voleibol` (feature #583) y los tests
-- siembran con `service_role`: ninguno de los dos se toca. `anon` y
-- `authenticated` (los roles de PostgREST) se quedan sin ningún privilegio
-- en `public`, salvo `USAGE` del esquema.

-- 1. Tablas y secuencias: fuera el GRANT ALL heredado del baseline (en
-- `sesiones`, el UPDATE por columnas cae con el REVOKE de la tabla).
REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "anon", "authenticated";
REVOKE ALL ON ALL SEQUENCES IN SCHEMA "public" FROM "anon", "authenticated";

-- 2. Funciones: las 6 que conservaban EXECUTE para anon/authenticated
-- (`app_current_user_id`, `es_admin`, `puede_gestionar_personas`,
-- `puede_reportar_incidencia`, `crear_operacion_para_incidencia`,
-- `borrar_operacion_de_incidencia`). La "segunda trampa" de
-- docs/DATABASE.md deja de aplicar: tras el paso 4 ninguna política se
-- evalúa como anon/authenticated, y sin privilegio sobre la tabla PostgREST
-- ni llega a evaluarlas. `app_current_user_id` era la única sin
-- `REVOKE ... FROM PUBLIC` (todo rol es miembro de PUBLIC).
REVOKE ALL ON ALL ROUTINES IN SCHEMA "public" FROM "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."app_current_user_id"() FROM PUBLIC;

-- 3. Privilegios por defecto: cada tabla, función o secuencia nueva de una
-- migración (las crea `postgres`) nacía con GRANT ALL para anon/authenticated.
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON TABLES FROM "anon", "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON SEQUENCES FROM "anon", "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" REVOKE ALL ON FUNCTIONS FROM "anon", "authenticated";

-- 4. Políticas sin destinatario (se aplicaban a PUBLIC, anon/authenticated
-- incluidos): pasan a `app_voleibol`. Sin cambio para la app: todas estas
-- tablas tienen además la política permisiva de la #583, que se suma (OR).
ALTER POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones" TO "app_voleibol";
ALTER POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias" TO "app_voleibol";
ALTER POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."operaciones" TO "app_voleibol";
ALTER POLICY "El sistema genera alertas" ON "public"."operaciones" TO "app_voleibol";
ALTER POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos" TO "app_voleibol";
ALTER POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones" TO "app_voleibol";
ALTER POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos" TO "app_voleibol";
ALTER POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."canchas" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."clubes" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."equipo_deportista_posiciones" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."equipo_deportistas" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."equipos" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."horarios_planificados" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."pabellones" TO "app_voleibol";
ALTER POLICY "Lectura para autenticados" ON "public"."temporadas" TO "app_voleibol";
ALTER POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones" TO "app_voleibol";
ALTER POLICY "Solo admin actualiza o resuelve incidencias" ON "public"."incidencias" TO "app_voleibol";
ALTER POLICY "Solo admin actualiza o resuelve operaciones" ON "public"."operaciones" TO "app_voleibol";
ALTER POLICY "Solo admin borra partidos" ON "public"."partidos" TO "app_voleibol";
ALTER POLICY "Solo admin borra sesiones" ON "public"."sesiones" TO "app_voleibol";
ALTER POLICY "Solo admin crea o borra partidos" ON "public"."partidos" TO "app_voleibol";
ALTER POLICY "Solo admin crea tareas" ON "public"."operaciones" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona canchas" ON "public"."canchas" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona clubes" ON "public"."clubes" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona equipo_deportista_posiciones" ON "public"."equipo_deportista_posiciones" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona equipo_deportistas" ON "public"."equipo_deportistas" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona equipos" ON "public"."equipos" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona horarios" ON "public"."horarios_planificados" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona pabellones" ON "public"."pabellones" TO "app_voleibol";
ALTER POLICY "Solo admin gestiona temporadas" ON "public"."temporadas" TO "app_voleibol";
ALTER POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones" TO "app_voleibol";
ALTER POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones" TO "app_voleibol";
ALTER POLICY "Solo admin ve el historial de intentos de acceso bloqueado" ON "public"."historial_intentos_acceso_bloqueado" TO "app_voleibol";
ALTER POLICY "Solo admin ve el historial de reasignaciones" ON "public"."historial_reasignaciones" TO "app_voleibol";
ALTER POLICY "Solo admin ve el historial de responsables de operaciones" ON "public"."historial_operaciones_responsable" TO "app_voleibol";
ALTER POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones" TO "app_voleibol";
ALTER POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias" TO "app_voleibol";
ALTER POLICY "Ver operaciones propias o todas si admin" ON "public"."operaciones" TO "app_voleibol";

-- Down Migration

ALTER POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones" TO PUBLIC;
ALTER POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias" TO PUBLIC;
ALTER POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."operaciones" TO PUBLIC;
ALTER POLICY "El sistema genera alertas" ON "public"."operaciones" TO PUBLIC;
ALTER POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos" TO PUBLIC;
ALTER POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones" TO PUBLIC;
ALTER POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos" TO PUBLIC;
ALTER POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."canchas" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."clubes" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."equipo_deportista_posiciones" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."equipo_deportistas" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."equipos" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."horarios_planificados" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."pabellones" TO PUBLIC;
ALTER POLICY "Lectura para autenticados" ON "public"."temporadas" TO PUBLIC;
ALTER POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones" TO PUBLIC;
ALTER POLICY "Solo admin actualiza o resuelve incidencias" ON "public"."incidencias" TO PUBLIC;
ALTER POLICY "Solo admin actualiza o resuelve operaciones" ON "public"."operaciones" TO PUBLIC;
ALTER POLICY "Solo admin borra partidos" ON "public"."partidos" TO PUBLIC;
ALTER POLICY "Solo admin borra sesiones" ON "public"."sesiones" TO PUBLIC;
ALTER POLICY "Solo admin crea o borra partidos" ON "public"."partidos" TO PUBLIC;
ALTER POLICY "Solo admin crea tareas" ON "public"."operaciones" TO PUBLIC;
ALTER POLICY "Solo admin gestiona canchas" ON "public"."canchas" TO PUBLIC;
ALTER POLICY "Solo admin gestiona clubes" ON "public"."clubes" TO PUBLIC;
ALTER POLICY "Solo admin gestiona equipo_deportista_posiciones" ON "public"."equipo_deportista_posiciones" TO PUBLIC;
ALTER POLICY "Solo admin gestiona equipo_deportistas" ON "public"."equipo_deportistas" TO PUBLIC;
ALTER POLICY "Solo admin gestiona equipos" ON "public"."equipos" TO PUBLIC;
ALTER POLICY "Solo admin gestiona horarios" ON "public"."horarios_planificados" TO PUBLIC;
ALTER POLICY "Solo admin gestiona pabellones" ON "public"."pabellones" TO PUBLIC;
ALTER POLICY "Solo admin gestiona temporadas" ON "public"."temporadas" TO PUBLIC;
ALTER POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones" TO PUBLIC;
ALTER POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones" TO PUBLIC;
ALTER POLICY "Solo admin ve el historial de intentos de acceso bloqueado" ON "public"."historial_intentos_acceso_bloqueado" TO PUBLIC;
ALTER POLICY "Solo admin ve el historial de reasignaciones" ON "public"."historial_reasignaciones" TO PUBLIC;
ALTER POLICY "Solo admin ve el historial de responsables de operaciones" ON "public"."historial_operaciones_responsable" TO PUBLIC;
ALTER POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones" TO PUBLIC;
ALTER POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias" TO PUBLIC;
ALTER POLICY "Ver operaciones propias o todas si admin" ON "public"."operaciones" TO PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon", "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon", "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon", "authenticated";

GRANT ALL ON FUNCTION "public"."app_current_user_id"() TO PUBLIC, "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."es_admin"() TO "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."puede_gestionar_personas"() TO "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."puede_reportar_incidencia"(uuid, uuid) TO "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."crear_operacion_para_incidencia"() TO "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."borrar_operacion_de_incidencia"() TO "anon", "authenticated";

GRANT ALL ON ALL SEQUENCES IN SCHEMA "public" TO "anon", "authenticated";
GRANT ALL ON ALL TABLES IN SCHEMA "public" TO "anon", "authenticated";
-- Excepciones que ya existían antes de esta migración.
REVOKE ALL ON TABLE "public"."auditoria_datos_personales" FROM "anon", "authenticated";
REVOKE ALL ON TABLE "public"."datos_bloqueados_persona" FROM "anon", "authenticated";
REVOKE UPDATE ON TABLE "public"."sesiones" FROM "anon", "authenticated";
GRANT UPDATE ("balones_recibidos", "balones_perdidos", "estado", "balones_recibidos_confirmado", "nota_horario_real")
  ON TABLE "public"."sesiones" TO "anon", "authenticated";
