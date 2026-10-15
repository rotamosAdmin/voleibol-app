-- Up Migration

-- Feature #819: «Orden aleatorio» de Ajustes › Patrocinadores. Activado, el
-- login (#813), la cabecera (#814) y el pie (#815) muestran los patrocinadores
-- activos en un orden distinto en cada carga; desactivado (por defecto, el
-- comportamiento de la #812), en su `orden`. Lo escribe solo `gestionarClub`
-- (app/admin/ajustes/patrocinadores/actions.ts) bajo la policy "Solo admin
-- gestiona clubes", como el resto de columnas de configuración de `clubes`.
ALTER TABLE "public"."clubes"
    ADD COLUMN "patrocinadores_orden_aleatorio" boolean DEFAULT false NOT NULL;

-- Down Migration

ALTER TABLE "public"."clubes" DROP COLUMN "patrocinadores_orden_aleatorio";
