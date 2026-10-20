'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import { CircleAlert, CircleCheck, Info, RefreshCcw, RotateCcw, Save, TriangleAlert } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import type { Club } from '@/lib/club'
import {
  comprobarContraste,
  DEFINICION_ROLES,
  esPaletaPorDefecto,
  formatearRatio,
  normalizarHex,
  PALETA_POR_DEFECTO,
  ROLES_PALETA,
  sonPaletasIguales,
  validarPaleta,
  variablesPaleta,
  type PaletaClub,
  type RolPaleta,
} from '@/lib/paletaClub'
import { guardarPaletaClub } from './actions'
import SelectorColor from './SelectorColor'
import VistaPreviaApariencia from './VistaPreviaApariencia'
import { useAvisoCambiosSinGuardar } from '@/lib/useAvisoCambiosSinGuardar'

const AVISO_SALIR = 'Tienes cambios sin guardar en Apariencia. ¿Salir y descartarlos?'

// "Paleta de colores" son los tres roles del mockup; el resto, los tokens
// de superficies y texto que también usa toda la app (decisión de alcance).
const GRUPOS: { titulo: string; roles: RolPaleta[]; columnas: string }[] = [
  { titulo: 'Paleta de colores', roles: ['primario', 'secundario', 'acento'], columnas: 'sm:grid-cols-2 xl:grid-cols-3' },
  { titulo: 'Superficies y texto', roles: ['fondo', 'tarjetas', 'textoSecundario', 'bordes'], columnas: 'sm:grid-cols-2 xl:grid-cols-4' },
]

type Textos = Record<RolPaleta, string>

type PestanaAparienciaProps = {
  paleta: PaletaClub
  club: Pick<Club, 'nombre' | 'nombreCorto' | 'escudoUrl'>
  nombreUsuario: string | null
}

/**
 * Ajustes › Apariencia (feature #673, épica #669 · mockup
 * `docs/mockups/adjustments/Apariencia_Desktop.png`): los colores editables
 * a la izquierda, con la vista previa de los componentes reales usando los
 * colores pendientes; a la derecha, la paleta guardada y ejemplos de uso.
 * Nada se aplica hasta "Guardar cambios"; "Restaurar paleta de colores"
 * solo carga los colores por defecto como pendientes.
 */
export default function PestanaApariencia({ paleta, club, nombreUsuario }: PestanaAparienciaProps) {
  const [guardada, setGuardada] = useState(paleta)
  const [textos, setTextos] = useState<Textos>(paleta)
  const [erroresServidor, setErroresServidor] = useState<Partial<Record<RolPaleta, string>>>({})
  const [guardando, setGuardando] = useState(false)
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null)

  // Colores que se ven en la vista previa: lo escrito si ya es un color, si
  // no (a medio teclear), el guardado.
  const pendiente = useMemo(
    () => Object.fromEntries(ROLES_PALETA.map((rol) => [rol, normalizarHex(textos[rol]) ?? guardada[rol]])) as PaletaClub,
    [textos, guardada]
  )
  const validacion = useMemo(() => validarPaleta(textos), [textos])
  const avisos = useMemo(() => {
    const porRol: Partial<Record<RolPaleta, string[]>> = {}
    for (const c of comprobarContraste(pendiente)) {
      if (c.ok || c.bloquea) continue
      for (const rol of c.roles) {
        ;(porRol[rol] ??= []).push(`${c.descripcion}: ${formatearRatio(c.ratio)} (recomendado ${c.minimo}:1).`)
      }
    }
    return porRol
  }, [pendiente])

  const hayCambios = !sonPaletasIguales(pendiente, guardada) || ROLES_PALETA.some((rol) => !normalizarHex(textos[rol]))
  useAvisoCambiosSinGuardar(hayCambios, AVISO_SALIR)

  function cambiar(rol: RolPaleta, valor: string) {
    setTextos((anteriores) => ({ ...anteriores, [rol]: valor }))
    setErroresServidor((anteriores) => {
      const resto = { ...anteriores }
      delete resto[rol]
      return resto
    })
    setResultado(null)
  }

  function restaurar() {
    setTextos(PALETA_POR_DEFECTO)
    setErroresServidor({})
    setResultado(null)
  }

  function descartar() {
    setTextos(guardada)
    setErroresServidor({})
    setResultado(null)
  }

  async function guardar() {
    if (guardando || !validacion.ok) return
    setGuardando(true)
    setResultado(null)
    try {
      const respuesta = await guardarPaletaClub(validacion.paleta)
      if (respuesta.ok) {
        setGuardada(respuesta.paleta)
        setTextos(respuesta.paleta)
        setErroresServidor({})
        setResultado({ ok: true, texto: 'Cambios guardados. La nueva paleta ya se aplica en toda la aplicación.' })
      } else {
        setErroresServidor(respuesta.errores ?? {})
        setResultado({ ok: false, texto: respuesta.error })
      }
    } catch {
      setResultado({ ok: false, texto: 'No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.' })
    } finally {
      setGuardando(false)
    }
  }

  const errores: Partial<Record<RolPaleta, string>> = { ...(validacion.ok ? {} : validacion.errores), ...erroresServidor }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <section className="rounded-lg border border-line bg-surface p-4 md:p-6">
        <div className="border-b border-line pb-4">
          <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">Apariencia</h2>
          <p className="mt-1 text-sm font-body text-text-secondary">
            Personaliza la paleta de colores de la aplicación. Estos colores se aplicarán en toda la interfaz.
          </p>
        </div>

        {GRUPOS.map(({ titulo, roles, columnas }) => (
          <div key={titulo} className="border-b border-line py-5">
            <h3 className="mb-4 font-display text-sm font-bold uppercase tracking-wide text-ink">{titulo}</h3>
            <div className={`grid gap-4 ${columnas}`}>
              {roles.map((rol) => (
                <SelectorColor
                  key={rol}
                  id={`color-${rol}`}
                  etiqueta={DEFINICION_ROLES[rol].etiqueta}
                  uso={DEFINICION_ROLES[rol].uso}
                  valor={textos[rol]}
                  onCambiar={(valor) => cambiar(rol, valor)}
                  error={errores[rol]}
                  avisos={avisos[rol]}
                />
              ))}
            </div>
          </div>
        ))}

        <div className="pt-5">
          <h3 className="mb-4 font-display text-sm font-bold uppercase tracking-wide text-ink">Vista previa</h3>
          <VistaPreviaApariencia paleta={pendiente} club={club} nombreUsuario={nombreUsuario} />
        </div>

        <div className="mt-4 flex flex-col gap-1 rounded-lg bg-marfil px-3 py-2" aria-live="polite">
          <p className="flex items-center gap-2 text-sm font-body text-text-secondary">
            <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
            {hayCambios ? (
              <span className="font-medium text-ink">Tienes cambios sin guardar: la vista previa muestra los colores pendientes.</span>
            ) : (
              'Los cambios se aplicarán en toda la aplicación al guardarlos.'
            )}
          </p>
          {resultado && (
            <p role={resultado.ok ? 'status' : 'alert'} className={`text-sm font-body ${resultado.ok ? 'text-success' : 'text-danger'}`}>
              {resultado.texto}
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <SecondaryButton
            type="button"
            onClick={restaurar}
            disabled={guardando || sonPaletasIguales(pendiente, PALETA_POR_DEFECTO)}
            className="inline-flex items-center justify-center gap-2 text-sm"
          >
            <RefreshCcw size={16} aria-hidden="true" />
            Restaurar paleta de colores
          </SecondaryButton>
          <div className="flex flex-col gap-2 sm:flex-row">
            <SecondaryButton
              type="button"
              onClick={descartar}
              disabled={!hayCambios || guardando}
              className="inline-flex items-center justify-center gap-2 text-sm"
            >
              <RotateCcw size={16} aria-hidden="true" />
              Descartar cambios
            </SecondaryButton>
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
        </div>
      </section>

      <aside className="flex flex-col gap-6 self-start rounded-lg border border-line bg-surface p-4 md:p-6">
        <div>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold uppercase tracking-wide text-ink">Paleta actual</h3>
            <StatusBadge label={esPaletaPorDefecto(guardada) ? 'Por defecto' : 'Personalizada'} />
          </div>
          <p className="mt-1 text-xs font-body text-text-secondary">Colores guardados, los que ve ahora todo el club.</p>
          <ul className="mt-4 flex flex-col gap-3" aria-label="Paleta guardada">
            {ROLES_PALETA.map((rol) => (
              <li key={rol} className="flex items-center gap-3">
                <span className="h-9 w-9 shrink-0 rounded-lg border border-line" style={{ backgroundColor: guardada[rol] }} aria-hidden="true" />
                <span className="font-body text-sm leading-tight">
                  <span className="block text-ink">{DEFINICION_ROLES[rol].etiqueta}</span>
                  <span className="block text-text-secondary">{guardada[rol]}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border-t border-line pt-6">
          <h3 className="font-display text-sm font-bold uppercase tracking-wide text-ink">Ejemplos de uso</h3>
          <p className="mt-1 text-xs font-body text-text-secondary">Con los colores pendientes. Los de estado no cambian.</p>
          <div inert data-testid="ejemplos-apariencia" style={variablesPaleta(pendiente) as CSSProperties} className="mt-4 flex flex-col gap-3 text-ink">
            <PrimaryButton type="button" className="inline-flex w-full items-center justify-center gap-2 text-sm">
              <CircleCheck size={16} aria-hidden="true" />
              Botón principal
            </PrimaryButton>
            <SecondaryButton type="button" className="w-full text-sm">
              Botón secundario
            </SecondaryButton>
            <PrimaryButton type="button" tono="accion" className="w-full text-sm">
              Acción de competición
            </PrimaryButton>
            <div>
              <StatusBadge label="Chip / etiqueta" tono="advertencia" />
            </div>
            <Mensaje Icono={Info} clase="border-info/30 bg-info/10 text-info" texto="Mensaje informativo" />
            <Mensaje Icono={TriangleAlert} clase="border-warning/50 bg-warning/15 text-ink" texto="Alerta importante" />
            <Mensaje Icono={CircleAlert} clase="border-danger/30 bg-danger/10 text-danger" texto="Error / validación" />
          </div>
        </div>
      </aside>
    </div>
  )
}

function Mensaje({ Icono, clase, texto }: { Icono: typeof Info; clase: string; texto: string }) {
  return (
    <p className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-body ${clase}`}>
      <Icono size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
      {texto}
    </p>
  )
}
