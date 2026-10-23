import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

/**
 * Estilo del campo de formulario (docs/DESIGN.md §«Campos de formulario»):
 * 44 px de alto, borde de 1 px, radio de 8 px, foco verde y, en error, borde
 * `danger`. Es el único sitio donde se escribe esa clase: los formularios usan
 * `CampoTexto`, `CampoSelect` y `CampoAreaTexto` (o `claseCampo()` para un
 * control que no es un `input`/`select`/`textarea`).
 */
const BASE_CAMPO =
  'w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:outline-none disabled:bg-marfil disabled:text-text-secondary'

export function claseCampo({ invalido = false, extra }: { invalido?: boolean; extra?: string } = {}): string {
  const borde = invalido ? 'border-danger' : 'border-line focus:border-club'
  return [BASE_CAMPO, borde, extra].filter(Boolean).join(' ')
}

/** Acepta el texto de error tal cual (`invalido={errores.nombre}`): cualquier valor no vacío es «inválido». */
type ConInvalido = { invalido?: boolean | string | null }

export function CampoTexto({ invalido, className, ...props }: InputHTMLAttributes<HTMLInputElement> & ConInvalido) {
  return <input aria-invalid={invalido ? true : undefined} {...props} className={claseCampo({ invalido: !!invalido, extra: `h-11 ${className ?? ''}`.trim() })} />
}

export function CampoSelect({ invalido, className, ...props }: SelectHTMLAttributes<HTMLSelectElement> & ConInvalido) {
  return <select aria-invalid={invalido ? true : undefined} {...props} className={claseCampo({ invalido: !!invalido, extra: `h-11 ${className ?? ''}`.trim() })} />
}

export function CampoAreaTexto({ invalido, className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & ConInvalido) {
  return <textarea aria-invalid={invalido ? true : undefined} {...props} className={claseCampo({ invalido: !!invalido, extra: `py-2 ${className ?? ''}`.trim() })} />
}
