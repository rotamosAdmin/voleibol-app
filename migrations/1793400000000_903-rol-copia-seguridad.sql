-- Up Migration

-- Techdebt #903: copia de seguridad diaria de cada club
-- (.github/workflows/copia-seguridad.yml, docs/CI.md §"Copias de seguridad").
--
-- Rol `copia_seguridad`: el workflow hace `pg_dump` del esquema `public` con
-- él. Solo lee: SELECT en todas las tablas y secuencias, presentes y futuras
-- (privilegios por defecto de `postgres`, el dueño de todo lo que crean las
-- migraciones), sin escritura ni DDL. BYPASSRLS porque `pg_dump` lee con
-- `row_security = off` y aborta en las tablas con RLS si el rol no la salta;
-- sin ella, la copia saldría incompleta o fallaría.
--
-- Se crea sin LOGIN ni contraseña (nunca van en una migración), igual que
-- `app_voleibol` y `web_publica`: en cada club,
-- `ALTER ROLE copia_seguridad WITH LOGIN PASSWORD ...` a mano (docs/CI.md).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'copia_seguridad') THEN
    CREATE ROLE copia_seguridad NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO copia_seguridad;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO copia_seguridad;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO copia_seguridad;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT ON TABLES TO copia_seguridad;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT ON SEQUENCES TO copia_seguridad;

-- Down Migration

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE SELECT ON SEQUENCES FROM copia_seguridad;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE SELECT ON TABLES FROM copia_seguridad;
REVOKE SELECT ON ALL SEQUENCES IN SCHEMA public FROM copia_seguridad;
REVOKE SELECT ON ALL TABLES IN SCHEMA public FROM copia_seguridad;
REVOKE USAGE ON SCHEMA public FROM copia_seguridad;
DROP ROLE copia_seguridad;
