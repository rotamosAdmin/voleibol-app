-- Up Migration

-- Feature #622: la fecha de nacimiento del deportista pasa a ser opcional
-- (la #579 la hizo obligatoria). Sin fecha, el admin puede declarar que ya
-- ha cumplido 14 años (art. 7 LOPDGDD): es lo único que la app necesita
-- saber de la edad (cuenta propia, acuse del tutor). Es permanente — quien
-- ha cumplido 14 no deja de tenerlos —, así que no caduca. Si hay fecha,
-- manda la fecha: el CHECK impide tener las dos cosas a la vez.
ALTER TABLE "public"."personas"
    ADD COLUMN "mayor_de_14_sin_fecha" boolean DEFAULT false NOT NULL;

ALTER TABLE "public"."personas"
    ADD CONSTRAINT "personas_mayor_de_14_sin_fecha_chk"
    CHECK ((NOT "mayor_de_14_sin_fecha") OR ("fecha_nacimiento" IS NULL));

-- suprimir_persona() limpia también la columna nueva, igual que la fecha.
-- Mismo cuerpo que en 1791069653290_585-nombre-persona-suprimida-unico.sql
-- salvo esa línea.
CREATE OR REPLACE FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean DEFAULT true) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
     SET nombre = 'Persona suprimida · ' || left(p_persona_id::text, 8),
         fecha_nacimiento = NULL,
         fecha_nacimiento_solo_anio = false,
         mayor_de_14_sin_fecha = false,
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


-- Down Migration

CREATE OR REPLACE FUNCTION "public"."suprimir_persona"("p_persona_id" "uuid", "p_con_copia" boolean DEFAULT true) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
     SET nombre = 'Persona suprimida · ' || left(p_persona_id::text, 8),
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

ALTER TABLE "public"."personas" DROP CONSTRAINT "personas_mayor_de_14_sin_fecha_chk";

ALTER TABLE "public"."personas" DROP COLUMN "mayor_de_14_sin_fecha";
