-- Up Migration

-- Issue #501: FMVBAdapter.listCompetitions() ya solo trae grupos en los que
-- participa algún equipo del club (issue #360, vía getEquiposByClubDeVoley),
-- pero no distinguía a qué tipo de competición de la federación pertenece
-- cada uno (Federadas, Copa CAM, Copa Federación...) — todos caían en la
-- misma lista plana del selector de FormularioCompeticion. FMVB ya devuelve
-- ese nombre (tipoCompeticion) en getDatosGrupoCompeticion, comprobado contra
-- la API real; no hace falta llamar a getTiposCompeticion/getCompeticiones.
-- Texto libre del proveedor, igual criterio que categoria/genero/division/
-- grupo (ninguna de esas columnas tiene catálogo propio tampoco) — NULL en
-- catalogo_competiciones_proveedor para proveedores sin este concepto
-- (ManualAdapter/CSVAdapter, que ni siquiera tienen catálogo).
ALTER TABLE "public"."catalogo_competiciones_proveedor" ADD COLUMN "tipo_competicion" "text";
ALTER TABLE "public"."competiciones" ADD COLUMN "tipo_competicion" "text";

-- Los enlaces ya sincronizados contra FMVB antes de esta issue no tienen
-- este dato: se asumen de tipo "Federadas" (tipoCompeticionId 1 de la
-- federación), que era el único tipo posible cuando se crearon (decisión
-- explícita del usuario en el plan de la #501). No se backfillea
-- catalogo_competiciones_proveedor: es solo una caché que se regenera en la
-- siguiente "Actualizar catálogo", sin efecto visible mientras tanto.
UPDATE "public"."competiciones" c
   SET "tipo_competicion" = 'Federadas'
  FROM "public"."proveedores_competicion" pc
 WHERE pc."id" = c."proveedor_id"
   AND pc."adaptador" = 'fmvb'
   AND c."tipo_competicion" IS NULL;

-- Down Migration

ALTER TABLE "public"."competiciones" DROP COLUMN "tipo_competicion";
ALTER TABLE "public"."catalogo_competiciones_proveedor" DROP COLUMN "tipo_competicion";
