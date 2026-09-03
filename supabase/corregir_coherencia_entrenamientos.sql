-- ============================================================
-- Corrección: coherencia entre horarios planificados, entrenamientos
-- puntuales y las sesiones/avisos generados a partir de ellos
-- ============================================================
-- Ejecuta EXACTAMENTE las mismas cuatro comprobaciones que
-- `diagnostico_coherencia_entrenamientos.sql` (revísalo primero) y corrige
-- cada una. Seguro de re-ejecutar: si ya no queda nada que corregir en una
-- categoría, esa parte no afecta a ninguna fila. Envuelto en una
-- transacción — si cualquier sentencia falla, no se aplica nada. Muestra
-- por consola (pestaña "Messages" del SQL Editor de Supabase) cuántas
-- filas ha tocado cada categoría.
--
-- Recomendado: ejecutar diagnostico_coherencia_entrenamientos.sql antes y
-- después de este script, para confirmar qué se ha corregido y que no
-- queda nada pendiente.
-- ============================================================

begin;

do $$
declare
  v_n integer;
begin
  -- 1) Sesiones planificadas 'pendiente' desincronizadas del entrenador
  --    habitual del horario, sin reasignación manual de por medio.
  update sesiones s
     set entrenador_asignado_id = h.entrenador_habitual_id,
         entrenador_real_id = h.entrenador_habitual_id
    from horarios_recurrentes h
   where h.id = s.horario_recurrente_id
     and s.estado = 'pendiente'
     and s.entrenador_real_id is not distinct from s.entrenador_asignado_id
     and s.entrenador_asignado_id is distinct from h.entrenador_habitual_id;
  get diagnostics v_n = row_count;
  raise notice '1) Sesiones planificadas resincronizadas con el entrenador habitual: %', v_n;

  -- 2) Ocurrencias canceladas huérfanas (ya con sesión materializada para esa fecha).
  delete from horarios_ocurrencias_canceladas hoc
   where exists (
     select 1 from sesiones s2
     where s2.horario_recurrente_id = hoc.horario_recurrente_id
       and (s2.fecha_hora at time zone 'Europe/Madrid')::date = hoc.fecha
   );
  get diagnostics v_n = row_count;
  raise notice '2) Ocurrencias canceladas huérfanas borradas: %', v_n;

  -- 3) Incidencias de conflicto_horario abiertas cuyo conflicto ya no existe.
  --    Se marca el origen como automático para que registrar_resolucion_incidencia()
  --    no las atribuya a quien ejecuta este script, igual que hacen
  --    cancelar_entrenamiento()/borrar_horario_recurrente()/borrar_entrenamiento_puntual().
  perform set_config('app.origen_incidencia', 'automatico', true);
  update incidencias i
     set estado = 'resuelta'
    from sesiones s3
   where s3.id = i.sesion_id
     and i.tipo = 'conflicto_horario'
     and i.estado = 'abierta'
     and not sesion_sigue_en_conflicto(s3.id);
  get diagnostics v_n = row_count;
  raise notice '3) Incidencias de conflicto obsoletas resueltas: %', v_n;

  -- 4) Avisos de conflicto huérfanos CUYO SOLAPAMIENTO YA NO EXISTE (sin
  --    incidencia abierta que los respalde, y sesion_sigue_en_conflicto()
  --    da false). Se ejecuta DESPUÉS del paso 3 a propósito: las
  --    incidencias resueltas en el paso anterior dejan aquí más avisos
  --    huérfanos que limpiar.
  --    Deliberadamente NO toca la categoría "aviso_conflicto_sin_incidencia"
  --    del diagnóstico (solapamiento que SIGUE existiendo sin incidencia)
  --    — esa requiere revisión manual, no se corrige aquí.
  update sesiones s4
     set conflicto_aviso = null
   where s4.conflicto_aviso is not null
     and s4.estado <> 'cancelada'
     and not exists (
       select 1 from incidencias i2
       where i2.sesion_id = s4.id and i2.tipo = 'conflicto_horario' and i2.estado = 'abierta'
     )
     and not sesion_sigue_en_conflicto(s4.id);
  get diagnostics v_n = row_count;
  raise notice '4) Avisos de conflicto resueltos y limpiados en sesiones: %', v_n;
end $$;

commit;
