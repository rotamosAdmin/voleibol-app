import { vi } from 'vitest'

export type RespuestaSupabase = { data?: unknown; error?: unknown }

const METODOS_ENCADENABLES = ['select', 'eq', 'neq', 'in', 'order', 'insert', 'update', 'delete'] as const

type MetodoEncadenable = (typeof METODOS_ENCADENABLES)[number]

export type ConsultaMock = Record<MetodoEncadenable, ReturnType<typeof vi.fn>> & {
  single: ReturnType<typeof vi.fn>
  maybeSingle: ReturnType<typeof vi.fn>
  then: Promise<RespuestaSupabase>['then']
}

/**
 * Mock mínimo del cliente de Supabase para tests de componentes: cada
 * componente probado aquí se testea con la BD sustituida por este mock — la
 * lógica de RLS/triggers/funciones SQL ya la cubre `tests/rpc`/`tests/api`
 * contra Supabase local real; lo que se quiere probar aquí es el estado y
 * las decisiones de la UI (qué payload arma, qué RPC llama, cómo reacciona
 * a un error).
 *
 * `encolarFrom()`/`encolarRpc()` registran, en el orden en que se van a
 * consumir, la respuesta que debe devolver cada llamada a
 * `supabase.from(...)`/`supabase.rpc(...)` del componente bajo test — no
 * importa qué tabla o método intermedio (select/eq/in/neq/order/insert/
 * update) se use, solo el orden de llegada. Si un componente hace más
 * llamadas de las encoladas, la respuesta por defecto es `{ data: null,
 * error: null }`.
 */
export function crearSupabaseMock() {
  const colaFrom: RespuestaSupabase[] = []
  const colaRpc: RespuestaSupabase[] = []

  function siguiente(cola: RespuestaSupabase[]): RespuestaSupabase {
    return cola.shift() ?? { data: null, error: null }
  }

  function construirBuilder(cola: RespuestaSupabase[]): ConsultaMock {
    const builder = {} as ConsultaMock
    for (const metodo of METODOS_ENCADENABLES) {
      builder[metodo] = vi.fn(() => builder)
    }
    builder.single = vi.fn(() => Promise.resolve(siguiente(cola)))
    builder.maybeSingle = vi.fn(() => Promise.resolve(siguiente(cola)))
    // Los métodos intermedios devuelven el propio builder (encadenable); al
    // hacer `await` sobre él (sin `.single()`), JS llama a `.then` — el punto
    // donde de verdad se "resuelve" la respuesta encolada.
    builder.then = ((onFulfilled, onRejected) => Promise.resolve(siguiente(cola)).then(onFulfilled, onRejected)) as ConsultaMock['then']
    return builder
  }

  const from = vi.fn(() => construirBuilder(colaFrom))
  const rpc = vi.fn(() => Promise.resolve(siguiente(colaRpc)))

  const storageUpload = vi.fn(() => Promise.resolve({ data: { path: 'ruta-falsa' }, error: null }))
  const storageGetPublicUrl = vi.fn(() => ({ data: { publicUrl: 'https://ejemplo.test/foto.jpg' } }))

  return {
    from,
    rpc,
    auth: {
      // getUser() la sigue usando FormularioIncidencia.tsx (fuera de alcance
      // de la techdebt #118, ver issue #70) — el resto de métodos de auth
      // (signInWithPassword/signOut/updateUser/resetPasswordForEmail) se
      // retiraron de aquí al migrar a Server Actions las pantallas de
      // login/recuperación/restablecimiento, los botones de cerrar sesión y
      // FilaEntrenador.tsx: sus tests mockean los módulos de acciones
      // correspondientes en vez de este cliente.
      getUser: vi.fn(() => Promise.resolve({ data: { user: { id: 'usuario-test' } }, error: null })),
    },
    storage: {
      from: vi.fn(() => ({ upload: storageUpload, getPublicUrl: storageGetPublicUrl })),
    },
    encolarFrom(respuesta: RespuestaSupabase) {
      colaFrom.push(respuesta)
    },
    encolarRpc(respuesta: RespuestaSupabase) {
      colaRpc.push(respuesta)
    },
  }
}

export type SupabaseMock = ReturnType<typeof crearSupabaseMock>
