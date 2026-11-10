import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import PaginaResumen from '@/app/admin/page'
import PaginaPersonas from '@/app/admin/personas/page'
import PaginaOperaciones from '@/app/admin/operaciones/page'
import PaginaPabellones from '@/app/admin/pabellones/page'
import PaginaCuadranteAdmin from '@/app/admin/cuadrante/page'
import PaginaEstadisticas from '@/app/admin/estadisticas/page'
import PaginaAjustesKpi from '@/app/admin/ajustes/kpi/page'
import PaginaEquipos from '@/app/admin/temporadas/[id]/equipos/page'
import PaginaDetalleTemporada from '@/app/admin/temporadas/[id]/page'
import PaginaEntrenador from '@/app/entrenador/page'
import PaginaCuadranteEntrenador from '@/app/entrenador/cuadrante/page'
import PaginaActaPublicaLiga from '@/app/liga/acta/[partido]/page'
import PaginaConfigurarVerificacion from '@/app/configurar-verificacion/page'
import PantallaEquipoLectura from '@/components/equipos/PantallaEquipoLectura'
import PestanaEvolucionEquipo from '@/app/admin/temporadas/[id]/equipos/[equipoId]/PestanaEvolucionEquipo'
import { conTransaccion, conTransaccionSistema, conLecturasAgrupadas } from '@/lib/db/conTransaccion'
import { clienteComo } from '../setup/clienteComo'
import { construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import type { USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { admin, idDeUsuarioDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { contarTransacciones, type TransaccionesAbiertas } from '../setup/contarTransacciones'

// Techdebt #971: vigila en CI la convención de #899 («una página abre las
// menos transacciones posibles», CLAUDE.md §Desarrollo y docs/TESTING.md
// §«Transacciones por página»). Cada fila fija el máximo de transacciones de
// usuario (`app.current_user_id`) y de sistema (`app.contexto`) que abre la
// página con los datos de prueba base.
//
// Cómo se mide: `contarTransacciones` mira el `BEGIN; select set_config(…)`
// de cada cliente del pool. El inicio de sesión del test queda fuera; el
// layout no se cubre (se llama a la página como función). Fuera de un
// renderizado real de React, `cache()` no memoriza, así que `obtenerClubActual()`
// o `obtenerIdentidad()` cuentan cada vez que se llaman: los números de
// «sistema» son un techo por encima de lo que abre la página en producción, y
// por eso el límite es «como máximo», no «exactamente». Bajarlo es libre; SUBIRLO obliga a
// cambiar esta tabla y a justificarlo en la PR.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

let temporadaId = ''
let equipoId = ''
beforeAll(async () => {
  const { data } = await admin
    .from('temporadas')
    .insert({ nombre: `Temporada de prueba ${randomUUID()}`, fecha_inicio: '2030-09-01', fecha_fin: '2031-06-30', activa: false })
    .select('id')
    .single()
  temporadaId = limpieza.temporada(data!.id as string)
  const { data: equipo } = await admin.from('equipos').insert({ nombre: `Equipo de prueba ${randomUUID()}`, temporada_id: temporadaId }).select('id').single()
  equipoId = limpieza.equipo(equipo!.id as string)
})

interface CasoPagina {
  nombre: string
  usuario: keyof typeof USUARIOS_PRUEBA
  cargar: () => Promise<unknown>
  maximo: TransaccionesAbiertas
  /** Qué escritura o rama explica el límite, si la página escribe. */
  nota?: string
}

function casos(): CasoPagina[] {
  const vacio = { searchParams: Promise.resolve({}) }
  return [
    { nombre: 'Admin › Resumen', usuario: 'admin', cargar: () => PaginaResumen(), maximo: { usuario: 2, sistema: 7 } },
    { nombre: 'Admin › Personas', usuario: 'admin', cargar: () => PaginaPersonas(), maximo: { usuario: 2, sistema: 2 } },
    { nombre: 'Admin › Operaciones', usuario: 'admin', cargar: () => PaginaOperaciones(vacio), maximo: { usuario: 2, sistema: 2 } },
    { nombre: 'Admin › Pabellones', usuario: 'admin', cargar: () => PaginaPabellones(), maximo: { usuario: 2, sistema: 2 } },
    { nombre: 'Admin › Cuadrante', usuario: 'admin', cargar: () => PaginaCuadranteAdmin(vacio), maximo: { usuario: 2, sistema: 4 } },
    { nombre: 'Ajustes › KPI', usuario: 'admin', cargar: () => PaginaAjustesKpi(), maximo: { usuario: 1, sistema: 2 } },
    { nombre: 'Admin › Estadísticas', usuario: 'admin', cargar: () => PaginaEstadisticas(vacio), maximo: { usuario: 2, sistema: 3 } },
    {
      nombre: 'Admin › Temporada › Equipos',
      usuario: 'admin',
      cargar: () => PaginaEquipos({ params: Promise.resolve({ id: temporadaId }), ...vacio }),
      maximo: { usuario: 2, sistema: 2 },
    },
    {
      nombre: 'Admin › Temporada › Detalle',
      usuario: 'admin',
      cargar: () => PaginaDetalleTemporada({ params: Promise.resolve({ id: temporadaId }) }),
      maximo: { usuario: 2, sistema: 2 },
    },
    {
      // Feature #1066: la información de un equipo (las páginas de cada área solo comprueban su permiso y llaman a esta pantalla).
      nombre: 'Entrenador › Información del equipo',
      usuario: 'entrenadorPrincipal',
      cargar: () => PantallaEquipoLectura({ equipoId, volverHref: '/entrenador/partido', volverTexto: 'Volver a partidos' }),
      maximo: { usuario: 1, sistema: 2 },
    },
    {
      nombre: 'Admin › Equipo › Evolución',
      usuario: 'admin',
      cargar: async () => PestanaEvolucionEquipo({ temporadaId, equipoId, usuarioId: await idDeUsuarioDePrueba('admin') }),
      maximo: { usuario: 1, sistema: 1 },
    },
    { nombre: 'Entrenador › Inicio', usuario: 'entrenadorPrincipal', cargar: () => PaginaEntrenador(vacio), maximo: { usuario: 4, sistema: 9 },
      nota: 'Escribe: asegurarSesionesDeHoy materializa las sesiones de hoy fuera de las lecturas agrupadas, con sus propias transacciones.', },
    {
      nombre: 'Entrenador › Cuadrante',
      usuario: 'entrenadorPrincipal',
      cargar: () => PaginaCuadranteEntrenador(vacio),
      maximo: { usuario: 2, sistema: 3 },
    },
    {
      // Pública: con un partido que no existe acaba en notFound(), después de leer lo mismo que con uno real.
      nombre: 'Liga › Acta pública',
      usuario: 'admin',
      cargar: () => PaginaActaPublicaLiga({ params: Promise.resolve({ partido: randomUUID() }) }).catch(() => null),
      maximo: { usuario: 0, sistema: 2 },
    },
    {
      // Pantalla obligatoria del segundo factor (techdebt #1056): la sesión y el club, nada más.
      nombre: 'Configurar verificación',
      usuario: 'admin',
      cargar: () => PaginaConfigurarVerificacion(),
      maximo: { usuario: 0, sistema: 2 },
    },
  ]
}

describe('contarTransacciones', () => {
  it('cuenta aparte las de usuario y las de sistema, y una lectura agrupada cuenta una sola', async () => {
    const usuarioId = await idDeUsuarioDePrueba('admin')
    const { transacciones } = await contarTransacciones(async () => {
      await conTransaccion((c) => c.query('select 1'), usuarioId)
      await conTransaccion((c) => c.query('select 1'), usuarioId)
      await conTransaccionSistema((c) => c.query('select 1'))
      await conLecturasAgrupadas(
        () => Promise.all([1, 2, 3].map(() => conTransaccion((c) => c.query('select 1'), usuarioId))),
        usuarioId
      )
    })
    // 2 sueltas + 1 agrupada; 1 de sistema (más la que pueda abrir
    // obtenerClubActual() al agrupar, que se cuenta como de sistema).
    expect(transacciones.usuario).toBe(3)
    expect(transacciones.sistema).toBeGreaterThanOrEqual(1)
  })

  it('una página que abre una transacción de más supera su límite', async () => {
    const usuarioId = await idDeUsuarioDePrueba('admin')
    const { transacciones } = await contarTransacciones(async () => {
      await Promise.all([
        conTransaccion((c) => c.query('select 1'), usuarioId),
        conTransaccion((c) => c.query('select 1'), usuarioId),
        conTransaccion((c) => c.query('select 1'), usuarioId),
      ])
    })
    expect(transacciones.usuario).toBeGreaterThan(2)
  })
})

describe('Transacciones que abre cada página (techdebt #971)', () => {
  for (const nombre of casos().map((c) => c.nombre)) {
    it(`${nombre}: no supera su límite`, async () => {
      const caso = casos().find((c) => c.nombre === nombre)!
      // El inicio de sesión queda fuera de la medición: solo cuenta la página.
      const token = await clienteComo(caso.usuario)
      const { transacciones } = await contarTransacciones(() =>
        almacenCookiePeticion.run(construirCookieSesion(token), caso.cargar)
      )
      expect(transacciones.usuario, `${caso.nombre}: transacciones de usuario`).toBeLessThanOrEqual(caso.maximo.usuario)
      expect(transacciones.sistema, `${caso.nombre}: transacciones de sistema`).toBeLessThanOrEqual(caso.maximo.sistema)
    })
  }
})
