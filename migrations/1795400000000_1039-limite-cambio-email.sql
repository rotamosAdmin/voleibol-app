-- Up Migration

-- Techdebt #1039 (auditoría de seguridad #1033): límite de solicitudes de
-- cambio de email. Cada solicitud admitida deja dos filas en
-- `intentos_acceso`: una por cuenta (`cambio_email`, `identificador_hash` =
-- sha256 de `cambio_email:<usuario_id>`) y otra por dirección de destino
-- (`cambio_email_destino`, sha256 de `cambio_email_destino:<email en
-- minúsculas>`), para que ni una cuenta ni varias llenen un buzón ajeno de
-- correos. Sin IP (`ip_hash` NULL) ni `bloqueado_hasta`. Se conservan 24
-- horas como el resto de la tabla (compliance/09): la lógica vive en
-- lib/auth/limiteIntentos.ts.
ALTER TABLE "public"."intentos_acceso"
    DROP CONSTRAINT "intentos_acceso_tipo_check",
    ADD CONSTRAINT "intentos_acceso_tipo_check" CHECK (("tipo" = ANY (ARRAY['fallo_login'::"text", 'bloqueo_login'::"text", 'recuperacion'::"text", 'cambio_email'::"text", 'cambio_email_destino'::"text"])));

-- Down Migration

DELETE FROM "public"."intentos_acceso" WHERE "tipo" IN ('cambio_email', 'cambio_email_destino');
ALTER TABLE "public"."intentos_acceso"
    DROP CONSTRAINT "intentos_acceso_tipo_check",
    ADD CONSTRAINT "intentos_acceso_tipo_check" CHECK (("tipo" = ANY (ARRAY['fallo_login'::"text", 'bloqueo_login'::"text", 'recuperacion'::"text"])));
