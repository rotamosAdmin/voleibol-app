import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import DetalleMiEquipoModal from '@/components/deportista/DetalleMiEquipoModal'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'

const EQUIPO: MiEquipoDeportista = {
  id: 'eq1',
  nombre: 'Cadete Negro',
  categoria: 'cadete',
  genero: 'femenino',
  tipoLiga: 'federado',
  grupo: 'Grupo A',
  escudoUrl: null,
  jugadores: [
    { personaId: 'p1', nombre: 'Lucía Ruiz', dorsal: 4, posiciones: [{ posicion: 'libero', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: true },
    { personaId: 'p2', nombre: 'Marta Pérez', dorsal: 6, posiciones: [], capitania: null, fechaAlta: '2025-09-01', esYo: false },
    { personaId: 'p3', nombre: 'Sin Dorsal', dorsal: null, posiciones: [], capitania: null, fechaAlta: '2025-09-01', esYo: false },
  ],
  cuerpoTecnico: [],
}

describe('DetalleMiEquipoModal', () => {
  // Issue #504: el mockup pone el dorsal al final de la fila; la issue pide
  // explícitamente que sea la primera columna.
  it('coloca el dorsal antes que el avatar/nombre en cada fila', () => {
    render(<DetalleMiEquipoModal equipo={EQUIPO} onCerrar={() => {}} />)

    const fila = screen.getByText('Lucía Ruiz').closest('div.flex.items-center')
    expect(fila).not.toBeNull()
    const texto = fila!.textContent ?? ''
    expect(texto.indexOf('4')).toBeLessThan(texto.indexOf('Lucía Ruiz'))
  })

  it('un jugador sin dorsal no rompe la columna (queda en blanco)', () => {
    render(<DetalleMiEquipoModal equipo={EQUIPO} onCerrar={() => {}} />)

    expect(screen.getByText('Sin Dorsal')).toBeInTheDocument()
  })

  // Issue #504: resalta la fila de la propia jugadora, mismo criterio que
  // la fila propia de ClasificacionCard (`bg-club/10`).
  it('resalta la fila de la propia jugadora con bg-club/10', () => {
    render(<DetalleMiEquipoModal equipo={EQUIPO} onCerrar={() => {}} />)

    const filaPropia = screen.getByText('Lucía Ruiz').closest('div.flex.items-center')
    const filaAjena = screen.getByText('Marta Pérez').closest('div.flex.items-center')

    expect(filaPropia).toHaveClass('bg-club/10')
    expect(filaAjena).not.toHaveClass('bg-club/10')
  })

  // Corrección sobre la #504: antes todos los avatares eran verde sólido, lo
  // que hacía pasar desapercibido el resaltado de la fila propia. Mismo
  // criterio de color que la fila de avatares de MiEquipoCard.
  it('el avatar de la propia jugadora es verde sólido, distinto del resto', () => {
    render(<DetalleMiEquipoModal equipo={EQUIPO} onCerrar={() => {}} />)

    expect(screen.getByText('LR')).toHaveClass('bg-club', 'text-white')
    expect(screen.getByText('MP')).toHaveClass('border-line', 'bg-line/40')
  })

  // Corrección sobre la #504: recortar el padding solo en el primer/último
  // elemento (`first:pt-0 last:pb-0`) dejaba el fondo `bg-club/10` sin
  // simetría cuando la propia jugadora era la última de la lista.
  it('mantiene el padding simétrico aunque la propia jugadora sea la última', () => {
    const equipo: MiEquipoDeportista = {
      ...EQUIPO,
      jugadores: [
        { personaId: 'p2', nombre: 'Marta Pérez', dorsal: 6, posiciones: [], capitania: null, fechaAlta: '2025-09-01', esYo: false },
        { personaId: 'p1', nombre: 'Lucía Ruiz', dorsal: 4, posiciones: [{ posicion: 'libero', esPrincipal: true }], capitania: null, fechaAlta: '2025-09-01', esYo: true },
      ],
    }

    render(<DetalleMiEquipoModal equipo={equipo} onCerrar={() => {}} />)

    const filaPropia = screen.getByText('Lucía Ruiz').closest('div.flex.items-center')
    expect(filaPropia).toHaveClass('py-3')
    expect(filaPropia).not.toHaveClass('last:pb-0')
  })
})

// Feature #605: edad y teléfono del tutor, solo cuando llega `contacto`
// (detalle de equipo del entrenador).
describe('DetalleMiEquipoModal — contacto (feature #605)', () => {
  const CON_CONTACTO: MiEquipoDeportista = {
    ...EQUIPO,
    jugadores: [
      { ...EQUIPO.jugadores[1], contacto: { edad: 13, telefonosTutores: ['600111222', '600333444'] } },
      { ...EQUIPO.jugadores[2], contacto: { edad: null, telefonosTutores: [] } },
    ],
  }

  it('muestra la edad y cada teléfono como enlace tel:', () => {
    render(<DetalleMiEquipoModal equipo={CON_CONTACTO} onCerrar={() => {}} />)

    expect(screen.getByText('13 años')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /600111222/ })).toHaveAttribute('href', 'tel:600111222')
    expect(screen.getByRole('link', { name: /600333444/ })).toHaveAttribute('href', 'tel:600333444')
    expect(screen.getByText('Sin teléfono de tutor')).toBeInTheDocument()
  })

  it('sin `contacto` (vista Deportista) no muestra edad ni teléfonos', () => {
    render(<DetalleMiEquipoModal equipo={EQUIPO} onCerrar={() => {}} />)

    expect(screen.queryByText(/años/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByText('Sin teléfono de tutor')).not.toBeInTheDocument()
  })

  describe('feature #640', () => {
    const PLANTILLA: MiEquipoDeportista = {
      ...EQUIPO,
      jugadores: [
        { personaId: 'p1', nombre: 'Bea', dorsal: 9, posiciones: [], capitania: 'capitan', fechaAlta: '2026-09-03', esYo: false },
        { personaId: 'p2', nombre: 'Ana', dorsal: null, posiciones: [], capitania: 'subcapitan', fechaAlta: '2026-09-01', esYo: false },
        { personaId: 'p3', nombre: 'Cris', dorsal: 1, posiciones: [], capitania: null, fechaAlta: '2026-09-02', esYo: false },
      ],
    }

    const nombresEnOrden = () => ['Ana', 'Bea', 'Cris'].sort(
      (a, b) => (screen.getByText(a).compareDocumentPosition(screen.getByText(b)) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
    )

    it('muestra el distintivo de capitanía según el género del equipo', () => {
      render(<DetalleMiEquipoModal equipo={PLANTILLA} onCerrar={() => {}} />)
      expect(screen.getByRole('img', { name: 'Capitana' })).toHaveTextContent('C')
      expect(screen.getByRole('img', { name: 'Subcapitana' })).toHaveTextContent('SC')
    })

    it('por defecto ordena por dorsal y se reordena pulsando nombre o alta, sin desplegable', async () => {
      const usuario = userEvent.setup()
      render(<DetalleMiEquipoModal equipo={PLANTILLA} onCerrar={() => {}} />)
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
      expect(nombresEnOrden()).toEqual(['Cris', 'Bea', 'Ana'])

      await usuario.click(screen.getByRole('button', { name: 'Ordenar por nombre' }))
      expect(nombresEnOrden()).toEqual(['Ana', 'Bea', 'Cris'])

      await usuario.click(screen.getByRole('button', { name: 'Ordenar por nombre' }))
      expect(nombresEnOrden()).toEqual(['Cris', 'Bea', 'Ana'])

      await usuario.click(screen.getByRole('button', { name: 'Ordenar por alta' }))
      expect(nombresEnOrden()).toEqual(['Ana', 'Cris', 'Bea'])
    })
  })
})
