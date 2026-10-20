-- Up Migration

-- Bugfix #886: `suprimir_persona()` borra la cuenta de la persona, y las FK a
-- `usuarios` sin ON DELETE lo impedían. Las tres que quedaban pasan a
-- ON DELETE SET NULL, como el resto de tablas de historial: el registro se
-- conserva y solo pierde quién lo hizo. Un cierre de pabellón pendiente de una
-- cuenta suprimida queda pendiente de nadie (solo un admin puede completarlo).
ALTER TABLE "public"."cierres_pabellon" ALTER COLUMN "asignado_a" DROP NOT NULL;

ALTER TABLE "public"."cierres_pabellon" DROP CONSTRAINT "cierres_pabellon_asignado_a_fkey";
ALTER TABLE "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_asignado_a_fkey" FOREIGN KEY ("asignado_a") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

ALTER TABLE "public"."cierres_pabellon" DROP CONSTRAINT "cierres_pabellon_completado_por_fkey";
ALTER TABLE "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_completado_por_fkey" FOREIGN KEY ("completado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

ALTER TABLE "public"."historial_balones" DROP CONSTRAINT "historial_balones_cambiado_por_fkey";
ALTER TABLE "public"."historial_balones"
    ADD CONSTRAINT "historial_balones_cambiado_por_fkey" FOREIGN KEY ("cambiado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

-- Sin el UPDATE manual de `historial_balones.cambiado_por`: ya lo hace la FK.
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
  -- Todas las FK a `usuarios` tienen ON DELETE (CASCADE o SET NULL).
  DELETE FROM usuarios WHERE persona_id = p_persona_id;

  UPDATE personas
     SET nombre_pila = 'Persona suprimida',
         primer_apellido = '·',
         segundo_apellido = left(p_persona_id::text, 8),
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

-- Falla si ya hay cierres con `asignado_a` a NULL (cuentas suprimidas).
ALTER TABLE "public"."cierres_pabellon" ALTER COLUMN "asignado_a" SET NOT NULL;

ALTER TABLE "public"."cierres_pabellon" DROP CONSTRAINT "cierres_pabellon_asignado_a_fkey";
ALTER TABLE "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_asignado_a_fkey" FOREIGN KEY ("asignado_a") REFERENCES "public"."usuarios"("id");

ALTER TABLE "public"."cierres_pabellon" DROP CONSTRAINT "cierres_pabellon_completado_por_fkey";
ALTER TABLE "public"."cierres_pabellon"
    ADD CONSTRAINT "cierres_pabellon_completado_por_fkey" FOREIGN KEY ("completado_por") REFERENCES "public"."usuarios"("id");

ALTER TABLE "public"."historial_balones" DROP CONSTRAINT "historial_balones_cambiado_por_fkey";
ALTER TABLE "public"."historial_balones"
    ADD CONSTRAINT "historial_balones_cambiado_por_fkey" FOREIGN KEY ("cambiado_por") REFERENCES "public"."usuarios"("id");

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
     SET nombre_pila = 'Persona suprimida',
         primer_apellido = '·',
         segundo_apellido = left(p_persona_id::text, 8),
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
