import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  FixtureDTO,
  ResultadoDTO,
} from './CompetitionProvider'

// Proveedor "manual" (issue #358): sin catálogo ni sincronización real — el
// admin sigue creando/editando `competiciones`/`partidos` a mano
// (crearPartido, app/admin/temporadas/actions.ts), como hoy. Existe para que
// CompetitionService tenga siempre un CompetitionProvider con el que operar,
// incluso cuando el proveedor de una competición es el sembrado por defecto
// ('manual', migrations/1790013705627_357-modelo-datos-competiciones.sql).
export class ManualAdapter implements CompetitionProvider {
  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    return []
  }

  async getFixtures(_ref: CompetitionRef): Promise<FixtureDTO[]> {
    return []
  }

  async getResults(_ref: CompetitionRef): Promise<ResultadoDTO[]> {
    return []
  }

  async getStandings(_ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    return []
  }
}
