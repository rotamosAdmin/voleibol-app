import { ButtonHTMLAttributes } from 'react'

type SecondaryButtonProps = ButtonHTMLAttributes<HTMLButtonElement>

export default function SecondaryButton({ className = '', ...props }: SecondaryButtonProps) {
  return (
    <button
      {...props}
      className={`h-11 rounded-lg px-4 font-medium font-body text-ink bg-surface border border-line transition-colors hover:bg-marfil disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    />
  )
}
