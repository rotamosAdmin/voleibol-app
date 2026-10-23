'use client'

import FormField from '@/components/ui/FormField'
import { CampoSelect, CampoTexto } from '@/components/ui/Campo'
import SelectorOcupacionPartido from './SelectorOcupacionPartido'
import { SIN_ENTRENADOR, type FormularioPartidoEstado } from '@/lib/partidos/useFormularioPartido'
import type { EquipoOpcion, EntrenadorOpcion, PabellonOpcion } from '@/lib/partidos/gestionPartidos'

type CamposPartidoProps = {
  formulario: FormularioPartidoEstado
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
  /** Prefijo de los `id` de los campos: el alta y la edición pueden estar en pantalla a la vez. */
  idPrefix: string
  /** Textos de ayuda (placeholders) de los campos de texto: los lleva el alta, no la edición. */
  conAyudas?: boolean
}

/**
 * Campos del partido compartidos por el alta (`FormularioPartido`) y la
 * edición (`ModalPartido`) — techdebt #908. El estado vive en
 * `useFormularioPartido`.
 */
export default function CamposPartido({ formulario: f, equipos, entrenadores, pabellones, idPrefix, conAyudas = false }: CamposPartidoProps) {
  const ayuda = (texto: string) => (conAyudas ? texto : undefined)

  return (
    <>
      <FormField label="Equipo" htmlFor={`${idPrefix}equipo`}>
        <CampoSelect id={`${idPrefix}equipo`} value={f.equipoId} onChange={(e) => f.cambiarEquipo(e.target.value)}>
          {equipos.map((eq) => (
            <option key={eq.id} value={eq.id}>
              {eq.nombre}
            </option>
          ))}
        </CampoSelect>
      </FormField>

      <FormField label="Rival" htmlFor={`${idPrefix}rival`}>
        <CampoTexto
          id={`${idPrefix}rival`}
          type="text"
          value={f.rival}
          onChange={(e) => f.setRival(e.target.value)}
          placeholder={ayuda('Nombre del equipo rival')}
        />
      </FormField>

      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <FormField label="Fecha" htmlFor={`${idPrefix}fecha`}>
            <CampoTexto id={`${idPrefix}fecha`} type="date" value={f.fecha} onChange={(e) => f.setFecha(e.target.value)} />
          </FormField>
        </div>
        <div className="min-w-0 flex-1">
          <FormField label="Hora" htmlFor={`${idPrefix}hora`}>
            <CampoTexto id={`${idPrefix}hora`} type="time" step={60} value={f.hora} onChange={(e) => f.setHora(e.target.value)} />
          </FormField>
        </div>
      </div>

      <FormField label="Sede" htmlFor={`${idPrefix}sede`}>
        <CampoSelect id={`${idPrefix}sede`} value={f.esLocal ? 'local' : 'visitante'} onChange={(e) => f.setEsLocal(e.target.value === 'local')}>
          <option value="local">Local</option>
          <option value="visitante">Visitante</option>
        </CampoSelect>
      </FormField>

      {f.esLocal ? (
        <SelectorOcupacionPartido
          pabellones={pabellones}
          pabellonId={f.seleccionOcupacion.pabellonId}
          modo={f.seleccionOcupacion.modo}
          canchaIds={f.seleccionOcupacion.canchaIds}
          onChangePabellon={f.seleccionOcupacion.cambiarPabellon}
          onChangeModo={f.seleccionOcupacion.setModo}
          onAlternarCancha={f.seleccionOcupacion.alternarCancha}
          idPrefix={idPrefix}
        />
      ) : (
        <>
          <FormField label="Lugar" htmlFor={`${idPrefix}lugar`}>
            <CampoTexto
              id={`${idPrefix}lugar`}
              type="text"
              value={f.lugar}
              onChange={(e) => f.setLugar(e.target.value)}
              placeholder={ayuda('Pabellón del rival, ciudad…')}
            />
          </FormField>
          <FormField label="Dirección (opcional)" htmlFor={`${idPrefix}direccion`}>
            <CampoTexto
              id={`${idPrefix}direccion`}
              type="text"
              value={f.direccion}
              onChange={(e) => f.setDireccion(e.target.value)}
              placeholder="Para el enlace 'Cómo llegar' del deportista"
            />
          </FormField>
        </>
      )}

      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <FormField label="Jornada" htmlFor={`${idPrefix}jornada`}>
            <CampoTexto id={`${idPrefix}jornada`} type="text" value={f.jornada} onChange={(e) => f.setJornada(e.target.value)} placeholder={ayuda('Opcional')} />
          </FormField>
        </div>
        <div className="min-w-0 flex-1">
          <FormField label="Competición" htmlFor={`${idPrefix}competicion`}>
            <CampoTexto
              id={`${idPrefix}competicion`}
              type="text"
              value={f.competicion}
              onChange={(e) => f.setCompeticion(e.target.value)}
              placeholder={ayuda('Opcional')}
            />
          </FormField>
        </div>
      </div>

      <FormField label="Entrenador" htmlFor={`${idPrefix}entrenador`}>
        <CampoSelect id={`${idPrefix}entrenador`} value={f.entrenadorId} onChange={(e) => f.setEntrenadorId(e.target.value)}>
          <option value={SIN_ENTRENADOR}>Sin asignar</option>
          {entrenadores.map((en) => (
            <option key={en.id} value={en.id}>
              {en.nombre}
            </option>
          ))}
        </CampoSelect>
      </FormField>
    </>
  )
}
