import { ButtonHTMLAttributes } from 'react'

type PrimaryButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /**
   * `club` (verde, por defecto): acción principal genérica.
   * `accion` (amarillo, DESIGN.md §14 "Acción"): crear/guardar, para
   * destacar la acción de mayor intención en la pantalla.
   * `peligro` (rojo, el "DangerButton" de DESIGN.md §Botones, issue #567):
   * confirmar una acción destructiva, p. ej. eliminar.
   */
  tono?: 'club' | 'accion' | 'peligro'
}

const TONOS: Record<NonNullable<PrimaryButtonProps['tono']>, string> = {
  club: 'bg-club text-white hover:bg-club/90',
  accion: 'bg-competicion text-ink hover:bg-competicion/90',
  peligro: 'bg-danger text-white hover:bg-danger/90',
}

export default function PrimaryButton({ tono = 'club', className = '', ...props }: PrimaryButtonProps) {
  return (
    <button
      {...props}
      className={`h-11 rounded-lg px-4 font-medium font-body transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${TONOS[tono]} ${className}`}
    />
  )
}
