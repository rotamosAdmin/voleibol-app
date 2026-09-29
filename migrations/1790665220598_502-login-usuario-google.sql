-- Up Migration

-- Issue #502: login sin email (usuario/contraseña) y login con Google.
-- `email` deja de ser obligatorio porque una cuenta puede darse de alta
-- solo con usuario/contraseña; el CHECK de más abajo exige que quede al
-- menos uno de los dos (email o username).
ALTER TABLE "public"."usuarios" ALTER COLUMN "email" DROP NOT NULL;

ALTER TABLE "public"."usuarios" ADD COLUMN "username" "text";
ALTER TABLE "public"."usuarios" ADD COLUMN "google_id" "text";

-- Una cuenta dada de alta solo con usuario/contraseña se crea con la
-- contraseña inicial fija "PASSWORD" (ver hashContrasena/verificarContrasena
-- en lib/auth/contrasena.ts) y debe_cambiar_contrasena = true: no puede
-- navegar a ninguna pantalla (proxy.ts) hasta fijar una contraseña propia
-- distinta de la inicial.
ALTER TABLE "public"."usuarios" ADD COLUMN "debe_cambiar_contrasena" boolean DEFAULT false NOT NULL;

CREATE UNIQUE INDEX "usuarios_username_unico" ON "public"."usuarios" USING "btree" ("lower"("username")) WHERE ("username" IS NOT NULL);
CREATE UNIQUE INDEX "usuarios_google_id_unico" ON "public"."usuarios" USING "btree" ("google_id") WHERE ("google_id" IS NOT NULL);

ALTER TABLE "public"."usuarios" ADD CONSTRAINT "usuarios_email_o_username_chk" CHECK ("email" IS NOT NULL OR "username" IS NOT NULL);

-- Down Migration

ALTER TABLE "public"."usuarios" DROP CONSTRAINT "usuarios_email_o_username_chk";
DROP INDEX "public"."usuarios_google_id_unico";
DROP INDEX "public"."usuarios_username_unico";
ALTER TABLE "public"."usuarios" DROP COLUMN "debe_cambiar_contrasena";
ALTER TABLE "public"."usuarios" DROP COLUMN "google_id";
ALTER TABLE "public"."usuarios" DROP COLUMN "username";
ALTER TABLE "public"."usuarios" ALTER COLUMN "email" SET NOT NULL;
