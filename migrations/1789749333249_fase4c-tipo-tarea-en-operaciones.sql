-- Up Migration

-- Issue #334 (Fase 4 del análisis #239, desglosada en el análisis #290):
-- primer tipo de "operaciones" además de incidencia. La tabla y sus
-- columnas ya existen desde la #331 (issue #333 ya lee/filtra/reasigna
-- filas tipo='tarea' sin necesitar cambios de esquema) — lo único que
-- faltaba para poder insertar una de verdad era su propia policy de
-- INSERT, tal y como ya preveía el comentario de la #331
-- (docs/DATABASE.md, sección Seguridad: "cuando tarea/alerta/solicitud
-- tengan código propio que inserte, necesitarán su propia policy de
-- inserción — no ampliar esta"). admin-only (no "cualquier autenticado"
-- como incidencia, que la reporta cualquiera): una tarea la da de alta un
-- administrador desde app/admin/operaciones/actions.ts (crearTarea()).
CREATE POLICY "Solo admin crea tareas" ON "public"."operaciones" FOR INSERT WITH CHECK ((("public"."es_admin"()) AND ("creador_id" = "public"."app_current_user_id"()) AND ("tipo" = 'tarea'::"text")));

-- "prioridad" seguía sin catálogo cerrado (comentario de la #331: "lo
-- decidirá la issue que la consuma por primera vez") porque ningún
-- escritor real le había puesto valor todavía — crear_operacion_para_incidencia()
-- nunca la rellena. crearTarea() es la primera vía que escribe un valor de
-- verdad, así que fija aquí el mismo catálogo que ya usaba en la práctica
-- tonoPrioridad() en OperacionesExplorer.tsx (alta/media, resto neutral) y
-- el propio issue #334 ("Prioridad: Alta"), con el mismo patrón de CHECK
-- que ya tienen tipo/estado/area_responsable en esta tabla.
ALTER TABLE "public"."operaciones"
    ADD CONSTRAINT "operaciones_prioridad_check" CHECK (("prioridad" IS NULL) OR ("prioridad" = ANY (ARRAY['Alta'::"text", 'Media'::"text", 'Baja'::"text"])));

-- Down Migration

ALTER TABLE "public"."operaciones" DROP CONSTRAINT "operaciones_prioridad_check";

DROP POLICY "Solo admin crea tareas" ON "public"."operaciones";
