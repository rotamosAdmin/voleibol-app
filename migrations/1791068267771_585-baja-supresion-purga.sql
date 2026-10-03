-- Up Migration

-- Feature #585 (épica #572 · Compliance RGPD): baja, supresión, purga y
-- exportación de datos personales (compliance/09-politica-conservacion.md).
--
-- Tres niveles de borrado:
-- 1. Baja lógica: `personas.fecha_baja`. La escribe la app (Admin ›
--    Personas) bajo las políticas de RLS de admin/secretaría; arranca los
--    plazos de conservación.
-- 2. Supresión: suprimir_persona(). Anonimiza la fila de `personas` (que
--    sigue existiendo, así el histórico deportivo no se rompe), borra cuenta,
--    roles, vínculos familiares y DNI, y guarda una copia de lo borrado en
--    `datos_bloqueados_persona` (bloqueo, art. 32 LOPDGDD), fuera del alcance
--    de la app.
-- 3. Purga: purgar_datos_vencidos(). Aplica los plazos de compliance/09; la
--    invoca el endpoint /api/purgar-datos-vencidos (cron).
--
-- Exportación: la arma la app; aquí solo se registra en la auditoría
-- (operación EXPORTAR).

ALTER TABLE "public"."personas"
    ADD COLUMN "fecha_baja" date,
    ADD COLUMN "suprimida_en" timestamp with time zone,
    ADD CONSTRAINT "personas_suprimida_con_baja_chk" CHECK ("suprimida_en" IS NULL OR "fecha_baja" IS NOT NULL);

-- Copia bloqueada: los datos que la supresión borra o anonimiza, a
-- disposición solo de jueces, tribunales y la autoridad de control. La app
-- no tiene ningún privilegio (ni SELECT); solo escriben y purgan las
-- funciones SECURITY DEFINER de abajo. La FK a personas es segura: la fila
-- anonimizada sigue existiendo, y si alguna vez se borrase, la copia se va
-- con ella.
CREATE TABLE "public"."datos_bloqueados_persona" (
    "persona_id" "uuid" NOT NULL,
    "club_id" "uuid" NOT NULL,
    "datos" "jsonb" NOT NULL,
    "bloqueado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    -- Baja + 3 años (art. 78 LOPDGDD): se quitan los acuses de la copia.
    "purgar_acuses_desde" date NOT NULL,
    -- Baja + 5 años (art. 1964.2 CC): se borra la copia entera.
    "purgar_desde" date NOT NULL,
    CONSTRAINT "datos_bloqueados_persona_pkey" PRIMARY KEY ("persona_id"),
    CONSTRAINT "datos_bloqueados_persona_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE
);

ALTER TABLE "public"."datos_bloqueados_persona" OWNER TO "postgres";

ALTER TABLE "public"."datos_bloqueados_persona" ENABLE ROW LEVEL SECURITY;

-- Los privilegios por defecto de la #583 dan a la app acceso a toda tabla
-- nueva: aquí se le quita todo. Sin políticas: nadie más que el dueño.
REVOKE ALL ON TABLE "public"."datos_bloqueados_persona" FROM "anon", "authenticated", "app_voleibol";

ALTER TABLE "public"."auditoria_datos_personales"
    DROP CONSTRAINT "auditoria_datos_personales_operacion_chk",
    ADD CONSTRAINT "auditoria_datos_personales_operacion_chk" CHECK ("operacion" = ANY (ARRAY['INSERT', 'UPDATE', 'DELETE', 'VER_DNI', 'EXPORTAR', 'SUPRIMIR']));

ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada']));

-- Mismo criterio que la #570: una fila por alerta, activa.
INSERT INTO "public"."configuracion_alertas" ("codigo", "activa") VALUES ('invitacion_no_aceptada', true);

-- Igual que en la #584, salvo un punto: durante una supresión
-- (`app.supresion_persona_id` = la persona), los valores de las filas de esa
-- persona se guardan como '[suprimido]'. Si no, la anonimización copiaría
-- los datos que se quieren quitar a la auditoría, que el admin puede leer.
CREATE OR REPLACE FUNCTION "public"."auditar_datos_personales"() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_anterior jsonb;
  v_nuevo jsonb;
  v_fila jsonb;
  v_clave text;
  v_persona_id uuid;
  v_familia_id uuid;
  v_club_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_anterior := to_jsonb(OLD) - 'ultimo_login_en';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_nuevo := to_jsonb(NEW) - 'ultimo_login_en';
  END IF;
  v_fila := coalesce(v_nuevo, v_anterior);

  IF TG_OP = 'UPDATE' THEN
    FOR v_clave IN SELECT jsonb_object_keys(v_nuevo) LOOP
      IF v_anterior->v_clave IS NOT DISTINCT FROM v_nuevo->v_clave THEN
        v_anterior := v_anterior - v_clave;
        v_nuevo := v_nuevo - v_clave;
      END IF;
    END LOOP;
    IF v_nuevo = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'personas' THEN
      v_persona_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'persona_roles' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familias' THEN
      v_familia_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familia_tutores' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    WHEN 'familiares_deportista' THEN
      v_persona_id := (v_fila->>'persona_deportista_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    ELSE
      -- usuarios, datos_federativos_persona
      v_persona_id := (v_fila->>'persona_id')::uuid;
  END CASE;

  IF v_club_id IS NULL AND v_familia_id IS NOT NULL THEN
    SELECT f.club_id INTO v_club_id FROM familias f WHERE f.id = v_familia_id;
  END IF;
  IF v_club_id IS NULL AND v_persona_id IS NOT NULL THEN
    SELECT p.club_id INTO v_club_id FROM personas p WHERE p.id = v_persona_id;
  END IF;
  -- En un borrado en cascada la persona o la familia ya no existe.
  v_club_id := coalesce(v_club_id, app_club_id(), club_unico_id());

  IF v_persona_id IS NOT NULL
     AND v_persona_id::text = coalesce(current_setting('app.supresion_persona_id', true), '') THEN
    SELECT jsonb_object_agg(k, '"[suprimido]"'::jsonb) INTO v_anterior FROM jsonb_object_keys(v_anterior) k;
  END IF;

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion, valores_anteriores, valores_nuevos)
  VALUES (
    v_club_id,
    app_current_user_id(),
    auditoria_contexto_actual(),
    TG_TABLE_NAME,
    coalesce(v_fila->>'id', v_fila->>'persona_id')::uuid,
    v_persona_id,
    TG_OP,
    auditoria_ocultar_valores(v_anterior),
    auditoria_ocultar_valores(v_nuevo)
  );
  RETURN NULL;
END
$$;

-- Exportación de los datos de una persona (derechos de acceso y
-- portabilidad): la llama exportarDatosPersona() (app/admin/personas/
-- actions.ts) en su misma transacción, después de comprobar el permiso.
CREATE FUNCTION "public"."registrar_exportacion_datos"(p_persona_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  insert into auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion)
  select coalesce(p.club_id, app_club_id(), club_unico_id()),
         app_current_user_id(),
         auditoria_contexto_actual(),
         'personas',
         p_persona_id,
         p_persona_id,
         'EXPORTAR'
    from (select p_persona_id as id) x
    left join personas p on p.id = x.id
$$;

ALTER FUNCTION "public"."registrar_exportacion_datos"(uuid) OWNER TO "postgres";

CREATE FUNCTION "public"."fecha_hoy_club"() RETURNS date
    LANGUAGE sql STABLE
    SET search_path TO 'public'
    AS $$
  select (now() at time zone 'Europe/Madrid')::date
$$;

ALTER FUNCTION "public"."fecha_hoy_club"() OWNER TO "postgres";

-- Supresión de una persona (derecho de supresión, art. 17 RGPD, con
-- bloqueo, art. 32 LOPDGDD). Irreversible. Solo admin de su club, o un
-- proceso de sistema (la purga, que la llama con p_con_copia = false
-- cuando ya ha vencido el bloqueo).
--
-- Se conserva: la fila de `personas` anonimizada (id, club, fechas de baja
-- y supresión), `equipo_deportistas` (cerrado a fecha de hoy) y
-- `asistencias_evento` sin `motivo` — el histórico deportivo, sin romper
-- sesiones ni partidos.
-- Se borra: DNI, cuenta (sus sesiones, tokens, lecturas y acuses caen en
-- cascada), roles y vínculos familiares.
CREATE FUNCTION "public"."suprimir_persona"(p_persona_id uuid, p_con_copia boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_persona personas%ROWTYPE;
  v_hoy date := fecha_hoy_club();
  v_baja date;
BEGIN
  SELECT * INTO v_persona FROM personas WHERE id = p_persona_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La persona no existe';
  END IF;

  IF NOT (app_es_sistema() OR (es_admin() AND v_persona.club_id = app_club_id())) THEN
    RAISE EXCEPTION 'Solo un administrador puede suprimir datos personales';
  END IF;
  IF v_persona.suprimida_en IS NOT NULL THEN
    RAISE EXCEPTION 'Los datos de esta persona ya están suprimidos';
  END IF;
  IF EXISTS (SELECT 1 FROM persona_roles WHERE persona_id = p_persona_id AND rol = 'admin') THEN
    RAISE EXCEPTION 'No se puede suprimir a un administrador: quítale antes el rol';
  END IF;
  -- Una familia con hijos en activo no puede quedarse sin ningún tutor.
  IF EXISTS (
    SELECT 1
      FROM familia_tutores ft
     WHERE ft.persona_id = p_persona_id
       AND NOT EXISTS (
         SELECT 1 FROM familia_tutores otro
          WHERE otro.familia_id = ft.familia_id AND otro.persona_id <> p_persona_id
       )
       AND EXISTS (
         SELECT 1 FROM familiares_deportista fd
           JOIN personas hijo ON hijo.id = fd.persona_deportista_id
          WHERE fd.familia_id = ft.familia_id AND hijo.fecha_baja IS NULL
       )
  ) THEN
    RAISE EXCEPTION 'Es el único tutor de una familia con deportistas en activo: añade otro tutor o da de baja a los deportistas antes';
  END IF;

  v_baja := coalesce(v_persona.fecha_baja, v_hoy);

  PERFORM set_config('app.supresion_persona_id', p_persona_id::text, true);

  IF p_con_copia THEN
    INSERT INTO datos_bloqueados_persona (persona_id, club_id, datos, purgar_acuses_desde, purgar_desde)
    VALUES (
      p_persona_id,
      v_persona.club_id,
      jsonb_build_object(
        'persona', to_jsonb(v_persona),
        'datos_federativos', (SELECT to_jsonb(d) FROM datos_federativos_persona d WHERE d.persona_id = p_persona_id),
        'usuarios', (SELECT jsonb_agg(to_jsonb(u) - 'password_hash') FROM usuarios u WHERE u.persona_id = p_persona_id),
        'roles', (SELECT jsonb_agg(to_jsonb(r)) FROM persona_roles r WHERE r.persona_id = p_persona_id),
        'familia_tutores', (SELECT jsonb_agg(to_jsonb(ft)) FROM familia_tutores ft WHERE ft.persona_id = p_persona_id),
        'familiares_deportista', (SELECT jsonb_agg(to_jsonb(fd)) FROM familiares_deportista fd WHERE fd.persona_deportista_id = p_persona_id),
        'acuses', (
          SELECT jsonb_agg(to_jsonb(a))
            FROM aceptaciones_textos_legales a
           WHERE a.en_nombre_de_persona_id = p_persona_id
              OR a.usuario_id IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p_persona_id)
        ),
        'motivos_asistencia', (
          SELECT jsonb_agg(jsonb_build_object('asistencia_id', ae.id, 'evento_id', ae.evento_id, 'motivo', ae.motivo))
            FROM asistencias_evento ae
           WHERE ae.deportista_id = p_persona_id AND ae.motivo IS NOT NULL
        )
      ),
      (v_baja + interval '3 years')::date,
      (v_baja + interval '5 years')::date
    );
  END IF;

  -- Única FK a `usuarios` sin ON DELETE: hay que soltarla antes de borrar
  -- la cuenta.
  UPDATE historial_balones SET cambiado_por = NULL
   WHERE cambiado_por IN (SELECT u.id FROM usuarios u WHERE u.persona_id = p_persona_id);

  UPDATE asistencias_evento SET motivo = NULL
   WHERE deportista_id = p_persona_id AND motivo IS NOT NULL;

  UPDATE equipo_deportistas SET fecha_baja = greatest(fecha_alta, v_hoy)
   WHERE persona_id = p_persona_id AND fecha_baja IS NULL;

  -- Acuses hechos en nombre de la persona (por su tutor): no caen en
  -- cascada porque la fila de `personas` no se borra.
  DELETE FROM aceptaciones_textos_legales WHERE en_nombre_de_persona_id = p_persona_id;
  DELETE FROM datos_federativos_persona WHERE persona_id = p_persona_id;
  DELETE FROM familia_tutores WHERE persona_id = p_persona_id;
  DELETE FROM familiares_deportista WHERE persona_deportista_id = p_persona_id;
  DELETE FROM persona_roles WHERE persona_id = p_persona_id;
  DELETE FROM usuarios WHERE persona_id = p_persona_id;

  UPDATE personas
     SET nombre = 'Persona suprimida',
         fecha_nacimiento = NULL,
         fecha_nacimiento_solo_anio = false,
         telefono = NULL,
         email = NULL,
         direccion = NULL,
         fecha_baja = v_baja,
         suprimida_en = now()
   WHERE id = p_persona_id;

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion)
  VALUES (v_persona.club_id, app_current_user_id(), auditoria_contexto_actual(), 'personas', p_persona_id, p_persona_id, 'SUPRIMIR');

  PERFORM set_config('app.supresion_persona_id', '', true);
END
$$;

ALTER FUNCTION "public"."suprimir_persona"(uuid, boolean) OWNER TO "postgres";

-- Purga de los plazos de compliance/09. Solo para procesos de sistema
-- (conTransaccionSistema). Devuelve cuántas filas ha tocado cada regla.
--
-- "Temporada en curso y la siguiente" (asistencias, mensajes, historiales):
-- lo anterior al inicio de la última temporada cerrada ya ha cumplido su
-- temporada y la siguiente.
--
-- Las fotos de incidencias viven en Storage: las borra el código que llama
-- (lib/compliance/purgarDatosVencidos.ts), no esta función.
CREATE FUNCTION "public"."purgar_datos_vencidos"() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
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

  SELECT max(t.fecha_inicio)::timestamp AT TIME ZONE 'Europe/Madrid'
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

ALTER FUNCTION "public"."purgar_datos_vencidos"() OWNER TO "postgres";

-- Mismo criterio que el resto de funciones internas (issue #308 y
-- GRANT EXECUTE por defecto de Supabase): nada para PUBLIC/anon/authenticated.
REVOKE ALL ON FUNCTION "public"."registrar_exportacion_datos"(uuid) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."fecha_hoy_club"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."suprimir_persona"(uuid, boolean) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."purgar_datos_vencidos"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."registrar_exportacion_datos"(uuid) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."fecha_hoy_club"() TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."suprimir_persona"(uuid, boolean) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."purgar_datos_vencidos"() TO "app_voleibol", "service_role";

-- Down Migration

DROP FUNCTION "public"."purgar_datos_vencidos"();
DROP FUNCTION "public"."suprimir_persona"(uuid, boolean);
DROP FUNCTION "public"."fecha_hoy_club"();
DROP FUNCTION "public"."registrar_exportacion_datos"(uuid);

-- Versión de la #584, sin el enmascarado de la supresión.
CREATE OR REPLACE FUNCTION "public"."auditar_datos_personales"() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_anterior jsonb;
  v_nuevo jsonb;
  v_fila jsonb;
  v_clave text;
  v_persona_id uuid;
  v_familia_id uuid;
  v_club_id uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    v_anterior := to_jsonb(OLD) - 'ultimo_login_en';
  END IF;
  IF TG_OP <> 'DELETE' THEN
    v_nuevo := to_jsonb(NEW) - 'ultimo_login_en';
  END IF;
  v_fila := coalesce(v_nuevo, v_anterior);

  IF TG_OP = 'UPDATE' THEN
    FOR v_clave IN SELECT jsonb_object_keys(v_nuevo) LOOP
      IF v_anterior->v_clave IS NOT DISTINCT FROM v_nuevo->v_clave THEN
        v_anterior := v_anterior - v_clave;
        v_nuevo := v_nuevo - v_clave;
      END IF;
    END LOOP;
    IF v_nuevo = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
  END IF;

  CASE TG_TABLE_NAME
    WHEN 'personas' THEN
      v_persona_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'persona_roles' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familias' THEN
      v_familia_id := (v_fila->>'id')::uuid;
      v_club_id := (v_fila->>'club_id')::uuid;
    WHEN 'familia_tutores' THEN
      v_persona_id := (v_fila->>'persona_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    WHEN 'familiares_deportista' THEN
      v_persona_id := (v_fila->>'persona_deportista_id')::uuid;
      v_familia_id := (v_fila->>'familia_id')::uuid;
    ELSE
      -- usuarios, datos_federativos_persona
      v_persona_id := (v_fila->>'persona_id')::uuid;
  END CASE;

  IF v_club_id IS NULL AND v_familia_id IS NOT NULL THEN
    SELECT f.club_id INTO v_club_id FROM familias f WHERE f.id = v_familia_id;
  END IF;
  IF v_club_id IS NULL AND v_persona_id IS NOT NULL THEN
    SELECT p.club_id INTO v_club_id FROM personas p WHERE p.id = v_persona_id;
  END IF;
  -- En un borrado en cascada la persona o la familia ya no existe.
  v_club_id := coalesce(v_club_id, app_club_id(), club_unico_id());

  INSERT INTO auditoria_datos_personales
    (club_id, usuario_id, contexto, tabla, registro_id, persona_id, operacion, valores_anteriores, valores_nuevos)
  VALUES (
    v_club_id,
    app_current_user_id(),
    auditoria_contexto_actual(),
    TG_TABLE_NAME,
    coalesce(v_fila->>'id', v_fila->>'persona_id')::uuid,
    v_persona_id,
    TG_OP,
    auditoria_ocultar_valores(v_anterior),
    auditoria_ocultar_valores(v_nuevo)
  );
  RETURN NULL;
END
$$;

-- Las filas EXPORTAR/SUPRIMIR o invitacion_no_aceptada impedirían volver a
-- los CHECK anteriores: se borran antes.
DELETE FROM "public"."auditoria_datos_personales" WHERE "operacion" IN ('EXPORTAR', 'SUPRIMIR');
ALTER TABLE "public"."auditoria_datos_personales"
    DROP CONSTRAINT "auditoria_datos_personales_operacion_chk",
    ADD CONSTRAINT "auditoria_datos_personales_operacion_chk" CHECK ("operacion" = ANY (ARRAY['INSERT', 'UPDATE', 'DELETE', 'VER_DNI']));

DELETE FROM "public"."configuracion_alertas" WHERE "codigo" = 'invitacion_no_aceptada';
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada']));

DROP TABLE "public"."datos_bloqueados_persona";

ALTER TABLE "public"."personas"
    DROP CONSTRAINT "personas_suprimida_con_baja_chk",
    DROP COLUMN "suprimida_en",
    DROP COLUMN "fecha_baja";
