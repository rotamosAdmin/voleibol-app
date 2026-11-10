import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import FilaPartidoModulo from '@/components/partidos/FilaPartidoModulo'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Feature #1066: en la fila de la lista de partidos, el nombre de nuestro equipo
// abre su información (app) o sus últimos resultados (web pública), sin entrar en el detalle.

function partido(): PartidoAdmin {
  return {
    id: 'p1',
    eventoId: 'e1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: construirFechaHora(ZONA_HORARIA_POR_DEFECTO, '2025-10-08', '18:00'),
    duracionMinutos: 90,
    estado: 'finalizado',
    equipoId: 'eq-cadete',
    equipoNombre: 'Cadete Negro',
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: 'A',
    tipoCompeticion: 'Federadas',
    jornada: '3',
    lugar: null,
    direccion: null,
    pabellonNombre: null,
    pabellonDireccion: null,
    canchaNombre: null,
    origen: 'sincronizado',
    clubIdExterno: null,
    rivalClubIdExterno: null,
    proveedorCode: 'fmvb',
    respuestaActual: null,
    convocatoria: null,
    setsFavor: 3,
    setsContra: 1,
    detalleSets: null,
    competicionEtiqueta: null,
    competicionId: 'c1',
    resultadoSincronizable: false,
    entrenadorId: null,
    entrenadorNombre: null,
  }
}

// El nombre aparece en la línea de cabecera y en el marcador; el pulsable es el del enfrentamiento.
const pulsable = () => screen.getByTitle(/Ver información del equipo|Ver últimos resultados/)

describe('FilaPartidoModulo: nuestro equipo', () => {
  it('en la app, pulsar el nombre abre el modal de información sin abrir el detalle', async () => {
    const onAbrir = vi.fn()
    const cargarEquipo = vi.fn(async () => ({ equipoId: 'eq-cadete', nombre: 'Cadete Negro', temporadaId: 't1', competiciones: [] }))
    render(
      <ProveedorAnalisisRival cargar={async () => null} cargarEquipo={cargarEquipo} equipo={{ ruta: '/admin/equipo' }}>
        <FilaPartidoModulo partido={partido()} onAbrir={onAbrir} />
      </ProveedorAnalisisRival>
    )
    fireEvent.click(pulsable())
    const modal = await screen.findByRole('dialog')
    expect(cargarEquipo).toHaveBeenCalledWith('eq-cadete')
    expect(await within(modal).findByRole('link', { name: /Ver evolución completa/ })).toHaveAttribute('href', '/admin/equipo/eq-cadete')
    expect(onAbrir).not.toHaveBeenCalled()
  })

  it('en la web pública abre el modal de últimos resultados', () => {
    const onAbrir = vi.fn()
    render(
      <ProveedorAnalisisRival
        cargar={async () => null}
        equipo={{
          ultimosResultados: () => [
            { id: 'a', jornada: '2', fechaHora: '2025-10-01T16:00:00Z', esLocal: false, rival: 'CV Getafe', rivalClubIdExterno: null, setsFavor: 3, setsContra: 0, detalleSets: null },
          ],
        }}
      >
        <FilaPartidoModulo partido={partido()} onAbrir={onAbrir} />
      </ProveedorAnalisisRival>
    )
    fireEvent.click(pulsable())
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('CV Getafe')).toBeInTheDocument()
    expect(onAbrir).not.toHaveBeenCalled()
  })

  it('sin proveedor o sin id de equipo, el nombre no es pulsable', () => {
    const { rerender } = render(<FilaPartidoModulo partido={partido()} onAbrir={() => {}} />)
    expect(screen.queryByTitle(/Ver información del equipo|Ver últimos resultados/)).toBeNull()
    rerender(
      <ProveedorAnalisisRival cargar={async () => null} cargarEquipo={async () => null} equipo={{ ruta: '/admin/equipo' }}>
        <FilaPartidoModulo partido={{ ...partido(), equipoId: '' }} onAbrir={() => {}} />
      </ProveedorAnalisisRival>
    )
    expect(screen.queryByTitle(/Ver información del equipo|Ver últimos resultados/)).toBeNull()
  })
})
