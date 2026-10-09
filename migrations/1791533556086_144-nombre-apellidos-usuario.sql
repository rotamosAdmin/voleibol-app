-- Up Migration

-- Feature #144: nombre y apellidos separados, nombre no único y nombre de
-- usuario nominal calculado por la base de datos.
--
-- 1. `personas.nombre` deja de ser único (puede haber homónimos).
ALTER TABLE "public"."personas" DROP CONSTRAINT "personas_nombre_unico";

-- 2. Nombre de pila, primer apellido (obligatorio) y segundo apellido
-- (opcional). Se rellenan partiendo el nombre completo actual: el segundo
-- apellido es la última palabra y el primero la penúltima, y "de", "del",
-- "de la", "de las" o "de los" delante de una de ellas forman parte de ese
-- apellido; el resto es el nombre. Las particiones dudosas se listan con
-- scripts/informe-144-nombres-dudosos.mjs para revisarlas a mano. La función
-- se conserva (pura, sin acceso a datos) para poder probarla.
ALTER TABLE "public"."personas"
  ADD COLUMN "nombre_pila" "text",
  ADD COLUMN "primer_apellido" "text",
  ADD COLUMN "segundo_apellido" "text";

CREATE FUNCTION "public"."partir_nombre_completo"(p_nombre text, OUT nombre_pila text, OUT primer_apellido text, OUT segundo_apellido text)
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_palabras text[] := regexp_split_to_array(btrim(p_nombre), '\s+');
  v_fin int := array_length(v_palabras, 1);
  v_inicio int;
  v_apellidos text[] := ARRAY[]::text[];
BEGIN
  -- Hasta dos apellidos desde el final, dejando siempre al menos una
  -- palabra para el nombre de pila.
  WHILE array_length(v_apellidos, 1) IS DISTINCT FROM 2 AND v_fin > 1 LOOP
    v_inicio := v_fin;
    IF v_inicio > 3 AND lower(v_palabras[v_inicio - 1]) IN ('la', 'las', 'los') AND lower(v_palabras[v_inicio - 2]) = 'de' THEN
      v_inicio := v_inicio - 2;
    ELSIF v_inicio > 2 AND lower(v_palabras[v_inicio - 1]) IN ('de', 'del') THEN
      v_inicio := v_inicio - 1;
    END IF;
    v_apellidos := array_to_string(v_palabras[v_inicio:v_fin], ' ') || v_apellidos;
    v_fin := v_inicio - 1;
  END LOOP;

  nombre_pila := array_to_string(v_palabras[1:v_fin], ' ');
  primer_apellido := coalesce(v_apellidos[1], '');
  segundo_apellido := v_apellidos[2];
END
$$;

UPDATE "public"."personas" p
   SET ("nombre_pila", "primer_apellido", "segundo_apellido") = (
         SELECT t.nombre_pila, t.primer_apellido, t.segundo_apellido
           FROM "public"."partir_nombre_completo"(p."nombre") t
       );

ALTER TABLE "public"."personas"
  ALTER COLUMN "nombre_pila" SET NOT NULL,
  ALTER COLUMN "primer_apellido" SET NOT NULL;

-- 3. `nombre` pasa a ser el nombre completo generado: todas las lecturas
-- siguen igual; las escrituras van a las tres columnas nuevas. `||` y no
-- concat_ws(), que es STABLE y no vale en una columna generada.
ALTER TABLE "public"."personas" DROP COLUMN "nombre";
ALTER TABLE "public"."personas" ADD COLUMN "nombre" "text" GENERATED ALWAYS AS (
  "nombre_pila"
  || COALESCE(' ' || NULLIF("primer_apellido", ''), '')
  || COALESCE(' ' || NULLIF("segundo_apellido", ''), '')
) STORED;

-- 4. Nombre de usuario nominal: nombre de pila sin espacios + "." + tres
-- primeras letras de cada apellido (sin contar las partículas), en
-- minúsculas, sin tildes y solo letras. María Pérez Gómez → maria.pergom.
CREATE FUNCTION "public"."username_nominal_normalizar"(p_texto text) RETURNS text
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  -- Primero fuera tildes (también en mayúscula: con un collation C,
  -- lower() no toca las letras no ASCII) y después a minúsculas.
  select regexp_replace(
    lower(translate(
      coalesce(p_texto, ''),
      'ÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇÝáàäâãåéèëêíìïîóòöôõúùüûñçý',
      'AAAAAAEEEEIIIIOOOOOUUUUNCYaaaaaaeeeeiiiiooooouuuuncy'
    )),
    '[^a-z]', '', 'g'
  )
$$;

CREATE FUNCTION "public"."username_nominal_base"(p_nombre_pila text, p_primer_apellido text, p_segundo_apellido text) RETURNS text
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_nombre text := username_nominal_normalizar(p_nombre_pila);
  v_apellido text;
  v_sin_particulas text;
  v_apellidos text := '';
BEGIN
  FOREACH v_apellido IN ARRAY ARRAY[p_primer_apellido, p_segundo_apellido] LOOP
    v_sin_particulas := array_to_string(ARRAY(
      SELECT w FROM regexp_split_to_table(lower(btrim(coalesce(v_apellido, ''))), '\s+') w
       WHERE w NOT IN ('de', 'del', 'la', 'las', 'los')
    ), '');
    v_apellidos := v_apellidos || left(username_nominal_normalizar(coalesce(nullif(v_sin_particulas, ''), v_apellido)), 3);
  END LOOP;

  IF v_nombre = '' THEN
    v_nombre := 'usuario';
  END IF;
  IF v_apellidos = '' THEN
    RETURN v_nombre;
  END IF;
  RETURN v_nombre || '.' || v_apellidos;
END
$$;

-- Primer nombre libre: la base, o la base seguida del primer número libre
-- (maria.pergom, maria.pergom1, maria.pergom2…). Con `p_usuario_id`, si su
-- nombre actual ya corresponde a esa base (con o sin número) se conserva.
-- El bloqueo por base evita que dos altas simultáneas elijan el mismo.
-- SECURITY DEFINER: la unicidad es global y RLS solo deja ver los usuarios
-- del propio club.
CREATE FUNCTION "public"."generar_username_nominal"(p_nombre_pila text, p_primer_apellido text, p_segundo_apellido text, p_usuario_id uuid DEFAULT NULL) RETURNS text
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_base text := username_nominal_base(p_nombre_pila, p_primer_apellido, p_segundo_apellido);
  v_actual text;
  v_candidato text := v_base;
  v_n int := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('username_nominal:' || v_base));

  IF p_usuario_id IS NOT NULL THEN
    SELECT lower(username) INTO v_actual FROM usuarios WHERE id = p_usuario_id;
    IF v_actual = v_base
       OR (left(v_actual, length(v_base)) = v_base AND substr(v_actual, length(v_base) + 1) ~ '^[0-9]+$') THEN
      RETURN v_actual;
    END IF;
  END IF;

  WHILE EXISTS (SELECT 1 FROM usuarios WHERE lower(username) = v_candidato AND id IS DISTINCT FROM p_usuario_id) LOOP
    v_n := v_n + 1;
    v_candidato := v_base || v_n;
  END LOOP;
  RETURN v_candidato;
END
$$;

-- Toda cuenta nueva sin usuario explícito recibe el nominal.
CREATE FUNCTION "public"."asignar_username_nominal"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.username IS NULL THEN
    SELECT generar_username_nominal(p.nombre_pila, p.primer_apellido, p.segundo_apellido)
      INTO NEW.username
      FROM personas p WHERE p.id = NEW.persona_id;
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER "asignar_username_nominal" BEFORE INSERT ON "public"."usuarios" FOR EACH ROW EXECUTE FUNCTION "public"."asignar_username_nominal"();

-- Al corregir el nombre o los apellidos, el usuario se recalcula (se
-- conserva si ya corresponde a la nueva base).
CREATE FUNCTION "public"."recalcular_username_nominal"() RETURNS trigger
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE usuarios u
     SET username = generar_username_nominal(NEW.nombre_pila, NEW.primer_apellido, NEW.segundo_apellido, u.id)
   WHERE u.persona_id = NEW.id;
  RETURN NULL;
END
$$;

CREATE TRIGGER "recalcular_username_nominal" AFTER UPDATE OF "nombre_pila", "primer_apellido", "segundo_apellido" ON "public"."personas"
  FOR EACH ROW WHEN ((OLD."nombre_pila", OLD."primer_apellido", OLD."segundo_apellido") IS DISTINCT FROM (NEW."nombre_pila", NEW."primer_apellido", NEW."segundo_apellido"))
  EXECUTE FUNCTION "public"."recalcular_username_nominal"();

ALTER FUNCTION "public"."partir_nombre_completo"(text) OWNER TO "postgres";
ALTER FUNCTION "public"."username_nominal_normalizar"(text) OWNER TO "postgres";
ALTER FUNCTION "public"."username_nominal_base"(text, text, text) OWNER TO "postgres";
ALTER FUNCTION "public"."generar_username_nominal"(text, text, text, uuid) OWNER TO "postgres";
ALTER FUNCTION "public"."asignar_username_nominal"() OWNER TO "postgres";
ALTER FUNCTION "public"."recalcular_username_nominal"() OWNER TO "postgres";

-- Supabase concede EXECUTE a anon/authenticated por defecto: fuera.
REVOKE ALL ON FUNCTION "public"."partir_nombre_completo"(text) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."username_nominal_normalizar"(text) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."username_nominal_base"(text, text, text) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."generar_username_nominal"(text, text, text, uuid) FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."asignar_username_nominal"() FROM PUBLIC, "anon", "authenticated";
REVOKE ALL ON FUNCTION "public"."recalcular_username_nominal"() FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."partir_nombre_completo"(text) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."username_nominal_normalizar"(text) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."username_nominal_base"(text, text, text) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."generar_username_nominal"(text, text, text, uuid) TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."asignar_username_nominal"() TO "app_voleibol", "service_role";
GRANT EXECUTE ON FUNCTION "public"."recalcular_username_nominal"() TO "app_voleibol", "service_role";

-- 5. Regenerar el usuario de todas las cuentas existentes (también las que
-- solo tenían email), por orden de creación: la primera de cada base se
-- queda sin número. Primero un valor provisional en las que cambian, para
-- no chocar con el índice único mientras se reasignan.
CREATE TEMPORARY TABLE "usernames_144" ON COMMIT DROP AS
SELECT u.id,
       b.base || CASE WHEN row_number() OVER w = 1 THEN '' ELSE (row_number() OVER w - 1)::text END AS username
  FROM "public"."usuarios" u
  JOIN "public"."personas" p ON p.id = u.persona_id
  CROSS JOIN LATERAL (SELECT "public"."username_nominal_base"(p.nombre_pila, p.primer_apellido, p.segundo_apellido) AS base) b
WINDOW w AS (PARTITION BY b.base ORDER BY u.created_at, u.id);

UPDATE "public"."usuarios" u
   SET username = '__144_' || u.id::text
  FROM "usernames_144" n
 WHERE n.id = u.id AND u.username IS DISTINCT FROM n.username;

UPDATE "public"."usuarios" u
   SET username = n.username
  FROM "usernames_144" n
 WHERE n.id = u.id AND u.username IS DISTINCT FROM n.username;

-- Ya toda cuenta tiene usuario, y siempre en minúsculas.
ALTER TABLE "public"."usuarios" ALTER COLUMN "username" SET NOT NULL;
ALTER TABLE "public"."usuarios" ADD CONSTRAINT "usuarios_username_minusculas_chk" CHECK (("username" = lower("username")));

-- 6. suprimir_persona(): anonimiza las tres columnas nuevas (el nombre
-- generado queda igual que antes: "Persona suprimida · <8 caracteres>").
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


-- Down Migration

-- Los nombres de usuario regenerados no se restauran (el anterior no se
-- guarda); las cuentas conservan el nominal. Si para entonces hay
-- homónimos, volver a crear `personas_nombre_unico` fallará.
DROP TRIGGER "recalcular_username_nominal" ON "public"."personas";
DROP TRIGGER "asignar_username_nominal" ON "public"."usuarios";
DROP FUNCTION "public"."recalcular_username_nominal"();
DROP FUNCTION "public"."asignar_username_nominal"();
DROP FUNCTION "public"."generar_username_nominal"(text, text, text, uuid);
DROP FUNCTION "public"."username_nominal_base"(text, text, text);
DROP FUNCTION "public"."username_nominal_normalizar"(text);
DROP FUNCTION "public"."partir_nombre_completo"(text);

ALTER TABLE "public"."usuarios" DROP CONSTRAINT "usuarios_username_minusculas_chk";
ALTER TABLE "public"."usuarios" ALTER COLUMN "username" DROP NOT NULL;

ALTER TABLE "public"."personas" ADD COLUMN "nombre_144" "text";
UPDATE "public"."personas" SET "nombre_144" = "nombre";
ALTER TABLE "public"."personas" DROP COLUMN "nombre";
ALTER TABLE "public"."personas" RENAME COLUMN "nombre_144" TO "nombre";
ALTER TABLE "public"."personas" ALTER COLUMN "nombre" SET NOT NULL;
ALTER TABLE "public"."personas"
  DROP COLUMN "nombre_pila",
  DROP COLUMN "primer_apellido",
  DROP COLUMN "segundo_apellido";
ALTER TABLE ONLY "public"."personas" ADD CONSTRAINT "personas_nombre_unico" UNIQUE ("nombre");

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

