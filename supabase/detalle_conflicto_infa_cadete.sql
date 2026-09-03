-- ============================================================
-- Detalle de las dos sesiones en conflicto (INFA ADS A / CADETE ADS A,
-- 01/09/2026) antes de decidir si se borran como datos de prueba.
-- Solo lectura.
-- ============================================================

select
  s.id as sesion_id,
  eq.nombre as equipo,
  s.horario_recurrente_id,
  (s.horario_recurrente_id is null) as es_puntual,
  s.fecha_hora,
  s.duracion_minutos,
  s.estado,
  c.nombre as cancha,
  p.nombre as pabellon,
  pa.nombre as entrenador_asignado,
  pr.nombre as entrenador_real,
  s.conflicto_aviso,
  s.created_at
from sesiones s
join equipos eq on eq.id = s.equipo_id
join canchas c on c.id = s.cancha_id
join pabellones p on p.id = c.pabellon_id
left join perfiles pa on pa.id = s.entrenador_asignado_id
left join perfiles pr on pr.id = s.entrenador_real_id
where s.id in ('ccca20f7-2e32-46d7-87f1-3851cb7fbdfa', 'e034d91a-54a6-4677-bd21-c49b5eaa8a19')
order by s.fecha_hora;

-- Si alguna de las dos es planificada (horario_recurrente_id no nulo), esto
-- muestra el horario recurrente completo detrás de ella — para saber si es
-- un horario "de verdad" del equipo o algo creado al vuelo en pruebas.
select
  h.id as horario_id,
  eq.nombre as equipo,
  h.dia_semana,
  h.hora_inicio,
  h.duracion_minutos,
  h.vigente_desde,
  h.vigente_hasta,
  ph.nombre as entrenador_habitual,
  h.created_at
from horarios_recurrentes h
join equipos eq on eq.id = h.equipo_id
left join perfiles ph on ph.id = h.entrenador_habitual_id
where h.id in (
  select horario_recurrente_id from sesiones
  where id in ('ccca20f7-2e32-46d7-87f1-3851cb7fbdfa', 'e034d91a-54a6-4677-bd21-c49b5eaa8a19')
    and horario_recurrente_id is not null
);
