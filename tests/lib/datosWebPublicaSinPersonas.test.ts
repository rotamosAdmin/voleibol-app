import { describe, it, expect } from 'vitest'
import type { ClientBase } from 'pg'
import { obtenerDatosWebPublica } from '@/lib/webPublica/obtenerDatosWebPublica'

// Techdebt #1036: `datos.json` es público (repo público, GitHub Pages) y lo
// ven familias y menores. El formato (`PartidoAdmin`) tiene campos de personas
// (`entrenadorId`, `entrenadorNombre`, `convocatoria`, `respuestaActual`) que
// la web pública deja siempre a `null`. Este test lo fija sin base de datos:
// aunque una fila de las vistas `web_publica_*` trajera esas columnas, no
// llegan al JSON, y ningún campo de persona lleva valor en ningún sitio.

const CAMPOS_DE_PERSONAS = ['entrenadorId', 'entrenadorNombre', 'convocatoria', 'respuestaActual']
const PERSONA = 'Persona-Que-No-Debe-Publicarse'

const FILA_CLUB = {
  id: 'club-1',
  nombre: 'Club',
  nombre_corto: 'Club',
  escudo_url: null,
  paleta: null,
  temporada_nombre: '2026-27',
  patrocinadores_orden_aleatorio: false,
  zona_horaria: 'Europe/Madrid',
}

const FILA_PARTIDO = {
  id: 'partido-1',
  evento_id: 'evento-1',
  rival: 'Rival',
  es_local: true,
  lugar: null,
  direccion: null,
  estado: 'programado',
  jornada: '1',
  origen: 'manual',
  club_id_externo: null,
  rival_club_id_externo: null,
  fecha_por_confirmar: false,
  sets_favor: null,
  sets_contra: null,
  set1_favor: null,
  set1_contra: null,
  set2_favor: null,
  set2_contra: null,
  set3_favor: null,
  set3_contra: null,
  set4_favor: null,
  set4_contra: null,
  set5_favor: null,
  set5_contra: null,
  fecha_hora: '2026-11-08T10:00:00.000Z',
  duracion_minutos: 90,
  equipo_id: 'equipo-1',
  equipo_nombre: 'Senior',
  tipo_liga: null,
  categoria: null,
  competicion_grupo: null,
  tipo_competicion: null,
  proveedor_code: null,
  cancha_nombre: null,
  pabellon_nombre: null,
  pabellon_direccion: null,
  competicion_libre: null,
  tiene_competicion: false,
  competicion_nombre: null,
  competicion_categoria: null,
  competicion_genero: null,
  competicion_division: null,
  // Lo que NO debe salir aunque la vista lo trajera.
  entrenador_id: 'entrenador-1',
  entrenador_nombre: PERSONA,
  respuesta_actual: 'si',
  convocatoria: [{ nombre: PERSONA }],
}

const FILAS_POR_VISTA: Record<string, unknown[]> = {
  web_publica_club: [FILA_CLUB],
  web_publica_equipos: [{ id: 'equipo-1', nombre: 'Senior' }],
  web_publica_partidos: [FILA_PARTIDO],
  web_publica_clasificaciones: [],
  web_publica_partidos_competicion: [],
  web_publica_patrocinadores: [],
}

const cliente = {
  query: async (sql: string) => {
    const vista = Object.keys(FILAS_POR_VISTA).find((v) => new RegExp(`from ${v}\\b`).test(sql))
    if (!vista) throw new Error(`Consulta inesperada: ${sql}`)
    return { rows: FILAS_POR_VISTA[vista] }
  },
} as unknown as ClientBase

/** Cada `[ruta, valor]` de un campo de persona con valor distinto de `null`. */
function camposDePersonaConValor(nodo: unknown, ruta = '$'): string[] {
  if (Array.isArray(nodo)) return nodo.flatMap((v, i) => camposDePersonaConValor(v, `${ruta}[${i}]`))
  if (!nodo || typeof nodo !== 'object') return []
  return Object.entries(nodo).flatMap(([clave, valor]) => [
    ...(CAMPOS_DE_PERSONAS.includes(clave) && valor !== null && valor !== undefined ? [`${ruta}.${clave}`] : []),
    ...camposDePersonaConValor(valor, `${ruta}.${clave}`),
  ])
}

describe('datos.json de la web pública (techdebt #1036)', () => {
  it('los campos de personas van siempre a null y las columnas de personas de una fila no llegan al JSON', async () => {
    const { datos } = await obtenerDatosWebPublica(cliente, null)

    expect(datos.partidos).toHaveLength(1)
    for (const partido of datos.partidos) {
      for (const campo of CAMPOS_DE_PERSONAS) expect(partido).toHaveProperty(campo, null)
    }
    expect(camposDePersonaConValor(datos)).toEqual([])

    const json = JSON.stringify(datos)
    expect(json).not.toContain(PERSONA)
    expect(json).not.toContain('entrenador-1')
  })
})
