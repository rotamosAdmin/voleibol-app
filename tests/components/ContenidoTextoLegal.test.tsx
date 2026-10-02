import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ContenidoTextoLegal from '@/app/privacidad/ContenidoTextoLegal'

// Feature #577: el Markdown versionado de `textos_legales` se pinta con la
// tipografía del Design System — incluida la tabla de la primera capa, que
// en Markdown es de dos columnas sin cabecera.

const CONTENIDO = [
  '## Información básica sobre protección de datos',
  '',
  '| | |',
  '|---|---|',
  '| **Responsable** | Club X, CIF G1. |',
  '',
  '## 3. ¿Para qué los usamos?',
  '',
  '| Finalidad | Legitimación |',
  '|---|---|',
  '| Organizar equipos | Relación con el club |',
  '',
  '- **acceso**: saber qué datos tuyos tratamos;',
  '',
  '<b>html incrustado</b>',
].join('\n')

describe('ContenidoTextoLegal', () => {
  it('pinta los encabezados en Oswald mayúsculas', () => {
    render(<ContenidoTextoLegal contenido={CONTENIDO} />)

    expect(screen.getByRole('heading', { level: 2, name: 'Información básica sobre protección de datos' })).toHaveClass(
      'font-display',
      'uppercase',
    )
  })

  it('pinta las tablas; la de la primera capa, sin fila de cabecera vacía', () => {
    render(<ContenidoTextoLegal contenido={CONTENIDO} />)

    const [primeraCapa, finalidades] = screen.getAllByRole('table')
    expect(primeraCapa.querySelectorAll('th')).toHaveLength(0)
    expect(primeraCapa).toHaveTextContent('Responsable')
    expect(finalidades.querySelectorAll('th')).toHaveLength(2)
  })

  it('no interpreta HTML incrustado', () => {
    const { container } = render(<ContenidoTextoLegal contenido={CONTENIDO} />)

    expect(container.querySelector('b')).toBeNull()
  })
})
