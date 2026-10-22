import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionRef,
  ContextoOrganizador,
  FixtureDTO,
  OpcionCatalogoExterno,
  PartidoCompeticionDTO,
  ResultadoDTO,
} from './CompetitionProvider'
import {
  type ClasificacionFila,
  type Competicion,
  type ConfigFederacion,
  type DatosGrupo,
  type Division,
  type Fase,
  type GrupoCompeticion,
  type Jornada,
  type PartidoConJornada,
  type PartidoFederacion,
  type TipoCompeticion,
  type ZonaDeLosPartidos,
  estadoPartido,
  fechaHoraISO,
  idClubFederacion,
  normalizarCategoria,
  normalizarGenero,
  numeroONulo,
  obtenerJSONFederacion,
  setsDetalle,
  sinProgramar,
  temporadaFederacionActual,
} from './fontventaApoyo'

// Cliente del backend de Fontventa, que usan las federaciones FMVB
// (intranet.fmvoley.com) y RFEVB (rfevb.fontventa.com): mismos endpoints,
// mismos nombres de campo y mismos formatos de fecha. Cada adaptador de
// federación es una clase independiente que implementa `CompetitionProvider`
// y se apoya en un `ClienteFontventa` por composición (nunca por herencia):
// que dos federaciones compartan proveedor de software hoy no obliga a que se
// comporten igual mañana, y cada adaptador puede sustituir cualquier método
// sin tocar al otro (ver «Adaptadores de federación» en
// docs/ARCHITECTURE.md). Si una federación cambia la forma de su respuesta,
// su adaptador rompe hasta que se actualice.

export class ClienteFontventa {
  // getFixtures/getResults/getCompetitionMatches comparten el mismo fetch de
  // jornadas+partidos por grupo — CompetitionService las llama juntas y esta
  // caché evita duplicar ~22 peticiones por sincronización (una liga
  // federada suele tener 22 jornadas).
  private readonly cachePartidos = new Map<string, Promise<PartidoConJornada[]>>()

  constructor(
    private readonly config: ConfigFederacion,
    private readonly contexto?: ContextoOrganizador
  ) {}

  obtenerJSON<T>(ruta: string, params: Record<string, string | number>): Promise<T> {
    return obtenerJSONFederacion<T>(this.config, ruta, params)
  }

  idClub(): string {
    return idClubFederacion(this.config, this.contexto)
  }

  private async partidosDelGrupo(grupoId: string): Promise<PartidoConJornada[]> {
    let promesa = this.cachePartidos.get(grupoId)
    if (!promesa) {
      promesa = (async () => {
        const jornadas = await this.obtenerJSON<Jornada[]>('competiciones/getJornadasGrupo', { grupoId })
        const porJornada = await Promise.all(
          jornadas.map(async (jornada) => {
            const partidos = await this.obtenerJSON<PartidoFederacion[]>('competiciones/getPartidosByJornada', {
              jornadaId: jornada.id,
            })
            return partidos.map((p): PartidoConJornada => ({ ...p, jornadaNumero: jornada.numero }))
          })
        )
        return porJornada.flat()
      })()
      this.cachePartidos.set(grupoId, promesa)
    }
    return promesa
  }

  private async datosGrupo(grupoId: string | number): Promise<DatosGrupo> {
    return this.obtenerJSON<DatosGrupo>('competiciones/getDatosGrupoCompeticion', { grupoId })
  }

  private aCompeticionCatalogo(externalId: string, datos: DatosGrupo): CompeticionCatalogoDTO {
    return {
      externalId,
      temporadaExterna: temporadaFederacionActual(),
      categoria: normalizarCategoria(datos.competicion),
      genero: normalizarGenero(datos.competicion),
      division: datos.division || null,
      grupo: datos.nombre || null,
      tipoCompeticion: datos.tipoCompeticion || null,
    }
  }

  // Alcance: solo los grupos que da el adaptador (los del club propio), no el
  // catálogo completo de la federación — es lo único que un admin necesita
  // para enlazar sus propios equipos. Cada federación sabe de dónde salen.
  async listCompetitions(idsGrupos: (string | number)[]): Promise<CompeticionCatalogoDTO[]> {
    const gruposUnicos = [...new Set(idsGrupos)]
    return Promise.all(gruposUnicos.map(async (grupoId) => this.aCompeticionCatalogo(String(grupoId), await this.datosGrupo(grupoId))))
  }

  // Búsqueda directa de un grupo por su id externo, vía de escape cuando
  // `listCompetitions` no lo trae aunque el club sí compita ahí. Un grupoId
  // inexistente responde 200 con `nombre`/`competicion`/etc. a `null` (sin
  // marcar Error.HasError), no un 404 — por eso se detecta por `nombre`
  // ausente, no por el status.
  async buscarPorId(externalId: string): Promise<CompeticionCatalogoDTO | null> {
    const datos = await this.datosGrupo(externalId)
    if (!datos.nombre) return null
    return this.aCompeticionCatalogo(externalId, datos)
  }

  // Exploración en cascada del catálogo completo, mismos endpoints y orden
  // que el selector Tipo→Competición→División→Fase→Grupo de las webs de las
  // federaciones.
  async listarTiposCatalogo(): Promise<OpcionCatalogoExterno[]> {
    const tipos = await this.obtenerJSON<TipoCompeticion[]>('competiciones/getTiposCompeticion', {})
    return tipos.map((t) => ({ id: String(t.id), nombre: t.nombre }))
  }

  async listarCompeticionesDeTipo(tipoId: string): Promise<OpcionCatalogoExterno[]> {
    const competiciones = await this.obtenerJSON<Competicion[]>('competiciones/getCompeticiones', { tipoCompeticionId: tipoId })
    return competiciones.map((c) => ({ id: String(c.id), nombre: c.nombre_comp.trim() }))
  }

  // El nombre del endpoint ("competiciones por temporada") es el de la propia
  // API, pero lo que devuelve es el nivel de «división» (p. ej. para
  // «SENIOR MASCULINO»: «1ª DIVISIÓN AUT. PREFERENTE», «2ª DIVISIÓN AUT.
  // PREFERENTE»...) — su `id` es el que pide después `listarFasesDeDivision`
  // como `competicionTemporadaId`.
  async listarDivisionesDeCompeticion(competicionId: string): Promise<OpcionCatalogoExterno[]> {
    const divisiones = await this.obtenerJSON<Division[]>('competiciones/getCompeticionesTemporada', { competicionId })
    return divisiones.map((d) => ({ id: String(d.id), nombre: d.nombre }))
  }

  async listarFasesDeDivision(divisionId: string): Promise<OpcionCatalogoExterno[]> {
    const fases = await this.obtenerJSON<Fase[]>('competiciones/getFasesCompeticion', { competicionTemporadaId: divisionId })
    return fases.map((f) => ({ id: String(f.id), nombre: f.nombre }))
  }

  // Último nivel: el `id` de cada grupo es el `grupoId`/`external_id` real que
  // resuelve después `buscarPorId()`.
  async listarGruposDeFase(faseId: string): Promise<OpcionCatalogoExterno[]> {
    const grupos = await this.obtenerJSON<GrupoCompeticion[]>('competiciones/getGruposCompeticion', { faseId })
    return grupos.map((g) => ({ id: String(g.id), nombre: g.nombre }))
  }

  async getFixtures(ref: CompetitionRef, zonasDeLosPartidos: ZonaDeLosPartidos): Promise<FixtureDTO[]> {
    const miClubId = this.idClub()
    const partidos = (await this.partidosDelGrupo(ref.externalId)).filter(
      (p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId
    )
    const zonaDe = await zonasDeLosPartidos(partidos)
    // La federación crea el partido en el calendario sin hora ni pabellón
    // hasta ~2 semanas antes del encuentro, con la fecha de referencia de la
    // jornada y hora "0:00": se carga marcado como fecha por confirmar y una
    // sincronización posterior le pone fecha real.
    return partidos.map((p): FixtureDTO => {
      const esLocal = p.clubLocalId === miClubId
      // El pabellón del feed se guarda también de local — un partido
      // sincronizado no tiene cancha propia (`eventos.cancha_id` nulo) y sin
      // esto se quedaba sin lugar en todas las ventanas. Sin pabellón todavía
      // (partido sin programar), `null`.
      const lugar = [p.pabellon, p.direccion].filter(Boolean).join(', ') || null
      return {
        externalId: String(p.id),
        rival: (esLocal ? p.equipo_visitante : p.equipo_local).trim(),
        fechaHoraISO: fechaHoraISO(p.fecha, p.hora, zonaDe(p)),
        esLocal,
        jornada: p.jornadaNumero,
        lugar,
        clubIdExterno: miClubId,
        rivalClubIdExterno: esLocal ? p.clubVisitanteId : p.clubLocalId,
        fechaPorConfirmar: sinProgramar(p),
      }
    })
  }

  async getResults(ref: CompetitionRef): Promise<ResultadoDTO[]> {
    const miClubId = this.idClub()
    const partidos = await this.partidosDelGrupo(ref.externalId)
    return partidos
      .filter((p) => p.clubLocalId === miClubId || p.clubVisitanteId === miClubId)
      .map((p): ResultadoDTO => {
        const estado = estadoPartido(p)
        if (estado !== 'finalizado') return { externalId: String(p.id), estado }

        const esLocal = p.clubLocalId === miClubId
        const setsLocal = numeroONulo(p.sets_local)
        const setsVisitante = numeroONulo(p.sets_visitante)
        const detalleSets = setsDetalle(p, esLocal)
        return {
          externalId: String(p.id),
          estado,
          setsFavor: esLocal ? setsLocal : setsVisitante,
          setsContra: esLocal ? setsVisitante : setsLocal,
          ...(detalleSets && { detalleSets }),
        }
      })
  }

  // Todos los partidos del grupo, con local y visitante tal cual.
  async getCompetitionMatches(ref: CompetitionRef, zonasDeLosPartidos: ZonaDeLosPartidos): Promise<PartidoCompeticionDTO[]> {
    const partidos = await this.partidosDelGrupo(ref.externalId)
    const zonaDe = await zonasDeLosPartidos(partidos)
    return partidos.map((p): PartidoCompeticionDTO => {
      const estado = estadoPartido(p)
      const base: PartidoCompeticionDTO = {
        externalId: String(p.id),
        jornada: p.jornadaNumero,
        fechaHoraISO: fechaHoraISO(p.fecha, p.hora, zonaDe(p)),
        fechaPorConfirmar: sinProgramar(p),
        localNombre: p.equipo_local.trim(),
        localClubIdExterno: p.clubLocalId || null,
        visitanteNombre: p.equipo_visitante.trim(),
        visitanteClubIdExterno: p.clubVisitanteId || null,
        estado,
      }
      if (estado !== 'finalizado') return base
      const detalle = setsDetalle(p, true)
      return {
        ...base,
        setsLocal: numeroONulo(p.sets_local),
        setsVisitante: numeroONulo(p.sets_visitante),
        ...(detalle && { detalleSets: detalle.map((s) => ({ local: s.favor, visitante: s.contra })) }),
      }
    })
  }

  async getStandings(ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    const miClubId = this.idClub()
    const filas = await this.obtenerJSON<ClasificacionFila[]>('competiciones/getClasificacionGrupo', {
      grupoId: ref.externalId,
    })
    return filas.map((f) => {
      const clubIdExterno = f.club_Id ? String(f.club_Id) : null
      return {
        equipoNombre: f.nombre.trim(),
        posicion: numeroONulo(f.posicion),
        puntos: numeroONulo(f.puntos),
        partidosJugados: numeroONulo(f.jugados),
        partidosGanados: numeroONulo(f.ganados),
        partidosPerdidos: numeroONulo(f.perdidos),
        partidosGanados3: numeroONulo(f.ganados3),
        partidosGanados2: numeroONulo(f.ganados2),
        partidosPerdidos1: numeroONulo(f.perdidos1),
        partidosPerdidos0: numeroONulo(f.perdidos0),
        setsFavor: numeroONulo(f.sets_a_favor),
        setsContra: numeroONulo(f.sets_en_contra),
        puntosFavor: numeroONulo(f.puntos_a_favor),
        puntosContra: numeroONulo(f.puntos_en_contra),
        // Id de club por fila, para el escudo y para identificar el equipo
        // propio comparando ids (como esLocal en getFixtures) en vez de por
        // nombre.
        clubIdExterno,
        esEquipoPropio: clubIdExterno === miClubId,
      }
    })
  }
}
