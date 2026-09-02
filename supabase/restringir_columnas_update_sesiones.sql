-- ============================================================
-- Deuda técnica #50: UPDATE de `sesiones` sin restricción de
-- columnas (PASO ÚNICO — no requiere despliegue de código previo)
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama techdebt/50-politica-rls-sin-restriccion).
--
-- Problema:
--   La política "Solo quien lleva la sesión ahora mismo puede editarla"
--   (UPDATE sobre sesiones) solo comprueba entrenador_real_id = auth.uid()
--   OR es_admin() — una condición de fila. RLS no puede comparar OLD/NEW
--   dentro de USING/WITH CHECK, así que no puede restringir columnas por sí
--   sola. Combinado con el GRANT ALL por defecto de Supabase, un
--   entrenador_real_id autenticado podía en teoría hacer .update() sobre
--   CUALQUIER columna de su propia sesión (equipo_id, cancha_id,
--   fecha_hora, entrenador_asignado_id, motivo_cancelacion, etc.) desde el
--   cliente, saltándose la lógica de reasignar_sesion()/
--   cancelar_entrenamiento() (permisos ampliados, registro en
--   historial_reasignaciones/historial_cancelaciones). Ver issue #50.
--
-- Qué hace:
--   Estrecha el privilegio de UPDATE a nivel de columna a las que la
--   aplicación realmente escribe por .update() directo desde el cliente
--   (auditado en app/entrenador/sesion/[id]/page.tsx y PantallaSesion.tsx):
--   balones_recibidos, balones_perdidos, balones_recibidos_confirmado,
--   nota_horario_real, y estado (las dos transiciones sin RPC propia:
--   pendiente→en_curso al abrir la sesión, y →finalizada al finalizar).
--   El resto de columnas deja de ser alcanzable por UPDATE directo del
--   cliente para los roles anon/authenticated.
--
-- Por qué no afecta a las RPC SECURITY DEFINER existentes:
--   cancelar_entrenamiento(), deshacer_cancelacion_entrenamiento(),
--   reasignar_sesion(), actualizar_balones_automatico(),
--   borrar_entrenamiento_puntual() y borrar_horario_recurrente() corren con
--   los privilegios de su owner (postgres), no con los del rol que las
--   invoca — no están sujetas a este GRANT de columnas, igual que ya no
--   están sujetas a la policy de RLS.
--
-- Por qué no afecta a las pantallas de admin:
--   Ninguna pantalla de admin escribe `sesiones` con .update() directo
--   (confirmado por auditoría de código, ver conversación de la issue #50)
--   — todas las escrituras admin sobre sesiones pasan por las RPC
--   anteriores.
--
-- `estado` queda deliberadamente fuera de la restricción (alcance mínimo,
-- "Opción A" de la auditoría): no existe hoy ninguna RPC para las
-- transiciones pendiente→en_curso / →finalizada, y sacarla habría roto
-- abrir/finalizar un entrenamiento sin antes crear esas RPC. El riesgo
-- residual (poner `estado` en un valor inesperado sin pasar por
-- cancelar_entrenamiento) queda anotado como posible ampliación futura.
--
-- Rollback: restaurar el GRANT ALL original sobre UPDATE (sin restricción
-- de columnas), comentado justo debajo.
--
-- Seguro de re-ejecutar: REVOKE/GRANT son idempotentes (repetirlos no
-- cambia el resultado). Envuelto en una transacción — si una sentencia
-- falla, no se aplica nada.
-- ============================================================

begin;

-- Rollback: descomentar para restaurar el UPDATE sin restricción de columnas.
-- grant update on table "public"."sesiones" to "anon";
-- grant update on table "public"."sesiones" to "authenticated";

revoke update on table "public"."sesiones" from "anon";
revoke update on table "public"."sesiones" from "authenticated";

grant update("balones_recibidos", "balones_perdidos", "balones_recibidos_confirmado", "nota_horario_real", "estado")
  on table "public"."sesiones" to "anon";
grant update("balones_recibidos", "balones_perdidos", "balones_recibidos_confirmado", "nota_horario_real", "estado")
  on table "public"."sesiones" to "authenticated";

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
