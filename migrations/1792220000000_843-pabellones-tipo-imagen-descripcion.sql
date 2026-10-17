-- Up Migration

-- Feature #843: el listado de pabellones distingue el tipo de instalación
-- (pabellón cubierto o pista exterior), muestra una imagen y una descripción
-- de cada uno. Los tres son aditivos: los pabellones existentes quedan como
-- 'pabellon', sin imagen y sin descripción. La imagen es la URL pública del
-- bucket `club` (como el escudo o el logotipo de un patrocinador).
ALTER TABLE "public"."pabellones"
    ADD COLUMN "tipo" "text" DEFAULT 'pabellon' NOT NULL,
    ADD COLUMN "descripcion" "text",
    ADD COLUMN "imagen_url" "text",
    ADD CONSTRAINT "pabellones_tipo_valido" CHECK (("tipo" = ANY (ARRAY['pabellon'::"text", 'exterior'::"text"]))),
    ADD CONSTRAINT "pabellones_descripcion_longitud" CHECK (("descripcion" IS NULL) OR (char_length("descripcion") <= 500));

-- Down Migration

ALTER TABLE "public"."pabellones"
    DROP CONSTRAINT "pabellones_descripcion_longitud",
    DROP CONSTRAINT "pabellones_tipo_valido",
    DROP COLUMN "imagen_url",
    DROP COLUMN "descripcion",
    DROP COLUMN "tipo";
