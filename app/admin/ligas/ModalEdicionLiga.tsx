'use client'

import { useState } from 'react'
import ModalFormularioGuardado, { useEnvioModal } from '@/components/ui/ModalFormularioGuardado'
import FormField from '@/components/ui/FormField'
import type { EdicionLiga, Liga, TemporadaOpcion } from '@/lib/ligas/ligasDeClub'
import {
  ETIQUETA_REGLA_LIGA,
  REGLAS_LIGA_POR_DEFECTO,
  SETS_PARTIDO_PERMITIDOS,
  validarReglasLiga,
  type CampoReglaLiga,
  type ErroresReglasLiga,
} from '@/lib/ligas/reglasLiga'
import { actualizarEdicionLiga, guardarEdicionLiga } from './actions'
import { CampoSelect, CampoTexto } from '@/components/ui/Campo'

const CAMPOS_NUMERICOS: { campo: Exclude<CampoReglaLiga, 'setsPartido'>; ayuda?: string }[] = [
  { campo: 'puntosSet' },
  { campo: 'puntosSetDecisivo', ayuda: 'Puntos del último set cuando se llega al desempate.' },
  { campo: 'diferenciaMinima', ayuda: 'Ventaja mínima de puntos para cerrar un set.' },
  { campo: 'duracionPartidoMin', ayuda: 'Se usa para reservar la cancha de cada partido.' },
  { campo: 'tiemposMuertosSet', ayuda: 'Máximo que puede pedir cada equipo en un set (de 0 a 5).' },
]

type Borrador = Record<CampoReglaLiga, string>

function aBorrador(reglas: EdicionLiga['reglas']): Borrador {
  return {
    setsPartido: String(reglas.setsPartido),
    puntosSet: String(reglas.puntosSet),
    puntosSetDecisivo: String(reglas.puntosSetDecisivo),
    diferenciaMinima: String(reglas.diferenciaMinima),
    duracionPartidoMin: String(reglas.duracionPartidoMin),
    tiemposMuertosSet: String(reglas.tiemposMuertosSet),
  }
}

/**
 * Alta y edición de la edición de una liga en una temporada (feature #828):
 * sus reglas de juego, en un `Modal`. Al crear se elige la temporada (solo
 * las abiertas y sin edición todavía); al editar la temporada queda fija. El
 * formato es solo ida (ida y vuelta es la fase II, #238), así que no se elige.
 */
export default function ModalEdicionLiga({
  liga,
  edicion,
  temporadas,
  onGuardado,
  onCerrar,
}: {
  liga: Liga
  /** `null`: alta de una edición nueva. */
  edicion: EdicionLiga | null
  temporadas: TemporadaOpcion[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const disponibles = temporadas.filter((t) => !t.cerrada && !liga.ediciones.some((e) => e.temporadaId === t.id))
  const [temporadaId, setTemporadaId] = useState(disponibles[0]?.id ?? '')
  const [borrador, setBorrador] = useState<Borrador>(aBorrador(edicion?.reglas ?? REGLAS_LIGA_POR_DEFECTO))
  const [errores, setErrores] = useState<ErroresReglasLiga>({})
  const { guardando, error, setError, enviar } = useEnvioModal()

  function cambiar(campo: CampoReglaLiga, valor: string) {
    setBorrador((anterior) => ({ ...anterior, [campo]: valor }))
    if (errores[campo]) setErrores(({ [campo]: _quitado, ...resto }) => resto)
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    if (!edicion && !temporadaId) {
      setError('Elige la temporada de la edición.')
      return
    }
    const validacion = validarReglasLiga(borrador)
    if (!validacion.ok) {
      setErrores(validacion.errores)
      return
    }
    await enviar(
      () =>
        edicion
          ? actualizarEdicionLiga(edicion.id, validacion.reglas)
          : guardarEdicionLiga(liga.id, temporadaId, validacion.reglas),
      {
        alExito: () => onGuardado(edicion ? 'Edición actualizada.' : 'Edición creada.'),
        alFallo: (respuesta) => {
          if (respuesta.errores) setErrores(respuesta.errores)
        },
      }
    )
  }

  const sinTemporadas = !edicion && disponibles.length === 0

  return (
    <ModalFormularioGuardado
      titulo={edicion ? `Editar edición · ${edicion.temporadaNombre}` : `Nueva edición · ${liga.nombre}`}
      ancho="md"
      guardando={guardando}
      error={error}
      onSubmit={guardar}
      onCerrar={onCerrar}
      guardarDeshabilitado={sinTemporadas}
    >
      {!edicion && (
        <FormField
          label="Temporada *"
          htmlFor="edicion-temporada"
          helper={sinTemporadas ? 'No hay temporadas abiertas sin una edición de esta liga.' : undefined}
        >
          <CampoSelect
            id="edicion-temporada"
            value={temporadaId}
            disabled={sinTemporadas}
            onChange={(e) => setTemporadaId(e.target.value)}
          >
            {disponibles.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </CampoSelect>
        </FormField>
      )}

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-display text-sm font-bold uppercase tracking-wide text-club">Reglas del partido</legend>
        <FormField label={`${ETIQUETA_REGLA_LIGA.setsPartido} *`} htmlFor="regla-setsPartido" error={errores.setsPartido} helper="Formato solo ida: cada cruce se juega como mucho una vez.">
          <CampoSelect
            id="regla-setsPartido"
            value={borrador.setsPartido}
            aria-invalid={!!errores.setsPartido}
            onChange={(e) => cambiar('setsPartido', e.target.value)} invalido={errores.setsPartido}
          >
            {SETS_PARTIDO_PERMITIDOS.map((sets) => (
              <option key={sets} value={sets}>
                {sets}
              </option>
            ))}
          </CampoSelect>
        </FormField>
        {CAMPOS_NUMERICOS.map(({ campo, ayuda }) => (
          <FormField key={campo} label={`${ETIQUETA_REGLA_LIGA[campo]} *`} htmlFor={`regla-${campo}`} error={errores[campo]} helper={ayuda}>
            <CampoTexto
              id={`regla-${campo}`}
              type="number"
              inputMode="numeric"
              value={borrador[campo]}
              aria-invalid={!!errores[campo]}
              onChange={(e) => cambiar(campo, e.target.value)} invalido={errores[campo]}
            />
          </FormField>
        ))}
      </fieldset>
    </ModalFormularioGuardado>
  )
}
