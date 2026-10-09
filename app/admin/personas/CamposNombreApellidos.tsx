'use client'

import FormField from '@/components/ui/FormField'

export type ValorNombreApellidos = { nombre: string; primerApellido: string; segundoApellido: string }

export const NOMBRE_APELLIDOS_VACIO: ValorNombreApellidos = { nombre: '', primerApellido: '', segundoApellido: '' }

const CLASE_INPUT = 'h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none'

/**
 * Nombre, primer apellido (obligatorio) y segundo apellido (opcional) de una
 * persona (feature #144). Reutilizado por los formularios de alta
 * (`FormularioEntrenador`, `FormularioDeportista`, `FormularioFamilia`,
 * `FormularioAnadirTutor`) y por `ModalEditarDatosPersonales`.
 */
export default function CamposNombreApellidos({
  idPrefix,
  valor,
  onCambiar,
}: {
  idPrefix: string
  valor: ValorNombreApellidos
  onCambiar: (valor: ValorNombreApellidos) => void
}) {
  const cambiar = (campo: keyof ValorNombreApellidos) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onCambiar({ ...valor, [campo]: e.target.value })

  return (
    <div className="flex flex-col gap-3">
      <FormField label="Nombre" htmlFor={`${idPrefix}-nombre`}>
        <input id={`${idPrefix}-nombre`} value={valor.nombre} onChange={cambiar('nombre')} placeholder="Ana" className={CLASE_INPUT} />
      </FormField>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="Primer apellido" htmlFor={`${idPrefix}-primer-apellido`}>
          <input
            id={`${idPrefix}-primer-apellido`}
            value={valor.primerApellido}
            onChange={cambiar('primerApellido')}
            placeholder="Ruiz"
            className={CLASE_INPUT}
          />
        </FormField>
        <FormField label="Segundo apellido" htmlFor={`${idPrefix}-segundo-apellido`} helper="Opcional.">
          <input
            id={`${idPrefix}-segundo-apellido`}
            value={valor.segundoApellido}
            onChange={cambiar('segundoApellido')}
            placeholder="López"
            className={CLASE_INPUT}
          />
        </FormField>
      </div>
    </div>
  )
}

/** Primer campo obligatorio que falta, o null si están los dos. */
export function faltaNombreApellidos(valor: ValorNombreApellidos): string | null {
  if (!valor.nombre.trim()) return 'Completa el nombre.'
  if (!valor.primerApellido.trim()) return 'Completa el primer apellido.'
  return null
}

/** Cuerpo de la petición de alta: `nombre`, `primerApellido`, `segundoApellido`. */
export function cuerpoNombreApellidos(valor: ValorNombreApellidos) {
  return {
    nombre: valor.nombre.trim(),
    primerApellido: valor.primerApellido.trim(),
    segundoApellido: valor.segundoApellido.trim(),
  }
}
