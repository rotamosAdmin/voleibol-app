-- Up Migration

-- Issue #438 (Integración con Google Maps): un partido visitante ya tenía
-- `lugar` (texto libre, nombre del pabellón rival + ciudad), pero no una
-- dirección postal real con la que construir un enlace de "Cómo llegar" —
-- a diferencia de un partido/entrenamiento en casa, que sí la tiene vía
-- `pabellones.direccion`. No se reutiliza la tabla `pabellones` para esto:
-- esa tabla es solo instalaciones propias del club (con su propia gestión
-- de disponibilidad/cierre, issue #258), y un pabellón rival no encaja ahí.
ALTER TABLE "public"."partidos" ADD COLUMN "direccion" "text";

-- Down Migration

ALTER TABLE "public"."partidos" DROP COLUMN "direccion";
