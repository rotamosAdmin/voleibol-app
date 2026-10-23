-- Up Migration

-- Techdebt #914: una regla de conservación para cada tabla que crece
-- (compliance/09-politica-conservacion.md), aplicada por la purga diaria, y
-- la medición del almacenamiento en Ajustes › Administración.

-- 1. Resumen por temporada de las operaciones resueltas cuyo detalle borra
--    la purga. Solo lo escribe `purgar_datos_vencidos()`; una fila acumula
--    las operaciones resumidas en distintas purgas (las que se resuelven
--    tarde se suman después). El tiempo medio de resolución es
--    `segundos_resolucion / resueltas`. Sin temporada que la contenga
--    (anterior a la primera), `temporada_id` queda NULL.
CREATE TABLE IF NOT EXISTS "public"."operaciones_resumen_temporada" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "temporada_id" "uuid",
    "tipo" "text" NOT NULL,
    "area_responsable" "text" NOT NULL,
    "pabellon_id" "uuid",
    "cancha_id" "uuid",
    "resueltas" integer NOT NULL,
    "segundos_resolucion" bigint NOT NULL,
    "balones_faltantes" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "operaciones_resumen_temporada_resueltas_check" CHECK (("resueltas" > 0)),
    CONSTRAINT "operaciones_resumen_temporada_segundos_resolucion_check" CHECK (("segundos_resolucion" >= 0)),
    CONSTRAINT "operaciones_resumen_temporada_balones_faltantes_check" CHECK (("balones_faltantes" >= 0)),
    CONSTRAINT "operaciones_resumen_temporada_tipo_check" CHECK (("tipo" = ANY (ARRAY['incidencia'::"text", 'tarea'::"text", 'solicitud'::"text"])))
);

ALTER TABLE "public"."operaciones_resumen_temporada" OWNER TO "postgres";

ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_pkey" PRIMARY KEY ("id");

-- Una fila por combinación; los NULL (sin temporada, pabellón o cancha) cuentan como iguales.
ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_clave" UNIQUE NULLS NOT DISTINCT ("temporada_id", "tipo", "area_responsable", "pabellon_id", "cancha_id");

ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_temporada_id_fkey" FOREIGN KEY ("temporada_id") REFERENCES "public"."temporadas"("id") ON DELETE CASCADE;
ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE SET NULL;
ALTER TABLE ONLY "public"."operaciones_resumen_temporada"
    ADD CONSTRAINT "operaciones_resumen_temporada_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE SET NULL;

-- `temporada_id` ya encabeza la restricción única.
CREATE INDEX "idx_operaciones_resumen_temporada_pabellon_id" ON "public"."operaciones_resumen_temporada" USING "btree" ("pabellon_id") WHERE ("pabellon_id" IS NOT NULL);
CREATE INDEX "idx_operaciones_resumen_temporada_cancha_id" ON "public"."operaciones_resumen_temporada" USING "btree" ("cancha_id") WHERE ("cancha_id" IS NOT NULL);

CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."operaciones_resumen_temporada" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');

ALTER TABLE "public"."operaciones_resumen_temporada" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Quien entra en Operaciones ve el resumen" ON "public"."operaciones_resumen_temporada" FOR SELECT TO "app_voleibol"
  USING ((( SELECT "public"."app_es_sistema"() AS "app_es_sistema") OR ( SELECT "public"."puede_acceder_operaciones"() AS "puede_acceder_operaciones")));
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."operaciones_resumen_temporada" TO "authenticated", "anon" USING (false);

REVOKE ALL ON TABLE "public"."operaciones_resumen_temporada" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."operaciones_resumen_temporada" TO "service_role";
GRANT SELECT ON TABLE "public"."operaciones_resumen_temporada" TO "app_voleibol";

-- 2. La purga, con las reglas nuevas de compliance/09.
CREATE OR REPLACE FUNCTION "public"."purgar_datos_vencidos"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_hoy date := fecha_hoy_club();
  v_limite_fecha date;
  v_limite_temporadas timestamptz;
  v_resultado jsonb := '{}'::jsonb;
  v_n integer;
  v_suprimidas integer := 0;
  v_no_suprimidas integer := 0;
  v_persona_id uuid;
BEGIN
  IF NOT app_es_sistema() THEN
    RAISE EXCEPTION 'La purga solo la ejecuta un proceso de sistema';
  END IF;

  -- Bloqueo vencido: copia entera fuera; antes, los acuses (3 años).
  DELETE FROM datos_bloqueados_persona WHERE purgar_desde <= v_hoy;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('copias_bloqueadas', v_n);

  UPDATE datos_bloqueados_persona SET datos = datos - 'acuses'
   WHERE purgar_acuses_desde <= v_hoy AND datos ? 'acuses';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses_de_copias', v_n);

  -- Bajas de hace 5 años o más: se suprimen sin copia (el bloqueo ya ha
  -- vencido). Una que no se pueda suprimir (p. ej. único tutor de una
  -- familia con hijos en activo) se salta y se cuenta, sin parar la purga.
  FOR v_persona_id IN
    SELECT id FROM personas
     WHERE suprimida_en IS NULL AND fecha_baja IS NOT NULL
       AND fecha_baja <= (v_hoy - interval '5 years')::date
  LOOP
    BEGIN
      PERFORM suprimir_persona(v_persona_id, false);
      v_suprimidas := v_suprimidas + 1;
    EXCEPTION WHEN raise_exception THEN
      v_no_suprimidas := v_no_suprimidas + 1;
    END;
  END LOOP;
  v_resultado := v_resultado || jsonb_build_object('personas_suprimidas', v_suprimidas, 'personas_no_suprimibles', v_no_suprimidas);

  -- Acuses de personas de baja hace 3 años o más.
  DELETE FROM aceptaciones_textos_legales a
   USING personas p
   WHERE p.fecha_baja IS NOT NULL
     AND p.fecha_baja <= (v_hoy - interval '3 years')::date
     AND (a.en_nombre_de_persona_id = p.id
          OR a.usuario_id IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p.id));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses', v_n);

  DELETE FROM tokens_credencial WHERE coalesce(usado_en, expira_en) < now() - interval '30 days';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('tokens', v_n);

  DELETE FROM sesiones_autenticacion WHERE expira_en < now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('sesiones', v_n);

  DELETE FROM historial_intentos_acceso_bloqueado WHERE fecha_hora < now() - interval '1 year';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('intentos_acceso_bloqueado', v_n);

  DELETE FROM auditoria_datos_personales WHERE creado_en < now() - interval '3 years';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('auditoria', v_n);

  SELECT max(t.fecha_inicio)
    INTO v_limite_fecha
    FROM temporadas t
   WHERE t.cerrada AND t.club_id = club_unico_id();
  v_limite_temporadas := v_limite_fecha::timestamp AT TIME ZONE zona_horaria_club();

  -- Alertas automáticas resueltas hace más de 3 meses, sin resumen. Se
  -- quedan las que volverían a saltar al borrarlas, porque cada detector
  -- mira si ya hubo una (abierta o resuelta): la de una invitación que sigue
  -- sin aceptarse y, hasta el plazo de las temporadas, las de un partido.
  DELETE FROM operaciones o
   WHERE o.tipo = 'alerta' AND o.estado = 'resuelta'
     AND coalesce(o.resuelta_en, o.fecha_hora) < now() - interval '3 months'
     AND (o.partido_id IS NULL OR coalesce(o.resuelta_en, o.fecha_hora) < v_limite_temporadas)
     AND NOT EXISTS (
       SELECT 1 FROM usuarios u JOIN personas p ON p.id = u.persona_id
        WHERE u.persona_id = o.persona_id AND u.activo AND u.ultimo_login_en IS NULL AND p.fecha_baja IS NULL
     );
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('alertas', v_n);

  IF v_limite_temporadas IS NOT NULL THEN
    UPDATE asistencias_evento ae SET motivo = NULL
      FROM eventos e
     WHERE e.id = ae.evento_id AND ae.motivo IS NOT NULL AND e.fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('motivos_asistencia', v_n);

    -- Destinatarios y lecturas caen en cascada.
    DELETE FROM mensajes_equipo WHERE publicado_en < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('mensajes', v_n);

    -- Operaciones resueltas (salvo alertas): se resumen por temporada y se
    -- borra el detalle; sus incidencias y su historial de responsables caen
    -- en cascada. Una incidencia con la foto aún en Storage espera a la
    -- purga siguiente (las fotos se borran después de esta función).
    WITH borrables AS (
      SELECT o.id, o.tipo, o.area_responsable,
             coalesce(pabellon_efectivo(o.cancha_id, o.pabellon_id), sd.pabellon_id, pd.pabellon_id) AS pabellon_id,
             coalesce(o.cancha_id, sd.cancha_id, pd.cancha_id) AS cancha_id,
             (SELECT t.id FROM temporadas t
               WHERE t.club_id = club_unico_id()
                 AND t.fecha_inicio <= (o.fecha_hora AT TIME ZONE zona_horaria_club())::date
               ORDER BY t.fecha_inicio DESC LIMIT 1) AS temporada_id,
             greatest(extract(epoch FROM coalesce(o.resuelta_en, o.fecha_hora) - o.fecha_hora), 0) AS segundos,
             (SELECT coalesce(sum(i.balones_faltantes), 0) FROM incidencias i WHERE i.operacion_id = o.id) AS balones
        FROM operaciones o
        LEFT JOIN sesiones_detalle sd ON sd.id = o.sesion_id
        LEFT JOIN partidos_detalle pd ON pd.id = o.partido_id
       WHERE o.tipo <> 'alerta' AND o.estado = 'resuelta'
         AND coalesce(o.resuelta_en, o.fecha_hora) < v_limite_temporadas
         AND NOT EXISTS (
           SELECT 1 FROM incidencias i
            WHERE i.operacion_id = o.id AND (i.foto_ruta IS NOT NULL OR i.estado <> 'resuelta')
         )
    ), resumen AS (
      INSERT INTO operaciones_resumen_temporada AS r
             (temporada_id, tipo, area_responsable, pabellon_id, cancha_id, resueltas, segundos_resolucion, balones_faltantes)
      SELECT temporada_id, tipo, area_responsable, pabellon_id, cancha_id, count(*), sum(segundos)::bigint, sum(balones)::integer
        FROM borrables
       GROUP BY temporada_id, tipo, area_responsable, pabellon_id, cancha_id
      ON CONFLICT ON CONSTRAINT operaciones_resumen_temporada_clave DO UPDATE
         SET resueltas = r.resueltas + excluded.resueltas,
             segundos_resolucion = r.segundos_resolucion + excluded.segundos_resolucion,
             balones_faltantes = r.balones_faltantes + excluded.balones_faltantes
    )
    DELETE FROM operaciones o USING borrables b WHERE o.id = b.id;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones_resumidas', v_n);

    -- Historiales técnicos: nadie los consulta pasado este plazo.
    DELETE FROM historial_balones WHERE fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_balones', v_n);

    DELETE FROM historial_cierres_automaticos WHERE fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_cierres_automaticos', v_n);

    DELETE FROM historial_sincronizaciones_competicion WHERE creado_en < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_sincronizaciones', v_n);

    -- Historiales: se conserva qué pasó, no quién.
    UPDATE historial_cancelaciones SET actor_id = NULL
     WHERE fecha_hora < v_limite_temporadas AND actor_id IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_cancelaciones', v_n);

    UPDATE historial_reasignaciones
       SET entrenador_anterior_id = NULL, entrenador_nuevo_id = NULL, reasignado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (entrenador_anterior_id IS NOT NULL OR entrenador_nuevo_id IS NOT NULL OR reasignado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_reasignaciones', v_n);

    UPDATE historial_operaciones_responsable
       SET responsable_anterior_id = NULL, responsable_nuevo_id = NULL, cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (responsable_anterior_id IS NOT NULL OR responsable_nuevo_id IS NOT NULL OR cambiado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_operaciones_responsable', v_n);

    -- Lo resuelto que aún queda (alertas que se conservan, incidencias que
    -- esperan a su foto): fuera las personas, se queda el qué.
    UPDATE operaciones
       SET creador_id = NULL, responsable_id = NULL, resuelta_por = NULL, persona_id = NULL
     WHERE estado = 'resuelta' AND fecha_hora < v_limite_temporadas
       AND (creador_id IS NOT NULL OR responsable_id IS NOT NULL OR resuelta_por IS NOT NULL OR persona_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones', v_n);

    UPDATE incidencias
       SET reportado_por = NULL, resuelta_por = NULL
     WHERE estado = 'resuelta' AND coalesce(resuelta_en, fecha_hora) < v_limite_temporadas
       AND (reportado_por IS NOT NULL OR resuelta_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('incidencias', v_n);

    UPDATE cierres_pabellon
       SET asignado_a = NULL, completado_por = NULL
     WHERE fecha < v_limite_fecha AND (asignado_a IS NOT NULL OR completado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('cierres_pabellon', v_n);

    -- Liga: el acta y los resultados se conservan; los árbitros y quien
    -- corrigió el acta, no, en las ediciones de las temporadas pasadas.
    UPDATE liga_partidos lp
       SET arbitro_inicia_id = NULL, arbitro_finaliza_id = NULL
      FROM liga_ediciones le JOIN temporadas t ON t.id = le.temporada_id
     WHERE le.id = lp.edicion_id AND t.fecha_inicio < v_limite_fecha
       AND (lp.arbitro_inicia_id IS NOT NULL OR lp.arbitro_finaliza_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('liga_partidos', v_n);

    UPDATE liga_partidos_correcciones c
       SET persona_id = NULL
      FROM liga_partidos lp JOIN liga_ediciones le ON le.id = lp.edicion_id JOIN temporadas t ON t.id = le.temporada_id
     WHERE lp.id = c.partido_id AND t.fecha_inicio < v_limite_fecha AND c.persona_id IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('liga_correcciones', v_n);

    DELETE FROM liga_arbitros_asignaciones a
     USING liga_ediciones le JOIN temporadas t ON t.id = le.temporada_id
     WHERE le.id = a.edicion_id AND t.fecha_inicio < v_limite_fecha;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('liga_arbitros', v_n);

    -- La copia del acta en el partido del club (`acta_liga`), con la misma
    -- forma y sin los nombres.
    UPDATE partidos p
       SET acta_liga = p.acta_liga || jsonb_build_object(
             'arbitroInicia', NULL,
             'arbitroFinaliza', NULL,
             'correcciones', coalesce(
               (SELECT jsonb_agg(c || '{"nombre": null}'::jsonb) FROM jsonb_array_elements(p.acta_liga -> 'correcciones') c),
               '[]'::jsonb))
      FROM partidos_detalle pd
     WHERE pd.id = p.id AND pd.fecha_hora < v_limite_temporadas AND p.acta_liga IS NOT NULL
       AND (p.acta_liga ->> 'arbitroInicia' IS NOT NULL OR p.acta_liga ->> 'arbitroFinaliza' IS NOT NULL
            OR jsonb_path_exists(p.acta_liga, '$.correcciones[*] ? (@.nombre != null)'));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('actas_liga', v_n);
  END IF;

  RETURN v_resultado;
END
$$;

-- 3. Uso del almacenamiento (Ajustes › Administración): tamaño de la base,
--    sus tablas más grandes y lo que ocupa cada bucket. Cada club tiene su
--    propio proyecto, así que todo es del club. El esquema `storage` solo
--    existe en Supabase (en CI hay Postgres a secas): sin él, o sin permiso
--    para leerlo, `buckets` es NULL.
CREATE OR REPLACE FUNCTION "public"."uso_almacenamiento"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_buckets jsonb;
BEGIN
  IF NOT es_admin() THEN
    RAISE EXCEPTION 'Solo el administrador consulta el uso del almacenamiento';
  END IF;

  IF to_regclass('storage.objects') IS NOT NULL THEN
    BEGIN
      EXECUTE $consulta$
        select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket_id, 'bytes', bytes, 'archivos', archivos) order by bytes desc), '[]'::jsonb)
          from (select bucket_id, sum(coalesce((metadata->>'size')::bigint, 0))::bigint as bytes, count(*)::integer as archivos
                  from storage.objects group by bucket_id) b
      $consulta$ INTO v_buckets;
    EXCEPTION WHEN insufficient_privilege THEN
      v_buckets := NULL;
    END;
  END IF;

  RETURN jsonb_build_object(
    'base_bytes', pg_database_size(current_database()),
    'tablas', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('tabla', relname, 'bytes', bytes, 'filas', filas) ORDER BY bytes DESC), '[]'::jsonb)
        FROM (SELECT c.relname, pg_total_relation_size(c.oid) AS bytes, greatest(c.reltuples, 0)::bigint AS filas
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'public' AND c.relkind = 'r'
               ORDER BY 2 DESC LIMIT 8) t
    ),
    'buckets', v_buckets
  );
END
$$;

ALTER FUNCTION "public"."uso_almacenamiento"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."uso_almacenamiento"() FROM PUBLIC;
REVOKE ALL ON FUNCTION "public"."uso_almacenamiento"() FROM "anon", "authenticated";
GRANT ALL ON FUNCTION "public"."uso_almacenamiento"() TO "service_role";
GRANT ALL ON FUNCTION "public"."uso_almacenamiento"() TO "app_voleibol";

-- Down Migration

DROP FUNCTION IF EXISTS "public"."uso_almacenamiento"();

CREATE OR REPLACE FUNCTION "public"."purgar_datos_vencidos"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_hoy date := fecha_hoy_club();
  v_limite_temporadas timestamptz;
  v_resultado jsonb := '{}'::jsonb;
  v_n integer;
  v_suprimidas integer := 0;
  v_no_suprimidas integer := 0;
  v_persona_id uuid;
BEGIN
  IF NOT app_es_sistema() THEN
    RAISE EXCEPTION 'La purga solo la ejecuta un proceso de sistema';
  END IF;

  -- Bloqueo vencido: copia entera fuera; antes, los acuses (3 años).
  DELETE FROM datos_bloqueados_persona WHERE purgar_desde <= v_hoy;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('copias_bloqueadas', v_n);

  UPDATE datos_bloqueados_persona SET datos = datos - 'acuses'
   WHERE purgar_acuses_desde <= v_hoy AND datos ? 'acuses';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses_de_copias', v_n);

  -- Bajas de hace 5 años o más: se suprimen sin copia (el bloqueo ya ha
  -- vencido). Una que no se pueda suprimir (p. ej. único tutor de una
  -- familia con hijos en activo) se salta y se cuenta, sin parar la purga.
  FOR v_persona_id IN
    SELECT id FROM personas
     WHERE suprimida_en IS NULL AND fecha_baja IS NOT NULL
       AND fecha_baja <= (v_hoy - interval '5 years')::date
  LOOP
    BEGIN
      PERFORM suprimir_persona(v_persona_id, false);
      v_suprimidas := v_suprimidas + 1;
    EXCEPTION WHEN raise_exception THEN
      v_no_suprimidas := v_no_suprimidas + 1;
    END;
  END LOOP;
  v_resultado := v_resultado || jsonb_build_object('personas_suprimidas', v_suprimidas, 'personas_no_suprimibles', v_no_suprimidas);

  -- Acuses de personas de baja hace 3 años o más.
  DELETE FROM aceptaciones_textos_legales a
   USING personas p
   WHERE p.fecha_baja IS NOT NULL
     AND p.fecha_baja <= (v_hoy - interval '3 years')::date
     AND (a.en_nombre_de_persona_id = p.id
          OR a.usuario_id IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p.id));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('acuses', v_n);

  DELETE FROM tokens_credencial WHERE coalesce(usado_en, expira_en) < now() - interval '30 days';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('tokens', v_n);

  DELETE FROM sesiones_autenticacion WHERE expira_en < now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('sesiones', v_n);

  DELETE FROM historial_intentos_acceso_bloqueado WHERE fecha_hora < now() - interval '1 year';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('intentos_acceso_bloqueado', v_n);

  DELETE FROM auditoria_datos_personales WHERE creado_en < now() - interval '3 years';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  v_resultado := v_resultado || jsonb_build_object('auditoria', v_n);

  SELECT max(t.fecha_inicio)::timestamp AT TIME ZONE zona_horaria_club()
    INTO v_limite_temporadas
    FROM temporadas t
   WHERE t.cerrada AND t.club_id = club_unico_id();

  IF v_limite_temporadas IS NOT NULL THEN
    UPDATE asistencias_evento ae SET motivo = NULL
      FROM eventos e
     WHERE e.id = ae.evento_id AND ae.motivo IS NOT NULL AND e.fecha_hora < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('motivos_asistencia', v_n);

    -- Destinatarios y lecturas caen en cascada.
    DELETE FROM mensajes_equipo WHERE publicado_en < v_limite_temporadas;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('mensajes', v_n);

    -- Historiales: se conserva qué pasó, no quién.
    UPDATE historial_cancelaciones SET actor_id = NULL
     WHERE fecha_hora < v_limite_temporadas AND actor_id IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_cancelaciones', v_n);

    UPDATE historial_reasignaciones
       SET entrenador_anterior_id = NULL, entrenador_nuevo_id = NULL, reasignado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (entrenador_anterior_id IS NOT NULL OR entrenador_nuevo_id IS NOT NULL OR reasignado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_reasignaciones', v_n);

    UPDATE historial_operaciones_responsable
       SET responsable_anterior_id = NULL, responsable_nuevo_id = NULL, cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas
       AND (responsable_anterior_id IS NOT NULL OR responsable_nuevo_id IS NOT NULL OR cambiado_por IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_operaciones_responsable', v_n);

    UPDATE historial_balones SET cambiado_por = NULL
     WHERE fecha_hora < v_limite_temporadas AND cambiado_por IS NOT NULL;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('historial_balones', v_n);

    -- Operaciones ya resueltas: fuera las personas, se queda el qué.
    UPDATE operaciones
       SET creador_id = NULL, responsable_id = NULL, resuelta_por = NULL, persona_id = NULL
     WHERE estado = 'resuelta' AND fecha_hora < v_limite_temporadas
       AND (creador_id IS NOT NULL OR responsable_id IS NOT NULL OR resuelta_por IS NOT NULL OR persona_id IS NOT NULL);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_resultado := v_resultado || jsonb_build_object('operaciones', v_n);
  END IF;

  RETURN v_resultado;
END
$$;

DROP TABLE IF EXISTS "public"."operaciones_resumen_temporada";
