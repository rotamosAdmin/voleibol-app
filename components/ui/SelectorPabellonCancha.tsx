import FormField from './FormField'
import type { Pabellon } from '@/lib/pabellonCancha'

const CLASES_CAMPO_FORMULARIO = 'h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body focus:border-club focus:outline-none'
const CLASES_CAMPO_COMPACTO = 'border border-gray-300 rounded-md px-2 py-1.5 text-sm'

type Variante = 'formulario' | 'con-etiqueta' | 'sin-etiqueta'

type SelectorPabellonCanchaProps = {
  pabellones: Pabellon[]
  pabellonId: string
  canchaId: string
  onChangePabellon: (id: string) => void
  onChangeCancha: (id: string) => void
  idPrefix?: string
  /**
   * 'formulario': cada campo envuelto en FormField, con label asociado por
   * htmlFor/id (partidos, entrenamiento puntual). 'con-etiqueta': label
   * puramente visual junto al <select>, sin htmlFor (horarios de equipo,
   * alta) — ver tests/components/helpers/porEtiqueta.ts. 'sin-etiqueta':
   * <select> suelto sin label, con el texto de la opción vacía haciendo de
   * indicador (horarios de equipo, fila en edición).
   */
  variante?: Variante
  /**
   * true: el campo Cancha desaparece del todo cuando el pabellón elegido
   * tiene una única cancha, ya autoseleccionada (horarios de equipo,
   * entrenamiento puntual). false: el campo sigue visible pero
   * deshabilitado si no hay canchas que elegir (partidos).
   */
  ocultarCanchaSiUnica?: boolean
  /** 'en-fila' coloca pabellón y cancha lado a lado (partidos). */
  disposicion?: 'individual' | 'en-fila'
  /** Sustituye las clases por defecto del <select> (p. ej. entrenamiento puntual, que no usa `w-full`/`bg-surface`). */
  classNameCampo?: string
}

export default function SelectorPabellonCancha({
  pabellones,
  pabellonId,
  canchaId,
  onChangePabellon,
  onChangeCancha,
  idPrefix = '',
  variante = 'formulario',
  ocultarCanchaSiUnica = false,
  disposicion = 'individual',
  classNameCampo,
}: SelectorPabellonCanchaProps) {
  const canchasDelPabellon = pabellones.find((p) => p.id === pabellonId)?.canchas ?? []
  const mostrarCancha = !ocultarCanchaSiUnica || canchasDelPabellon.length > 1
  const claseBase = classNameCampo ?? (variante === 'formulario' ? CLASES_CAMPO_FORMULARIO : CLASES_CAMPO_COMPACTO)

  function campo(tipo: 'pabellon' | 'cancha') {
    const esPabellon = tipo === 'pabellon'
    const etiqueta = esPabellon ? 'Pabellón' : 'Cancha'
    const valor = esPabellon ? pabellonId : canchaId
    const opciones = esPabellon ? pabellones : canchasDelPabellon
    const alCambiar = esPabellon ? onChangePabellon : onChangeCancha
    const deshabilitable = !esPabellon && !ocultarCanchaSiUnica
    const id = variante === 'formulario' ? `${idPrefix}${tipo}` : undefined
    const placeholder = variante === 'sin-etiqueta' ? `${etiqueta}…` : 'Selecciona…'

    const select = (
      <select
        id={id}
        value={valor}
        onChange={(e) => alCambiar(e.target.value)}
        disabled={deshabilitable && canchasDelPabellon.length === 0}
        className={deshabilitable ? `${claseBase} disabled:opacity-50` : claseBase}
      >
        <option value="">{placeholder}</option>
        {opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>
    )

    if (variante === 'formulario') {
      return (
        <FormField label={etiqueta} htmlFor={id as string}>
          {select}
        </FormField>
      )
    }

    if (variante === 'con-etiqueta') {
      return (
        <div>
          <label className="block text-xs text-text-secondary mb-1">{etiqueta}</label>
          {select}
        </div>
      )
    }

    return select
  }

  const campoPabellon = campo('pabellon')
  const campoCancha = mostrarCancha ? campo('cancha') : null

  if (disposicion === 'en-fila') {
    return (
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">{campoPabellon}</div>
        {campoCancha && <div className="min-w-0 flex-1">{campoCancha}</div>}
      </div>
    )
  }

  return (
    <>
      {campoPabellon}
      {campoCancha}
    </>
  )
}
