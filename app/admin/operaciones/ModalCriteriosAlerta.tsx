/**
 * Contenido informativo (sin lógica ni escritura) del modal "Criterios de
 * alerta" — issue #336: "entrenamiento insuficiente en la semana"
 * (`lib/operaciones/detectarAlertasEntrenamientoInsuficiente.ts`) y, desde la
 * feature #585, "invitación no aceptada"
 * (`lib/operaciones/detectarAlertasInvitacionNoAceptada.ts`) y, desde la
 * feature #769, "acta irregular" (`lib/competiciones/actaIrregular.ts`) y,
 * desde la feature #601, "partido sin resultado"
 * (`lib/competiciones/actualizarPartidosJugados.ts`).
 * Explica en lenguaje llano, sin nombrar tablas ni funciones, cuándo salta y
 * cuándo no, para que un admin pueda decidir si el criterio le sirve o hace
 * falta pedir un cambio — no hay ningún mínimo configurable en la app aparte
 * del propio horario semanal de cada equipo.
 */
export default function ModalCriteriosAlerta() {
  return (
    <div className="flex flex-col gap-3 text-sm font-body text-ink">
      <p>
        Cada vez que se abre esta bandeja, la aplicación compara, equipo por
        equipo, cuántos entrenamientos tenía planificados esta semana (según
        su horario habitual) frente a cuántos aparecen ya registrados —
        contando desde el lunes hasta <strong>ayer</strong> (hoy nunca
        cuenta, para no avisar de una sesión que todavía no tocaba). Si el
        equipo va por detrás de su propio horario, salta la alerta.
      </p>

      <div>
        <p className="font-medium text-ink">No salta si:</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-text-secondary">
          <li>El equipo no tiene un horario semanal definido — no hay con qué comparar.</li>
          <li>Una sesión futura se cancela con antelación: ya queda justificada.</li>
          <li>Es lunes: todavía no ha pasado ningún día de la semana que comprobar.</li>
        </ul>
      </div>

      <div>
        <p className="font-medium text-ink">Puede saltar sin que el equipo haya entrenado realmente de menos, si:</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-text-secondary">
          <li>El entrenador no ha abierto la app ese día — la sesión no llega a registrarse aunque el entrenamiento se celebrara.</li>
          <li>Se cancela una sesión ya registrada el mismo día, sea cual sea el motivo (entrenador, pabellón, clima, material, deportistas…).</li>
        </ul>
      </div>

      <p className="text-text-secondary">
        Hoy no existe ningún mínimo semanal configurable aparte del propio
        horario de cada equipo — si este criterio no encaja con la realidad
        del club, hace falta pedirlo como cambio.
      </p>

      <p>
        <strong>Invitación no aceptada:</strong> al abrir esta bandeja, salta
        una alerta por cada persona que tiene cuenta desde hace 30 días o más
        y nunca ha entrado en la aplicación. No se borra nada solo: decide si
        reenviarle la invitación, darla de baja o suprimir sus datos desde su
        ficha en Personas. Una vez resuelta, no vuelve a saltar para esa
        persona.
      </p>

      <p>
        <strong>Acta irregular:</strong> al sincronizar una competición con
        su federación, salta una alerta por cada partido que la federación da
        por terminado sin que ningún equipo haya ganado 3 sets (por ejemplo,
        0-0). Ese partido no se da por finalizado: sigue con el botón de
        actualizar el resultado hasta que la federación corrija el acta.
        Avísala y vuelve a cargarlo más adelante. Una vez resuelta, no vuelve
        a saltar para ese partido.
      </p>

      <p>
        <strong>Partido sin resultado:</strong> tras cada partido que se
        sincroniza con una federación, la aplicación busca su resultado sola
        a las 2 horas de empezar, a las 2 horas y media y a las 3 horas. Si
        después del último intento sigue sin resultado (la federación aún no
        lo ha publicado), salta una alerta para que lo actualices a mano más
        tarde desde Partidos o «Hoy en el club». Una vez resuelta, no vuelve
        a saltar para ese partido.
      </p>
    </div>
  )
}
