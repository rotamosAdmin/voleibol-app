import { describe, it, expect } from 'vitest'
import {
  avisoEmail,
  componerEmail,
  enlaceEmail,
  escaparHtml,
  etiquetaEmail,
  filaEmail,
  notaEmail,
  parrafoEmail,
  pieEmail,
} from '@/lib/email/plantilla'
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

describe('plantilla común', () => {
  const colores = coloresEmail(PALETA_POR_DEFECTO)

  it('escapa & < > y comillas en un solo sitio', () => {
    expect(escaparHtml('<b>"A" & B</b>')).toBe('&lt;b&gt;&quot;A&quot; &amp; B&lt;/b&gt;')
    expect(parrafoEmail('<script>')).toContain('&lt;script&gt;')
    expect(filaEmail('Tipo', '<i>')).toContain('<strong>Tipo:</strong> &lt;i&gt;')
    expect(avisoEmail(colores, 'a & b')).toContain('a &amp; b')
    expect(enlaceEmail(colores, 'https://x.test/?a=1&b="2"')).toContain('href="https://x.test/?a=1&amp;b=&quot;2&quot;"')
  })

  it('los bloques usan los colores de la paleta', () => {
    expect(avisoEmail(colores, 'x')).toContain(`color:${colores.textoAviso}; background:${colores.fondoAviso};`)
    expect(notaEmail(colores, 'x')).toContain(`color:${colores.textoSecundario};`)
    expect(etiquetaEmail(colores, '90 min')).toContain(`background:${colores.fondoEtiqueta};`)
    expect(enlaceEmail(colores, 'https://x.test')).toContain(`color:${colores.primario};`)
  })

  it('filaEmail admite fila sin valor y un detalle tras el valor', () => {
    expect(filaEmail('Foto')).toMatch(/<strong>Foto:<\/strong><\/p>$/)
    expect(filaEmail('Hora', '18:00', { detalle: '<span>x</span>' })).toContain('18:00<span>x</span></p>')
  })

  it('componerEmail pone título, subtítulo, cuerpo y pie en HTML y el pie en texto', () => {
    const { text, html } = componerEmail({
      colores,
      titulo: 'Título <1>',
      subtitulo: 'Subtítulo',
      texto: 'Hola',
      cuerpo: '<p>cuerpo</p>',
    })
    expect(text).toBe('Hola\n\n--\nEnviado con Rotamos')
    expect(html).toContain(`color: ${colores.texto};`)
    expect(html).toContain(`color:${colores.primario}; margin:0 0 4px; font-size:18px;">Título &lt;1&gt;</h2>`)
    expect(html).toContain('>Subtítulo</p>')
    expect(html).toContain('<p>cuerpo</p>')
    expect(html.indexOf('<p>cuerpo</p>')).toBeLessThan(html.indexOf('Enviado con Rotamos'))
  })

  it('sin subtítulo, el título deja más margen y no hay bajada', () => {
    const { html } = componerEmail({ colores, titulo: 'T', texto: '', cuerpo: '' })
    expect(html).toContain('margin:0 0 16px; font-size:18px;">T</h2>')
    expect(html).not.toContain(`color:${colores.textoSecundario}; font-size:14px;`)
  })
})
