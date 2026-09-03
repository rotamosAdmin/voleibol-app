-- ============================================================
-- Diagnóstico: coherencia entre horarios planificados, entrenamientos
-- puntuales y las sesiones/avisos generados a partir de ellos
-- ============================================================
-- Solo lectura — seguro de ejecutar en cualquier momento, no modifica nada.
-- Pensado para revisar restos de las pruebas manuales del bug #71 (cambio
-- de entrenador de un horario planificado) y del bug de "Entrenador
-- principal: Sin asignar" en el cuadrante, pero cubre cinco categorías de
-- incoherencia independientes entre sí.
--
-- Cómo usarlo: ejecútalo en el SQL Editor de Supabase. Devuelve una única
-- tabla con todas las filas encontradas (puede estar vacía — eso es lo
-- esperado si todo está coherente). Revisa el resultado antes de ejecutar
-- `corregir_coherencia_entrenamientos.sql`, que corrige exactamente estas
-- mismas categorías con la misma lógica.
--
-- Categorías:
--   1) sesion_entrenador_desincronizado — una sesión de un horario
--      planificado sigue 'pendiente' con el entrenador antiguo, aunque el
--      horario ya tiene otro entrenador habitual, y nadie la reasignó a
--      mano (entrenador_real_id sigue igual que entrenador_asignado_id).
--      Es justo el patrón que dejaba el bug #71 antes de corregirse: si
--      volviste a probar el cambio de entrenador varias veces antes de que
--      el fix estuviera desplegado, puede haber quedado más de una.
--   2) ocurrencia_cancelada_huerfana — fila en
--      horarios_ocurrencias_canceladas para una fecha que YA tiene una
--      sesión materializada de ese mismo horario. Debería haberse borrado
--      al generar la sesión (asegurarSesionesDeHoy()); si sigue ahí, la
--      sesión ya materializada es la única fuente de verdad real y la fila
--      es puro ruido (ver docs/DATABASE.md, tabla
--      horarios_ocurrencias_canceladas).
--   3) incidencia_conflicto_obsoleta — incidencia de tipo
--      'conflicto_horario' que sigue 'abierta' aunque el solapamiento que
--      la originó ya no existe (sesion_sigue_en_conflicto() da false).
--      Puede pasar si se borró o canceló a mano, con SQL directo durante
--      pruebas, uno de los dos entrenamientos en conflicto, sin pasar por
--      las RPC (cancelar_entrenamiento, borrar_horario_recurrente, etc.)
--      que resuelven la incidencia como efecto colateral.
--   4) aviso_conflicto_resuelto_no_limpiado — sesión con `conflicto_aviso`
--      puesto, sin ninguna incidencia de conflicto_horario abierta que lo
--      respalde, Y el solapamiento que lo originó ya no existe
--      (sesion_sigue_en_conflicto() da false) — huella visual de un
--      conflicto ya resuelto por otra vía. Segura de limpiar.
--   5) conflicto_activo_sin_incidencia_abierta — dos sesiones siguen
--      solapadas de verdad en la misma cancha y horario, y NINGUNA de las
--      dos tiene una incidencia de conflicto_horario abierta que lo
--      trackee. Ojo: por diseño, cuando se detecta un conflicto solo la
--      sesión que se crea "después" recibe su propia incidencia — la otra
--      parte del solapamiento nunca tiene la suya propia, y eso es
--      normal, no un bug. Por eso esta categoría comprueba la PAREJA
--      completa (una fila por cada par de sesiones en conflicto) en vez
--      de cada sesión por separado: solo aparece si de verdad no queda
--      ningún rastro abierto del conflicto en ningún lado (por ejemplo,
--      si alguien marcó "resuelta" la incidencia sin arreglar el
--      solapamiento real). Requiere revisión manual — el script de
--      corrección NO la toca.
-- ============================================================

select categoria, descripcion, tabla, id_principal, detalle
from (
  -- 1) Sesión planificada desincronizada del entrenador habitual del horario
  select
    'sesion_entrenador_desincronizado' as categoria,
    'Sesión pendiente con el entrenador antiguo; el horario ya tiene otro entrenador habitual y no hubo reasignación manual' as descripcion,
    'sesiones' as tabla,
    s.id as id_principal,
    format(
      'Equipo %s · %s · entrenador actual: %s · debería ser: %s (horario %s)',
      eq.nombre,
      to_char(s.fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'),
      coalesce(pa.nombre, 'sin asignar'),
      coalesce(ph.nombre, 'sin asignar'),
      h.id
    ) as detalle
  from sesiones s
  join horarios_recurrentes h on h.id = s.horario_recurrente_id
  join equipos eq on eq.id = s.equipo_id
  left join perfiles pa on pa.id = s.entrenador_asignado_id
  left join perfiles ph on ph.id = h.entrenador_habitual_id
  where s.estado = 'pendiente'
    and s.entrenador_real_id is not distinct from s.entrenador_asignado_id
    and s.entrenador_asignado_id is distinct from h.entrenador_habitual_id

  union all

  -- 2) Ocurrencia cancelada huérfana (ya hay sesión materializada para esa fecha)
  select
    'ocurrencia_cancelada_huerfana',
    'Fila de horarios_ocurrencias_canceladas para una fecha que ya tiene sesión materializada — debería haberse borrado al generarla',
    'horarios_ocurrencias_canceladas',
    hoc.horario_recurrente_id,
    format('Equipo %s · fecha %s · sesión ya generada: %s', eq2.nombre, hoc.fecha, s2.id)
  from horarios_ocurrencias_canceladas hoc
  join horarios_recurrentes h2 on h2.id = hoc.horario_recurrente_id
  join equipos eq2 on eq2.id = h2.equipo_id
  join sesiones s2
    on s2.horario_recurrente_id = hoc.horario_recurrente_id
   and (s2.fecha_hora at time zone 'Europe/Madrid')::date = hoc.fecha

  union all

  -- 3) Incidencia de conflicto_horario abierta cuyo conflicto ya no existe
  select
    'incidencia_conflicto_obsoleta',
    'Incidencia de conflicto de horario sigue abierta pero el solapamiento ya no existe',
    'incidencias',
    i.id,
    format('Sesión %s · equipo %s · abierta desde %s', i.sesion_id, eq3.nombre, i.fecha_hora)
  from incidencias i
  join sesiones s3 on s3.id = i.sesion_id
  join equipos eq3 on eq3.id = s3.equipo_id
  where i.tipo = 'conflicto_horario'
    and i.estado = 'abierta'
    and not sesion_sigue_en_conflicto(s3.id)

  union all

  -- 4) Aviso de conflicto huérfano cuyo solapamiento YA NO existe (limpieza segura)
  select
    'aviso_conflicto_resuelto_no_limpiado',
    'La sesión muestra un aviso de conflicto sin incidencia abierta que lo respalde, y el solapamiento ya no existe — resto visual seguro de limpiar',
    'sesiones',
    s4.id,
    format('Equipo %s · %s · aviso: %s', eq4.nombre, to_char(s4.fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI'), s4.conflicto_aviso)
  from sesiones s4
  join equipos eq4 on eq4.id = s4.equipo_id
  where s4.conflicto_aviso is not null
    and s4.estado <> 'cancelada'
    and not exists (
      select 1 from incidencias i2
      where i2.sesion_id = s4.id and i2.tipo = 'conflicto_horario' and i2.estado = 'abierta'
    )
    and not sesion_sigue_en_conflicto(s4.id)

  union all

  -- 5) Pareja de sesiones que sigue solapada de verdad, sin incidencia
  --    abierta en NINGUNA de las dos (una fila por pareja, no por sesión)
  select
    'conflicto_activo_sin_incidencia_abierta',
    'Dos sesiones siguen solapadas en la misma cancha y horario, y ninguna de las dos tiene una incidencia de conflicto_horario abierta que lo trackee — revisar a mano (¿se marcó "resuelta" por error, o nunca llegó a crearse?)',
    'sesiones',
    s5.id,
    format(
      '%s (equipo %s) solapa con %s (equipo %s) · %s',
      s5.id, eq5.nombre, s6.id, eq6.nombre,
      to_char(s5.fecha_hora at time zone 'Europe/Madrid', 'DD/MM/YYYY HH24:MI')
    )
  from sesiones s5
  join sesiones s6
    on s6.cancha_id = s5.cancha_id
   and s6.id <> s5.id
   and s6.estado <> 'cancelada'
   and s6.fecha_hora < s5.fecha_hora + make_interval(mins => coalesce(s5.duracion_minutos, 90))
   and s5.fecha_hora < s6.fecha_hora + make_interval(mins => coalesce(s6.duracion_minutos, 90))
  join equipos eq5 on eq5.id = s5.equipo_id
  join equipos eq6 on eq6.id = s6.equipo_id
  where s5.estado <> 'cancelada'
    and s5.id < s6.id -- una sola fila por pareja, no dos
    and not exists (
      select 1 from incidencias i3
      where i3.sesion_id in (s5.id, s6.id) and i3.tipo = 'conflicto_horario' and i3.estado = 'abierta'
    )
) hallazgos
order by categoria, detalle;
