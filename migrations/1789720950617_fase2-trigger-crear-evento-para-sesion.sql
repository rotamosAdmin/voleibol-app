-- Up Migration

-- Fase 2 (dual-write) de la #325. Un trigger BEFORE INSERT en sesiones crea
-- (o reutiliza, si ya existe una de una visita anterior de
-- generarSesiones.ts) la fila de eventos correspondiente y fija
-- NEW.evento_id — así cualquier punto que inserte en sesiones queda
-- cubierto sin tocarlo uno a uno: ni crear_entrenamiento_puntual(), ni
-- generarSesiones.ts, ni los fixtures de test que insertan una sesión
-- directamente para preparar un escenario. Las columnas movidas a eventos
-- siguen siendo NOT NULL en sesiones hasta la Fase 3 (contract), así que
-- todo lo demás (cálculo de conflictos, lecturas de app) sigue exactamente
-- igual, apoyado en las columnas de sesiones como siempre. Nada lee todavía
-- de eventos — eso es la Fase 3.
CREATE OR REPLACE FUNCTION "public"."crear_evento_para_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_evento_id uuid;
begin
  if new.evento_id is not null then
    return new;
  end if;

  -- Reutiliza el evento ya generado por una visita anterior para esta misma
  -- ocurrencia de horario planificado (mismo criterio que
  -- sesiones_horario_fecha_unica). Para un puntual (horario_planificado_id
  -- null) esta búsqueda nunca encuentra nada — NULL no es igual a NULL — y
  -- se crea siempre uno nuevo más abajo, que es lo correcto.
  if new.horario_planificado_id is not null then
    select id into v_evento_id
      from eventos
     where horario_planificado_id = new.horario_planificado_id
       and fecha_hora = new.fecha_hora;
  end if;

  if v_evento_id is null then
    insert into eventos (
      tipo, equipo_id, cancha_id, horario_planificado_id, fecha_hora, duracion_minutos, estado, motivo_cancelacion
    ) values (
      'entrenamiento', new.equipo_id, new.cancha_id, new.horario_planificado_id, new.fecha_hora, new.duracion_minutos,
      case when new.estado = 'cancelada' then 'cancelado' else 'pendiente' end,
      new.motivo_cancelacion
    )
    on conflict (horario_planificado_id, fecha_hora) do nothing
    returning id into v_evento_id;
  end if;

  -- Ventana de carrera: otra transacción concurrente creó el mismo evento
  -- entre el select de arriba y este insert (ON CONFLICT DO NOTHING no
  -- devolvió fila). Se recupera el suyo en vez de fallar.
  if v_evento_id is null then
    select id into v_evento_id
      from eventos
     where horario_planificado_id = new.horario_planificado_id
       and fecha_hora = new.fecha_hora;
  end if;

  new.evento_id := v_evento_id;
  return new;
end;
$$;

ALTER FUNCTION "public"."crear_evento_para_sesion"() OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."crear_evento_para_sesion"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."crear_evento_para_sesion"() TO "service_role";

CREATE OR REPLACE TRIGGER "al_crear_sesion_generar_evento" BEFORE INSERT ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."crear_evento_para_sesion"();

-- Down Migration

DROP TRIGGER "al_crear_sesion_generar_evento" ON "public"."sesiones";

DROP FUNCTION "public"."crear_evento_para_sesion"();
