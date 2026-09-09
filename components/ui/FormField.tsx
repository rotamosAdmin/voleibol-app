import { ReactNode } from 'react'

type FormFieldProps = {
  label: string
  htmlFor: string
  error?: string
  helper?: string
  children: ReactNode
}

/**
 * Label encima del campo + estados normal/focus/error/helper —
 * ver docs/DESIGN.md §13. Envuelve el control (input/select/textarea) que
 * le pase el llamador: FormField no impone qué tipo de campo es, solo su
 * disposición y los mensajes de error/ayuda.
 *
 * El control recibido debe aplicar por su cuenta las clases de borde
 * (normal `border-line`, focus `focus:border-club`, error `border-danger`)
 * — FormField solo decide cuándo mostrar el mensaje de error en vez del
 * texto de ayuda.
 */
export default function FormField({ label, htmlFor, error, helper, children }: FormFieldProps) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={htmlFor} className="text-sm font-medium font-body text-ink">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm font-body text-danger">{error}</p>
      ) : helper ? (
        <p className="text-sm font-body text-text-secondary">{helper}</p>
      ) : null}
    </div>
  )
}
