-- Up Migration

-- Histórico de cierres automáticos de sesiones (issue #32): cuando pasan
-- más de 60 minutos de la hora de finalización de un entrenamiento y nadie
-- lo ha finalizado, lib/cerrarSesionesVencidas.ts lo marca 'finalizada' e
-- inserta aquí una fila. La sola existencia de la fila es la prueba
-- auditable de que el cierre no lo hizo el entrenador — por eso vive en su
-- propio histórico (mismo patrón que historial_cancelaciones/
-- historial_reasignaciones/historial_balones) en vez de en un campo de
-- texto libre sobre la propia sesión.
CREATE TABLE "public"."historial_cierres_automaticos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "sesion_id" uuid NOT NULL REFERENCES "public"."sesiones"("id") ON DELETE CASCADE,
  "comentario" text NOT NULL,
  "fecha_hora" timestamp with time zone NOT NULL DEFAULT now()
);

-- Solo se escribe/lee vía lib/db/ (driver Postgres directo, dueño de las
-- tablas, ajeno a RLS) desde app/api/cerrar-sesiones-vencidas — ni anon ni
-- authenticated (PostgREST) deben poder ver ni una fila de esta tabla.
ALTER TABLE "public"."historial_cierres_automaticos" ENABLE ROW LEVEL SECURITY;

CREATE INDEX "historial_cierres_automaticos_sesion_id_idx"
  ON "public"."historial_cierres_automaticos" ("sesion_id");

-- Down Migration

DROP TABLE "public"."historial_cierres_automaticos";