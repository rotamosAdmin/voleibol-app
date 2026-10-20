-- Up Migration

-- Techdebt #898: `partir_nombre_completo()` solo la usó la migración de la #144
-- para partir los nombres existentes en nombre de pila y apellidos. Ningún
-- código ni ninguna otra función la llama desde entonces.
DROP FUNCTION "public"."partir_nombre_completo"(text);

-- Down Migration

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

ALTER FUNCTION "public"."partir_nombre_completo"(text) OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."partir_nombre_completo"(text) FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."partir_nombre_completo"(text) TO "app_voleibol", "service_role";
