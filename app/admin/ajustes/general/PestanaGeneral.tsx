'use client'

import { useState, type ReactNode } from 'react'
import { CalendarDays, Clock, Globe, Info, Radio, Save, type LucideIcon } from 'lucide-react'
import Interruptor from '@/components/ui/Interruptor'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  DURACION_ENTRENAMIENTO_MAXIMA_MINUTOS,
  DURACION_ENTRENAMIENTO_MINIMA_MINUTOS,
  validarDuracionEntrenamiento,
} from '@/lib/duracionEntrenamiento'
import { guardarAjustesGenerales } from './actions'
import { useAvisoCambiosSinGuardar } from '@/lib/useAvisoCambiosSinGuardar'
import { CampoSelect } from '@/components/ui/Campo'

// Mismo texto que ERROR_MARCADOR_SIN_CONFIGURAR, que es solo del servidor.
const ERROR_MARCADOR = 'Falta configurar la conexión con el marcador'
const AVISO_SALIR = 'Tienes cambios sin guardar en General. ¿Salir y descartarlos?'

type PestanaGeneralProps = {
  duracionEntrenamientoMinutos: number
  /** IANA, p. ej. «Europe/Madrid». */
  zonaHoraria: string
  /** Zonas del selector con su desfase («Europe/Madrid (GMT+02:00)»), calculadas en el servidor. */
  opcionesZona: { valor: string; etiqueta: string }[]
  /** Entrenamientos y partidos ya creados desde ahora: conservan su instante si cambia la zona. */
  eventosFuturos: number
  /** `clubes.marcador_directo` (feature #1108). */
  marcadorDirecto: boolean
  /** La instalación tiene las variables de conexión con el marcador. */
  marcadorConfigurado: boolean
}

/**
 * Ajustes › General (features #674 y #720, épica #669 · mockup
 * `docs/mockups/adjustments/General_Desktop.png`). Solo lo que tiene efecto
 * real: la zona horaria, la duración por defecto de un entrenamiento y el
 * marcador en directo (feature #1108) se
 * editan y se guardan con "Guardar cambios" (un cambio de zona se confirma
 * antes); el idioma (solo español) se muestra sin poder cambiarse. Sin
 * "Antelación máxima de cancelación" (esa regla no existe) ni
 * "Organizaciones de competición" (son de Temporadas).
 */
export default function PestanaGeneral({ duracionEntrenamientoMinutos, zonaHoraria, opcionesZona, eventosFuturos, marcadorDirecto, marcadorConfigurado }: PestanaGeneralProps) {
  const [guardada, setGuardada] = useState(duracionEntrenamientoMinutos)
  const [duracion, setDuracion] = useState(String(duracionEntrenamientoMinutos))
  const [zonaGuardada, setZonaGuardada] = useState(zonaHoraria)
  const [zona, setZona] = useState(zonaHoraria)
  const [marcadorGuardado, setMarcadorGuardado] = useState(marcadorDirecto)
  const [marcador, setMarcador] = useState(marcadorDirecto)
  const [errorServidor, setErrorServidor] = useState<string | null>(null)
  const [errorZona, setErrorZona] = useState<string | null>(null)
  const [confirmandoZona, setConfirmandoZona] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)

  const validacion = validarDuracionEntrenamiento(duracion)
  const cambiaZona = zona !== zonaGuardada
  const cambiaMarcador = marcador !== marcadorGuardado
  const hayCambios = !validacion.ok || validacion.minutos !== guardada || cambiaZona || cambiaMarcador
  useAvisoCambiosSinGuardar(hayCambios, AVISO_SALIR)

  // Misma validación que la acción, en vivo; la del servidor prevalece si llega.
  const errorDuracion = errorServidor ?? (validacion.ok ? undefined : validacion.error)

  // Un cambio de zona se confirma antes de guardar (ver el aviso del Modal).
  function pedirGuardar() {
    if (guardando || !validacion.ok) return
    if (cambiaZona) setConfirmandoZona(true)
    else void guardar()
  }

  async function guardar() {
    if (guardando || !validacion.ok) return
    setGuardando(true)
    setResultado(null)
    try {
      const respuesta = await guardarAjustesGenerales({
        duracionEntrenamientoMinutos: validacion.minutos,
        zonaHoraria: zona,
        marcadorDirecto: marcador,
      })
      if (respuesta.ok) {
        setGuardada(respuesta.duracionEntrenamientoMinutos)
        setDuracion(String(respuesta.duracionEntrenamientoMinutos))
        setZonaGuardada(respuesta.zonaHoraria)
        setZona(respuesta.zonaHoraria)
        setMarcadorGuardado(respuesta.marcadorDirecto)
        setMarcador(respuesta.marcadorDirecto)
        setErrorServidor(null)
        setErrorZona(null)
        setResultado({
          ok: true,
          texto: cambiaZona
            ? 'Cambios guardados. Las fechas y horas se muestran ya en la nueva zona horaria.'
            : validacion.minutos !== guardada
              ? 'Cambios guardados. La nueva duración se aplicará a los entrenamientos que se creen a partir de ahora.'
              : `Cambios guardados. El marcador en directo está ${respuesta.marcadorDirecto ? 'activado' : 'desactivado'}.`,
        })
      } else {
        setErrorServidor(respuesta.errorDuracion ?? null)
        setErrorZona(respuesta.errorZona ?? null)
        setResultado({ ok: false, texto: respuesta.error })
      }
    } catch {
      setResultado({ ok: false, texto: 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.' })
    } finally {
      setGuardando(false)
      setConfirmandoZona(false)
    }
  }

  const etiquetaZona = (valor: string) => opcionesZona.find((o) => o.valor === valor)?.etiqueta ?? valor
  const textoEventosFuturos =
    eventosFuturos === 0
      ? 'No hay entrenamientos ni partidos creados a partir de hoy.'
      : eventosFuturos === 1
        ? 'El entrenamiento o partido ya creado a partir de hoy conserva su momento real, así que su hora se verá con la diferencia entre las dos zonas.'
        : `Los ${eventosFuturos} entrenamientos y partidos ya creados a partir de hoy conservan su momento real, así que su hora se verá con la diferencia entre las dos zonas.`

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
          ayuda="Es la misma para todo el club."
          error={errorZona ?? undefined}
          className="border-b border-line md:pr-6"
        >
          <CampoSelect
            id="ajuste-zona-horaria"
            value={zona}
            aria-invalid={!!errorZona}
            onChange={(e) => {
              setZona(e.target.value)
              setErrorZona(null)
              setResultado(null)
            }} invalido={errorZona}
          >
            {opcionesZona.map((o) => (
              <option key={o.valor} value={o.valor}>
                {o.etiqueta}
              </option>
            ))}
          </CampoSelect>
        </Bloque>

        <Bloque
          Icono={Globe}
          id="ajuste-idioma"
          titulo="Idioma"
          descripcion="Idioma por defecto de la aplicación. (Próximamente más idiomas)."
          className="border-b border-line md:border-l md:pl-6"
        >
          <CampoSelect id="ajuste-idioma" disabled value="es">
            <option value="es">Español</option>
          </CampoSelect>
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
                className="h-full min-w-0 flex-1 rounded-l-lg bg-transparent px-3 text-sm font-body text-ink foco-campo"
              />
              <span id="ajuste-duracion-entrenamiento-unidad" className="flex h-full items-center border-l border-line px-3 text-sm font-body text-text-secondary">
                minutos
              </span>
            </div>
          </Bloque>
        </div>

        <div className="border-b border-line md:col-span-2">
          <Bloque
            Icono={Radio}
            titulo="Marcador en directo"
            descripcion="Permite anotar un partido y seguirlo en directo desde la aplicación."
            ayuda={marcadorConfigurado ? undefined : ERROR_MARCADOR}
          >
            <div>
              <Interruptor
                activo={marcador}
                etiqueta={marcador ? 'Activado' : 'Desactivado'}
                nombreAccesible="Marcador en directo"
                disabled={!marcadorConfigurado || guardando}
                onCambiar={(activo) => {
                  setMarcador(activo)
                  setResultado(null)
                }}
              />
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
          onClick={pedirGuardar}
          disabled={!hayCambios || guardando || !validacion.ok}
          className="inline-flex items-center justify-center gap-2 text-sm"
        >
          <Save size={16} aria-hidden="true" />
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </PrimaryButton>
      </div>

      {confirmandoZona && (
        <Modal titulo="Cambiar la zona horaria" onCerrar={() => !guardando && setConfirmandoZona(false)} ancho="md" conCerrar>
          <div className="flex flex-col gap-4">
            <p className="text-sm font-body text-text-secondary">
              La zona pasará de <strong className="text-ink">{etiquetaZona(zonaGuardada)}</strong> a{' '}
              <strong className="text-ink">{etiquetaZona(zona)}</strong>. Todas las fechas y horas de la aplicación, los
              avisos y la web pública se mostrarán en la nueva zona.
            </p>
            <p className="text-sm font-body text-text-secondary">
              {textoEventosFuturos} Los horarios planificados mantienen su hora (p. ej. las 18:00) en la nueva zona.
            </p>
            <div className="flex justify-end gap-2">
              <SecondaryButton type="button" onClick={() => setConfirmandoZona(false)} disabled={guardando}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="button" onClick={guardar} disabled={guardando}>
                {guardando ? 'Guardando…' : 'Cambiar zona horaria'}
              </PrimaryButton>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}

type BloqueProps = {
  Icono: LucideIcon
  /** El del campo al que rotula; sin él (un interruptor, con su propio nombre), el título es texto. */
  id?: string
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
          {id ? (
            <label htmlFor={id} className="block text-sm font-semibold font-body text-ink">
              {titulo}
            </label>
          ) : (
            <p className="text-sm font-semibold font-body text-ink">{titulo}</p>
          )}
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
