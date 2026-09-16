-- Up Migration

-- Issue #308 (avisos Supabase): "Function Search Path Mutable" — es la
-- única función del schema sin SET "search_path", lo que deja que el
-- search_path de quien la invoca decida a qué objeto resuelve cualquier
-- nombre sin cualificar dentro de su cuerpo. Mismo patrón ya usado en
-- las otras ~26 funciones del schema (precedente: techdebt #47 en
-- es_admin()). CREATE OR REPLACE no cambia el OID ni los GRANT
-- existentes, así que nada que dependa de ella se ve afectado.
CREATE OR REPLACE FUNCTION "public"."app_current_user_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."app_current_user_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE
    AS $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid
$$;
