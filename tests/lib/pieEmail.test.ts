import { describe, it, expect } from 'vitest'
import { pieEmail } from '@/lib/email/pieEmail'
import { coloresEmail } from '@/lib/email/coloresEmail'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'

// Feature #733: línea final "Enviado con Rotamos" de todos los emails.
describe('pieEmail', () => {
  const colores = coloresEmail(PALETA_POR_DEFECTO)

  it('en texto plano, cierra el email con el nombre de la aplicación', () => {
    expect(pieEmail(colores).text).toBe('\n\n--\nEnviado con Rotamos')
  })

  it('en HTML, usa el color de texto secundario y el borde de la paleta', () => {
    const { html } = pieEmail(colores)
    expect(html).toContain(`color:${colores.textoSecundario};">Enviado con Rotamos</p>`)
    expect(html).toContain(`border-top:1px solid ${colores.borde};`)
  })
})
