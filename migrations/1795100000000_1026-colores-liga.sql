-- Up Migration

-- Feature #1026: la página pública del acta de un partido de liga lleva la
-- identidad de la liga (logotipo, nombre y colores), no la del club que la
-- organiza. Cada liga guarda dos colores opcionales, `#RRGGBB` en mayúsculas;
-- sin ellos, la página usa la paleta de serie de la app. Columnas nuevas y
-- nulas: no hay datos que validar.
ALTER TABLE "public"."proveedores_competicion"
    ADD COLUMN "color_primario" "text",
    ADD COLUMN "color_secundario" "text",
    ADD CONSTRAINT "proveedores_competicion_color_primario_check" CHECK (("color_primario" ~ '^#[0-9A-F]{6}$'::"text")),
    ADD CONSTRAINT "proveedores_competicion_color_secundario_check" CHECK (("color_secundario" ~ '^#[0-9A-F]{6}$'::"text"));

-- Down Migration

ALTER TABLE "public"."proveedores_competicion"
    DROP CONSTRAINT "proveedores_competicion_color_secundario_check",
    DROP CONSTRAINT "proveedores_competicion_color_primario_check",
    DROP COLUMN "color_secundario",
    DROP COLUMN "color_primario";
