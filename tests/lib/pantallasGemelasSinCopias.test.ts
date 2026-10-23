import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Techdebt #909: las pantallas que existen una vez por rol comparten implementación
// (docs/ARCHITECTURE.md §Patrones «Pantallas gemelas por rol»). Este test falla si
// una página o un layout de área vuelve a montar a mano lo que ya hace el componente común.

const leer = (ruta: string) => readFileSync(join(process.cwd(), ruta), 'utf-8')

const AREAS = ['admin', 'entrenador', 'deportista', 'familia', 'arbitro']

describe('pantallas gemelas sin copias', () => {
  it.each(AREAS)('el layout de %s arranca con cargarLayoutArea y monta LayoutArea', (area) => {
    const texto = leer(`app/${area}/layout.tsx`)
    expect(texto).toContain('cargarLayoutArea(')
    expect(texto).toContain('<LayoutArea')
    // Nada de montar a mano lo que ya hacen el helper y el componente común.
    expect(texto).not.toMatch(/<AppLayout\b/)
    expect(texto).not.toMatch(/obtenerIdentidad|obtenerClubActual|PatrocinadoresCabecera|ProveedorAnalisisRival/)
  })

  it.each(['admin', 'entrenador'])('el cuadrante de %s usa VistaCuadrante y no repite la rejilla ni los filtros', (area) => {
    const texto = leer(`app/${area}/cuadrante/page.tsx`)
    expect(texto).toContain('<VistaCuadrante')
    expect(texto).not.toMatch(/<(WeekGrid|FiltrosCuadrante|SelectorSemanaCuadrante|LeyendaTiposLiga)\b/)
  })

  it.each(['deportista', 'familia'])('el calendario de %s usa VistaCalendarioEquipos', (area) => {
    const texto = leer(`app/${area}/calendario/page.tsx`)
    expect(texto).toContain('<VistaCalendarioEquipos')
    expect(texto).not.toMatch(/<(WeekGrid|TrainingCard|SelectorSemanaCuadrante)\b/)
  })

  it.each(['admin', 'entrenador'])('la pantalla «Más» de %s usa PantallaMas', (area) => {
    const texto = leer(`app/${area}/mas/page.tsx`)
    expect(texto).toContain('<PantallaMas')
    expect(texto).not.toMatch(/<(PageHeader|FilaPrivacidadMas|Link)\b/)
  })

  it('los detalles de próximo entrenamiento y partido comparten «¿Asistirás?»', () => {
    for (const f of ['DetalleProximoEntrenamientoModal', 'DetalleProximoPartidoModal']) {
      const texto = leer(`components/deportista/${f}.tsx`)
      expect(texto).toContain('<BloqueAsistencia')
      expect(texto).not.toContain('fetch(')
    }
  })
})
