-- Up Migration

-- Infraestructura de identidad propia (sub-issue 120.1 de la épica 120,
-- "sustituir Supabase Auth"): hash de contraseña, sesiones propias y tokens
-- de credencial de un solo uso (recuperación/invitación). Se construye de
-- forma aislada — nada de lib/auth/ la usa todavía, Supabase Auth sigue
-- siendo el único mecanismo activo. No toca la FK perfiles_id_fkey hacia
-- auth.users ni el trigger al_crear_usuario (eso es la 120.5).

ALTER TABLE "public"."perfiles"
  ADD COLUMN "password_hash" text,
  ALTER COLUMN "id" SET DEFAULT gen_random_uuid();

CREATE TABLE "public"."sesiones_autenticacion" (
  "token_hash" text PRIMARY KEY,
  "perfil_id" uuid NOT NULL REFERENCES "public"."perfiles"("id") ON DELETE CASCADE,
  "creado_en" timestamp with time zone NOT NULL DEFAULT now(),
  "expira_en" timestamp with time zone NOT NULL
);

-- RLS activa sin ninguna policy: tabla de uso exclusivo del driver Postgres
-- directo (lib/db/), que corre como dueño de las tablas y por tanto no está
-- sujeto a RLS (ver docs/DATABASE.md) — ni anon ni authenticated (PostgREST)
-- deben poder ver ni una fila de esta tabla.
ALTER TABLE "public"."sesiones_autenticacion" ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."tokens_credencial" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "perfil_id" uuid NOT NULL REFERENCES "public"."perfiles"("id") ON DELETE CASCADE,
  "tipo" text NOT NULL CHECK ("tipo" = ANY (ARRAY['recuperacion'::text, 'invitacion'::text])),
  "token_hash" text NOT NULL UNIQUE,
  "creado_en" timestamp with time zone NOT NULL DEFAULT now(),
  "expira_en" timestamp with time zone NOT NULL,
  "usado_en" timestamp with time zone
);

ALTER TABLE "public"."tokens_credencial" ENABLE ROW LEVEL SECURITY;

-- Down Migration

DROP TABLE "public"."tokens_credencial";
DROP TABLE "public"."sesiones_autenticacion";

ALTER TABLE "public"."perfiles"
  ALTER COLUMN "id" DROP DEFAULT,
  DROP COLUMN "password_hash";
