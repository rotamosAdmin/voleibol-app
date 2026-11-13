-- Up Migration

-- Feature #1084: un cambio del correo de acceso se aprueba primero desde el
-- buzón de quien lo pide (lib/auth/cambioEmail.ts) y después lo confirma la
-- dirección nueva. El enlace de aprobación es un token más de
-- `tokens_credencial` (24 horas, un solo uso), con el correo pedido en
-- `email_nuevo`, igual que el de confirmación (`cambio_email`).
ALTER TABLE "public"."tokens_credencial"
    DROP CONSTRAINT "tokens_credencial_tipo_check",
    ADD CONSTRAINT "tokens_credencial_tipo_check" CHECK (("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text", 'cambio_email'::"text", 'aprobacion_cambio_email'::"text", 'segundo_factor'::"text"]))),
    DROP CONSTRAINT "tokens_credencial_email_nuevo_chk",
    ADD CONSTRAINT "tokens_credencial_email_nuevo_chk" CHECK (((("tipo" = ANY (ARRAY['cambio_email'::"text", 'aprobacion_cambio_email'::"text"]))) = ("email_nuevo" IS NOT NULL)));

-- Down Migration

DELETE FROM "public"."tokens_credencial" WHERE "tipo" = 'aprobacion_cambio_email';

ALTER TABLE "public"."tokens_credencial"
    DROP CONSTRAINT "tokens_credencial_email_nuevo_chk",
    ADD CONSTRAINT "tokens_credencial_email_nuevo_chk" CHECK ((("tipo" = 'cambio_email'::"text") = ("email_nuevo" IS NOT NULL))),
    DROP CONSTRAINT "tokens_credencial_tipo_check",
    ADD CONSTRAINT "tokens_credencial_tipo_check" CHECK (("tipo" = ANY (ARRAY['recuperacion'::"text", 'invitacion'::"text", 'cambio_email'::"text", 'segundo_factor'::"text"])));
