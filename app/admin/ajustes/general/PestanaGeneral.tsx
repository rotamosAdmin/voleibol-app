'use client'

import { useState, type ReactNode } from 'react'
import { CalendarDays, Clock, Globe, Info, Save, type LucideIcon } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS,
  DURACION_ENTRENAMIENTO_MINIMA_MINUTOS,
  validarDuracionEntrenamiento,
} from '@/lib/duracionEntrenamiento'
import { guardarAjustesGenerales } from './actions'
import { useAvisoCambiosSinGuardar } from '@/lib/useAvisoCambiosSinGuardar'

const AVISO_SALIR = 'Tienes cambios sin guardar en General. ¿Salir y descartarlos?'

const CLASE_CAMPO = 'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink'

type PestanaGeneralProps = {
  duracionEntrenamientoMinutos: number
  /** "Europe/Madrid (GMT+02:00)", calculada en el servidor. */
  zonaHoraria: string
}

/**
 * Ajustes › General (feature #674, épica #669 · mockup
 * `docs/mockups/adjustments/General_Desktop.png`). Solo lo que tiene efecto
 * real: la zona horaria (fija, de solo lectura hasta que sea configurable) y
 * el idioma (solo español) se muestran sin poder cambiarse; la duración por
 * defecto de un entrenamiento se edita y se guarda con "Guardar cambios".
 * Sin "Antelación máxima de cancelación" (esa regla no existe) ni
 * "Organizaciones de competición" (son de Temporadas).
 */
export default function PestanaGeneral({ duracionEntrenamientoMinutos, zonaHoraria }: PestanaGeneralProps) {
  const [guardada, setGuardada] = useState(duracionEntrenamientoMinutos)
  const [duracion, setDuracion] = useState(String(duracionEntrenamientoMinutos))
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)

  const validacion = validarDuracionEntrenamiento(duracion)
  const hayCambios = !validacion.ok || validacion.minutos !== guardada
  useAvisoCambiosSinGuardar(hayCambios, AVISO_SALIR)

  // Misma validación que la acción, en vivo; la del servidor prevalece si llega.
  const errorDuracion = errorServidor ?? (validacion.ok ? undefined : validacion.error)

  async function guardar() {
    if (guardando || !validacion.ok) return
    setGuardando(true)
    setResultado(null)
    try {
      const respuesta = await guardarAjustesGenerales({ duracionEntrenamientoMinutos: validacion.minutos })
      if (respuesta.ok) {
        setGuardada(respuesta.duracionEntrenamientoMinutos)
        setDuracion(String(respuesta.duracionEntrenamientoMinutos))
        setErrorServidor(null)
        setResultado({ ok: true, texto: 'Cambios guardados. La nueva duración se aplicará a los entrenamientos que se creen a partir de ahora.' })
      } else {
        setErrorServidor(respuesta.errorDuracion ?? null)
        setResultado({ ok: false, texto: respuesta.error })
      }
    } catch {
      setResultado({ ok: false, texto: 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.' })
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="border-b border-line pb-4">
        <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Configuración general</h2>
        <p className="mt-1 text-sm font-body text-text-secondary">Ajusta los parámetros generales de funcionamiento de la aplicación.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2">
        <Bloque
          Icono={Clock}
          id="ajuste-zona-horaria"
          titulo="Zona horaria"
          descripcion="Se utiliza para los calendarios, entrenamientos y notificaciones."
          ayuda="Es la misma para todo el club y por ahora no se puede cambiar."
          className="border-b border-line md:pr-6"
        >
          <select id="ajuste-zona-horaria" disabled value={zonaHoraria} className={`${CLASE_CAMPO} disabled:bg-marfil`}>
            <option value={zonaHoraria}>{zonaHoraria}</option>
          </select>
        </Bloque>

        <Bloque
          Icono={Globe}
          id="ajuste-idioma"
          titulo="Idioma"
          descripcion="Idioma por defecto de la aplicación. (Próximamente más idiomas)."
          className="border-b border-line md:border-l md:pl-6"
        >
          <select id="ajuste-idioma" disabled value="es" className={`${CLASE_CAMPO} disabled:bg-marfil`}>
            <option value="es">Español</option>
          </select>
        </Bloque>

        <div className="border-b border-line md:col-span-2">
          <Bloque
            Icono={CalendarDays}
            id="ajuste-duracion-entrenamiento"
            titulo="Duración por defecto de entrenamiento"
            descripcion="Tiempo inicial al crear un nuevo entrenamiento."
            ayuda={`Entre ${DURACION_ENTRENAMIENTO_MINIMA_MINUTOS} y ${DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS} minutos. No cambia los entrenamientos ya creados.`}
            error={errorDuracion}
            className="md:w-1/2 md:pr-6"
          >
            <div
              className={`flex h-11 w-full items-center rounded-lg border bg-surface focus-within:border-club ${
                errorDuracion ? 'border-danger' : 'border-line'
              }`}
            >
              <input
                id="ajuste-duracion-entrenamiento"
                type="number"
                inputMode="numeric"
                min={DURACION_ENTRENAMIENTO_MINIMA_MINUTOS}
                max={DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS}
                step={1}
                value={duracion}
                aria-invalid={!!errorDuracion}
                aria-describedby="ajuste-duracion-entrenamiento-unidad"
                onChange={(e) => {
                  setDuracion(e.target.value)
                  setErrorServidor(null)
                  setResultado(null)
                }}
                className="h-full min-w-0 flex-1 rounded-l-lg bg-transparent px-3 text-sm font-body text-ink focus:outline-none"
              />
              <span id="ajuste-duracion-entrenamiento-unidad" className="flex h-full items-center border-l border-line px-3 text-sm font-body text-text-secondary">
                minutos
              </span>
            </div>
          </Bloque>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-1 rounded-lg bg-marfil px-3 py-2" aria-live="polite">
        <p className="flex items-center gap-2 text-sm font-body text-text-secondary">
          <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          Estos valores se aplicarán a todo el club y pueden modificarse en cualquier momento.
        </p>
        {resultado && (
          <p role={resultado.ok ? 'status' : 'alert'} className={`text-sm font-body ${resultado.ok ? 'text-success' : 'text-danger'}`}>
            {resultado.texto}
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
        {hayCambios && (
          <span className="self-center">
            <StatusBadge label="Cambios sin guardar" tono="advertencia" />
          </span>
        )}
        <PrimaryButton
          type="button"
          onClick={guardar}
          disabled={!hayCambios || guardando || !validacion.ok}
          className="inline-flex items-center justify-center gap-2 text-sm"
        >
          <Save size={16} aria-hidden="true" />
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </PrimaryButton>
      </div>
    </section>
  )
}

type BloqueProps = {
  Icono: LucideIcon
  id: string
  titulo: string
  descripcion: string
  ayuda?: string
  error?: string
  className?: string
  children: ReactNode
}

/** Un parámetro del mockup: icono, título y descripción, y el campo debajo. */
function Bloque({ Icono, id, titulo, descripcion, ayuda, error, className = '', children }: BloqueProps) {
  return (
    <div className={`flex gap-3 py-5 ${className}`}>
      <Icono size={24} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <label htmlFor={id} className="block text-sm font-semibold font-body text-ink">
            {titulo}
          </label>
          <p className="mt-1 text-sm font-body text-text-secondary">{descripcion}</p>
        </div>
        {children}
        {error ? (
          <p className="text-sm font-body text-danger">{error}</p>
        ) : ayuda ? (
          <p className="text-xs font-body text-text-secondary">{ayuda}</p>
        ) : null}
      </div>
    </div>
  )
}
