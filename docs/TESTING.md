# Estrategia de pruebas

Reglas vigentes de la suite. La historia de cómo se llegó a cada una
(diagnósticos de timeouts, carreras, acumulación de datos) está en
`docs/PROJECT_HISTORY.md` §«Historia de la suite de tests».

## Proyectos y comandos

| Comando | Qué ejecuta |
|---|---|
| `npm run test:ui` | Proyecto `componentes`: `tests/components/**` (jsdom, `pool: 'vmThreads'`, jsdom una vez por *worker*) |
| `npm run test:db` | Proyecto `integracion`: `tests/lib`, `tests/rpc`, `tests/api`… (Node, contra el Supabase local), **en serie** (`maxWorkers: 1`) |
| `npm run test:cambios` | Los tests afectados por lo cambiado respecto a `origin/main` (ver «Antes de hacer commit») |
| `npm run test` | La suite completa |
| `npm run lint -- --max-warnings 0` | Lint, exigido sin errores ni avisos en CI (`docs/CI.md` §«Lint») |

Los dos proyectos no corren a la vez (`sequence.groupOrder`): el de
integración satura la máquina y dejaba sin CPU a los de componentes.

`vitest.config.mts` fija `TZ=UTC` para ambos proyectos, como los procesos de
Vercel: un formateo de fecha que no pase por `lib/formatoFecha.ts` con la
zona del club falla en los tests aunque el ordenador esté en hora de Madrid.
Los tests de `lib/zonaHoraria.ts` y `lib/formatoFecha.ts` usan además otras
zonas (`Atlantic/Canary`, Buenos Aires, Calcuta) para comprobar que nada
sigue fijado a Madrid. En los tests de integración, la zona es la de la base
local (`ZONA_HORARIA_POR_DEFECTO`); un test que la cambie la restaura.

Los tests de integración usan el **Postgres del Supabase local real** (no un
*mock* ni una copia de Producción): si el esquema local se desincroniza, hay
que reaplicar las migraciones (`docs/CI.md`). Solo necesitan Postgres: no
pasan por PostgREST, GoTrue ni Storage (techdebt #912). En CI se levanta
únicamente la imagen `supabase/postgres` (`docs/CI.md` §«Tests de
integración: solo Postgres»).

## Durante el desarrollo

- Componentes React: `npm run test:ui` (o el fichero concreto).
- SQL o rutas API: `npm run test:db` (o el fichero concreto).
- Alcance mixto: `npm run test:cambios`.

### Conexiones a la base de datos en los tests

El código de la app conecta con el rol `app_voleibol`, sujeto a RLS
(`DATABASE_URL_APP`, que `tests/setup/config.ts` deriva de la URL local).
Sembrar, limpiar y comprobar datos directamente va con la conexión de dueño:
`conTransaccionPropietario()` (`tests/setup/conTransaccionPropietario.ts`)
o `admin` (`seedUsuarios.ts`). Nunca ejercitar el código que se prueba con esa
conexión: se saltaría el RLS. Las funciones de lectura de `lib/` reciben un
usuario real del club (`idDeUsuarioDePrueba()` de `seedUsuarios.ts`).
Requisito local: el rol `app_voleibol` con contraseña `app_voleibol` (ver
`docs/CI.md`).

`admin` tiene la forma del subconjunto de supabase-js que usan los tests
(`from().select/insert/update/delete`, `eq`, `in`, `is`, `like`, `ilike`,
`order`, `single`, `maybeSingle`, `{ count, head }` y `rpc`), pero va sobre
`pg` con la conexión de dueño (`tests/setup/tablasPropietario.ts`), no por
PostgREST. Reproduce lo que los tests dan por hecho de PostgREST —`{ data,
error }` sin lanzar, valores en JSON, el error `PGRST116` de `single()`,
relaciones embebidas resueltas por las claves foráneas, `!inner` y filtros
`eq('relacion.columna', …)`—, fijado en `tests/setup/tablasPropietario.test.ts`.
Un método o una forma de `select` que no soporte (alias, `upsert`, `or`…)
falla con un error explícito: se añade al helper y a su test.
`tablasComoRol('anon' | 'authenticated')` ejecuta lo mismo con `set local
role`, para comprobar qué expondría la Data API
(`tests/rpc/politicasLecturaAutenticados.test.ts`).

Storage no se levanta en la integración: los tests que llegan a
`crearClienteSupabaseAdmin()` lo simulan con `vi.mock('@/lib/supabaseAdmin', …)`
(ver `tests/lib/escudosGuardados.test.ts`). La configuración de los buckets
(privado, sin policies de lectura) se comprueba en SQL
(`tests/rpc/bucketIncidenciasPrivado.test.ts`).

Una relación embebida muchos-a-uno (`select('..., eventos(...)')`) llega
como objeto pero se tipa como array (igual que en supabase-js sin los tipos
generados): se lee con `relacionUna<T>()` (`tests/setup/relacionUna.ts`), no
con `as any`.

### Transacciones por página

`tests/lib/transaccionesPorPagina.test.ts` vigila la convención de «una página
abre las menos transacciones posibles» (`docs/ARCHITECTURE.md` §«Transacciones
por petición»). `contarTransacciones()` (`tests/setup/contarTransacciones.ts`)
cuenta en ejecución las que abre una llamada, mirando el
`BEGIN; select set_config(…)` de cada cliente del pool: las de **usuario**
(`app.current_user_id`: `conTransaccion`, `conLecturasAgrupadas`) por un lado y
las de **sistema** (`app.contexto`: `conTransaccionSistema`) por otro. Una
consulta que reutiliza la conexión de `conLecturasAgrupadas` no cuenta.

- La tabla del test fija, por página, el **máximo** de cada tipo (medido al
  crearla). Bajarlo es libre; **subirlo obliga a cambiar la tabla y a
  justificarlo en la PR**. Es «como máximo», no «exactamente», para no romper
  con cambios legítimos.
- Una página nueva que lea datos entra en la tabla con su medida. Si escribe,
  su fila lleva en `nota` qué escritura explica el límite.
- El inicio de sesión del test queda fuera de la medición y el `layout` no se
  cubre (la página se llama como función).
- Fuera de un renderizado real, `cache()` de React no memoriza:
  `obtenerClubActual()`, `obtenerIdentidad()`… cuentan cada vez que se llaman.
  Los números de **sistema** son por eso un techo por encima de lo que abre la
  página en producción; el de usuario es fiel.
- Los datos de prueba base pueden dejar sin ejecutar ramas de una página (p. ej.
  canceladas con hueco libre): el límite cubre lo que la página abre con ellos.

### Contraseñas filtradas sin red (Have I Been Pwned)

Fijar una contraseña elegida por la persona consulta Have I Been Pwned
(`comprobarContrasenaElegida`, techdebt #1042). `tests/setup/sinRedContrasenasFiltradas.ts`
(setupFile del proyecto `integracion`) envuelve `fetch` y responde a esa URL
con un rango vacío, así que ningún test depende del servicio. Para probar una
contraseña filtrada, el test da su propia respuesta con
`vi.stubGlobal('fetch', …)` y la quita con `vi.unstubAllGlobals()`.

Con los parámetros de scrypt de #1042, cada hash o login cuesta medio segundo:
un fichero que cree muchas cuentas reutiliza un mismo hash
(`hashPasswordCorrecta()` en `tests/lib/authActions.test.ts`), y un bloque con
muchos logins seguidos sube su límite (`describe(…, { timeout: 60_000 }, …)`).

### `server-only` en los tests

`lib/db/pool.ts`, `lib/supabaseAdmin.ts` y los demás módulos con secretos
importan `server-only` (techdebt #1043), que fuera del entorno `react-server`
de Next lanza al importarse. `vitest.config.mts` lo resuelve, en los dos
proyectos, a su módulo vacío (`node_modules/server-only/empty.js`): un test
no necesita mockearlo.

### Recarga de la pantalla desde las acciones (`refresh()`)

`refresh()` y `revalidatePath()` de `next/cache` lanzan fuera de una petición
real, así que `tests/setup/mockNextCache.ts` (setupFile del proyecto
`integracion`) los sustituye por espías en todos los tests y los limpia antes
de cada uno: **no hace falta `vi.mock('next/cache')` en cada fichero**.

- Una acción que recarga la pantalla se prueba en su test de acción:
  `vi.mocked(refresh).mockClear()` justo antes de la llamada (la preparación
  del test puede haber llamado a otras acciones), y después
  `expect(refresh).toHaveBeenCalled()` si salió bien o
  `expect(refresh).not.toHaveBeenCalled()` si fue rechazada.
- Los tests de componente (`tests/components`) ya no comprueban la recarga de
  las acciones migradas: mockean la acción y el componente no recarga. Solo
  comprueban `router.refresh` en los casos que lo conservan (tras un `fetch`,
  con `router.push`…, los marcados con `refresh-cliente:`).
- `tests/lib/refrescoDesdeAcciones.test.ts` falla si aparece un
  `router.refresh()` sin su nota `// refresh-cliente: <motivo>`.

### Design System y confirmaciones (techdebt #904)

- `tests/lib/designSystemSinDesviaciones.test.ts` falla si en `app/`, `components/`, `layout/` o `lib/` aparece un `confirm()`/`alert()` (salvo `lib/useAvisoCambiosSinGuardar.ts`), un `rounded-xl` o mayor, una sombra fuera de `Modal` y los popovers de su lista, un icono que no sea de `lucide-react`, un `strokeWidth` distinto de 1.5, 1.75, 2.25 o 2.5, o un `estadoVacio` que no sea un `EmptyState` (o `null`). Una excepción nueva se añade a la lista del propio test, con su motivo.
- Los colores los vigila `tests/lib/clasesColorTokens.test.ts`.
- Una confirmación es un modal, no un `confirm` que se mockea: en los tests, `tests/setup/confirmacion.ts` (`mensajeDeConfirmacion()` lee la pregunta, `responderConfirmacion(true|false)` pulsa el botón que confirma o «Cancelar», `hayConfirmacion()` comprueba que no se ha preguntado).

### Autorización de las Server Actions

`tests/lib/accionesConAutorizacionComun.test.ts` recorre los ficheros
`'use server'` y falla si uno importa `obtenerUsuarioActual` o
`comprobarPermiso` (la sesión y el permiso se comprueban en
`lib/actions/accion.ts`) o define un `autorizar()` / `cuentaDeLaSesion()`
propio. Una acción sin sesión (login, solicitudes anónimas) se añade a
`EXCEPCIONES` con su motivo; el propio test falla si una excepción deja de
hacer falta. Ver `docs/ARCHITECTURE.md` §Patrones («Server Actions:
autorización y errores»).

Sin sesión, una acción responde `ERROR_SESION_CADUCADA` («Tu sesión ha
caducado…»), también las que antes respondían «No tienes permiso».

Techdebt #895, tres pruebas sistemáticas sobre todos los puntos de entrada
(el inventario está en `tests/setup/puntosDeEntradaServidor.ts`):

- **Estática** (`tests/lib/autorizacionAcciones.test.ts`): recorre con el
  compilador de TypeScript cada función exportada de un fichero
  `'use server'` y cada `GET`/`POST`/… de `app/api`, y falla si no llega
  —ella o una función de su mismo fichero— a una comprobación de sesión,
  permiso o secreto de cron. Lo público a propósito va en `PUBLICAS` con su
  motivo; un envoltorio de módulo que agrupa el permiso de varias acciones,
  en `ENVOLTORIOS` (el test comprueba que el propio envoltorio llega a una
  comprobación). Si una entrada de `PUBLICAS` desaparece o pasa a comprobar
  la sesión, el test pide quitarla.
- **Sin sesión** (`tests/lib/autorizacionAccionesAnonimo.test.ts`): importa
  cada acción y ruta no públicas y las llama sin cookie, con UUID ficticios
  como argumentos. Ninguna puede abrir una transacción (ni de usuario ni de
  sistema, medido con `contarTransacciones`), una acción no devuelve
  `{ ok: true }` y una ruta responde 401 o 403. No escribe nada: no necesita
  limpieza.
- **Matriz TS ↔ SQL** (`tests/rpc/matrizPermisosSql.test.ts`): crea un
  usuario por rol (y uno sin roles) en una transacción de dueño que acaba en
  `ROLLBACK` y compara cada función SQL de permisos (`es_admin()`,
  `puede_gestionar_personas()`…) con `tienePermiso()`. Una función de
  permisos nueva se añade a `FUNCIONES_SQL`.

### Fechas relativas al reloj real

Un test que guarde en la base o compare contra `now()`/`new Date()` una
fecha que deba ser futura (o pasada) no puede llevarla escrita a mano: se
calcula a partir de hoy, con `sumarDias(fechaHoyEnZonaClub(zona).fechaISO, n)`
(`lib/zonaHoraria.ts`), o se usa un año muy lejano (`2099-12-31`) si el
valor exacto no importa. Las fechas fijas cercanas solo valen en funciones
puras que reciben el «ahora» como parámetro (p. ej. `AHORA` en
`puedeActualizarResultadoPartido.test.ts`). Una fecha fija acaba quedando
en el pasado y rompe el test (o un `CHECK` de la base) semanas después.

---

## Antes de hacer commit

```
git fetch
npm run test:cambios
npm run lint -- --max-warnings 0
```

`test:cambios` es `vitest run --changed origin/main`: en los dos proyectos,
los tests que importan, directa o indirectamente, algún fichero cambiado
respecto a `main` —incluidos los que aún no tienen commit— y los propios
tests nuevos o modificados. Con `origin/main` desactualizado compara contra
una base antigua y ejecuta de más (nunca de menos); de ahí el `git fetch`.

La suite completa (`npm run test`) en local solo hace falta cuando el
análisis de imports no basta:

- Cambios SQL (migraciones, `docs/schema.sql`, RLS, funciones): los tests
  de integración hablan con la base de datos y no importan el `.sql`.
- Cambios de configuración o infraestructura de tests: `package.json`,
  `package-lock.json`, `vitest.config.*`, `tests/setup/**`,
  `next.config.ts`, `tsconfig*.json`, `.env.*`. Con `package.json` o
  `vitest.config.*` cambiados, el propio `test:cambios` ya lanza la suite
  entera (`forceRerunTriggers` de Vitest).
- Cambios en módulos muy compartidos (`lib/db/`, `lib/auth/`,
  `components/ui/`, `layout/`): `--changed` arrastraría casi toda la suite
  de todos modos.

La comprobación definitiva es la suite completa que GitHub Actions lanza en
cada PR que toque algo más que documentación: un fallo que `--changed` no
detecte (p. ej. datos de prueba compartidos entre ficheros sin un import
común) aparece ahí y se corrige en la misma rama. Tras el squash en `main`
solo se repite si el código mergeado no es exactamente el que ya se probó
en la PR (`docs/CI.md` §«Cuándo se ejecuta la suite en GitHub Actions»).

El resto de la comprobación final (criterios de aceptación y documentación)
está en `docs/WORKFLOW.md` §«Cierre de una rama».

---

## Accesibilidad (axe)

Techdebt #905. `tests/components/AccesibilidadComponentesBase.test.tsx` pasa `axe-core` (helper `esperarSinInfraccionesAxe`, `tests/components/setup/axe.ts`) por los componentes base de `components/ui/`: nombres accesibles, roles, atributos ARIA y etiquetas de campos. La regla `color-contrast` va desactivada porque jsdom no calcula estilos; el contraste de los tokens se fija en `docs/DESIGN.md` §2. Un componente base nuevo se añade a ese test. El foco del `Modal` (entrada, trampa de Tab, devolución, scroll) se prueba en `tests/components/Modal.test.tsx`; la guarda de `focus:outline-none` en `tests/lib/focoVisibleEnCampos.test.ts`.

## Tests intermitentes

- **Causa raíz antes que otro parche.** Si un test falla de forma
  intermitente por segunda vez tras un arreglo local, no se repite el mismo
  tipo de parche: se busca la causa estructural (configuración del runner,
  datos compartidos entre ficheros, CI). Se mide el coste de la corrección
  estructural antes de descartarla, y el comentario explicativo va donde
  está la causa (la configuración), no en el test.
- **Contención conocida:** la integración va en serie (`maxWorkers: 1`)
  porque varios ficheros en paralelo contra el mismo Postgres local
  competían por conexiones y por agregados globales sin filtro. `lib/db/pool.ts`
  tiene `max: 5`.
- **`retry: 1` documentado** en dos tests sensibles a la carga de la
  máquina (Docker con el stack de Supabase local en un Windows ya
  cargado): `tests/lib/generarSesiones.test.ts` y el caso «las dos sesiones
  de hoy de un par fusionado» de `tests/lib/paginaEntrenadorHome.test.ts`.
  Es un colchón ante la máquina, no la corrección de un fallo de lógica. Si
  fallan más de lo que el `retry` absorbe, se repasa el diagnóstico desde
  cero.
- **Entrenador compartido:** no se usa `principal@test.local` como
  `entrenador_habitual_id` de horarios en ficheros que llamen a
  `asegurarSesionesDeHoy()`: ese barrido no acota por equipo y recogería
  horarios de otros ficheros. Se usa un entrenador propio de usar y tirar
  (`crearPerfilDePrueba`/`borrarUsuarioDePrueba`).
- **Stubs globales en los tests de componentes** (bugfix #1023): los quita
  solo `tests/components/setup/setupTests.ts`, en su `afterEach` y
  **después** de `cleanup()`. Un fichero de test no lleva su propio
  `afterEach(vi.unstubAllGlobals)`: Vitest ejecuta los `afterEach` en orden
  inverso al de registro, así que iría antes del desmontaje. El planificador
  de React cede el hilo tras unos 5 ms, de modo que con la máquina cargada
  `findBy…` puede terminar con el componente pintado pero sus efectos de
  montaje pendientes, y el desmontaje los ejecuta ya sin `fetch`,
  `matchMedia`… simulados (`ResizeObserver is not defined` en
  `WebPublicaClub.test.tsx`). `ResizeObserver`, que jsdom no trae, se
  instala una vez para todo el fichero y no se quita. Lo vigila
  `tests/lib/testsComponentesSinUnstubPropio.test.ts`, y
  `tests/components/GlobalesTrasElTest.test.tsx` lo reproduce.
- **Antes de llamarlo intermitente, mirar la hora.** Un fallo que solo
  aparece de madrugada (entre las 0:00 y las 2:00 de Madrid) suele ser un
  rango de fecha sin desfase horario, no un test inestable (regla de
  `CLAUDE.md` §«Rangos de fecha en consultas SQL»).
- Historia de los fallos intermitentes ya resueltos:
  `docs/PROJECT_HISTORY.md` §«Historia de la suite de tests».

---

## Limpieza de datos de prueba

### Regla obligatoria: todo test que escriba en la base de datos deja la base como la encontró

Sin excepciones: **cualquier fila que un test cree en la base de datos —
directamente o a través de la acción/ruta que prueba— debe borrarse al
terminar**, también las que se crean de forma indirecta: familias que da de
alta una API, filas que escriben triggers (`auditoria_datos_personales`) o
cambios sobre los usuarios base de `USUARIOS_PRUEBA`, que no se borran
nunca. La base local es la misma que se usa para probar la app a mano (y no
se resetea entre ejecuciones), así que cualquier fuga se acumula en cada
pasada de la suite.

- Registrar cada fila para su borrado nada más crearla (regla siguiente):
  `limpieza.persona()`/`usuario()`/`familia()`/`equipo()`…
- Si la aplicación crea la fila (p. ej. una API que da de alta una
  familia), buscar su id justo tras la llamada y registrarlo igual.
- Si el test modifica un usuario base, deshacerlo en un `finally` y borrar
  la auditoría que deje (ver `tests/lib/proxy.test.ts`).
- Si la acción probada escribe sobre datos que **no** son de prueba (p. ej.
  `sincronizarCompeticionesActivas()` recorre todas las competiciones
  activas de la base, también las reales), dejar esos datos como estaban:
  `guardarEstadoCompeticiones()` para restaurar su estado, y
  `marcaDeTiempoBD()` + `borrarSincronizacionesDesde()` para el historial
  que escribe (ver `tests/lib/sincronizarCompeticionesActivas.test.ts`).
  Acotar por hora es seguro porque los ficheros de integración corren en
  serie.
- El club piloto tampoco se borra: `tests/setup/clubPiloto.ts` (primer paso
  del `globalSetup`, antes que los usuarios de prueba, que acusan la
  política vigente) rellena los datos del responsable del tratamiento y
  publica la política de privacidad desde la plantilla de `compliance/03`
  solo si faltan. En la base nueva de CI los pone este paso; en la local,
  ya migrada, no hace nada.
- Las sesiones que abren `clienteComo()`/`peticionComo()`/`accionComo()`
  y `crearSesion()` se borran solas al final de la pasada (teardown de
  `tests/setup/globalSetup.ts`); los intentos de acceso bloqueado de un
  usuario de prueba, al borrarlo con `borrarUsuarioDePrueba`; las
  cancelaciones de ocurrencias, con `borrarEquipoDePrueba`/
  `borrarPabellonDePrueba`.
- Cada alta y baja de una persona deja filas en
  `auditoria_datos_personales`: `borrarUsuarioDePrueba` y
  `limpieza.persona()` las borran también, por `persona_id`, con
  `borrarAuditoriaDePrueba()` (`tests/setup/seedUsuarios.ts`). Un fichero
  que borre personas por su cuenta debe llamar a ese helper, o borrar la
  auditoría de su club de prueba (ver `tests/rpc/rlsReal.test.ts`).
- Al escribir o revisar un test que escriba en la base de datos, comprobar
  que no deja nada: contar las filas de las tablas afectadas antes y
  después de ejecutar ese fichero.

### Restos de ejecuciones cortadas

`limpiar()` intenta cada paso aunque falle uno anterior y relanza el primer
error al final (si no, un fallo al borrar equipos dejaba sin borrar la liga
y lo que venía después). Pero si el proceso muere antes del `afterAll`
(Ctrl+C, timeout, fallo del worker), nada se borra: los registros viven en
memoria. Para las ligas de prueba (`logo_url = 'http://x/l.png'`, `code`
`liga-…`) hay un script manual contra la base local de `.env.test`:

- `npm run limpiar:restos-prueba` lista las que hay.
- `npm run limpiar:restos-prueba -- --borrar` las borra con sus ediciones,
  jornadas y partidos.

No hay barrido automático al inicio de la suite: un borrado global podría
tocar datos que no son de prueba. Los equipos, pabellones y temporadas de
prueba que queden de ejecuciones cortadas no tienen todavía script.

`limpiar()` borra cada tipo **en lote** (un `delete ... where id = any($1)`
por tabla, en una transacción por tipo). Al añadir un tipo nuevo a `registroDeLimpieza()`, borrarlo
también en lote (si no, el `afterAll` puede pasar del `hookTimeout` de
10 s). `borrarUsuariosDePrueba()` nunca borra a los usuarios base de
`USUARIOS_PRUEBA`, aunque se le pasen.

`borrarEquipoDePrueba`/`borrarPabellonDePrueba` reintentan ante un 23503
(`foreign_key_violation`): la limpieza de test borra en su propio orden
saltándose el `ON DELETE RESTRICT` que en Producción protege canchas y
equipos con horarios vigentes.

Si en local se acumulan datos de prueba (un test que no limpia), se rehace la
base local desde cero (`docs/CI.md`, «La migración baseline en una base
nueva»); no hay scripts SQL de limpieza en el repositorio.

### Regla obligatoria: registrar la limpieza ANTES de cualquier `expect()`

Un dato de prueba (`crearPerfilDePrueba`, `crearEquipoDePrueba`,
`crearPabellonDePrueba`, `crearOperacionDePrueba`, ...) debe quedar marcado
para su borrado **en el mismo momento en que se crea**, nunca como última
línea del `it`. Si la limpieza se escribe al final del cuerpo del test y
CUALQUIER `expect()` intermedio falla, esa línea no llega a ejecutarse y
la fila queda huérfana en la base local para siempre.

Dos formas válidas, ambas seguras frente a un `expect()` que falle a mitad
de test:

- **Registro + `registroDeLimpieza()`** (preferido cuando el fichero ya crea
  varios recursos de prueba): envolver el id nada más crearlo —
  `const id = limpieza.usuario(await crearPerfilDePrueba(...))` — y dejar un
  único `afterAll(() => limpieza.limpiar())` al principio del fichero.
  `registroDeLimpieza()` admite `equipo()`, `pabellon()`, `incidencia()`,
  `temporada()`, `operacion()`, `competicion()`, `usuario()`, `persona()`,
  `familia()` (borra la familia y su auditoría, que no lleva `persona_id`;
  sus vínculos caen en cascada) y `mensaje()` (un mensaje sin destinatario
  no lo alcanza `borrarEquipoDePrueba`).
  Si varios tests del mismo fichero reutilizan un valor no aleatorio (un
  nombre o email fijo, no generado con `randomUUID()`) que la propia
  aplicación valida como único, usar `afterEach(() => limpieza.limpiar())`
  en vez de `afterAll`: si no, esas filas coexistirían hasta el final del
  fichero y colisionarían entre sí (ver `tests/lib/personasActions.test.ts`).
- **`try/finally`** (cuando el test crea datos que no encajan en
  `registroDeLimpieza()`, p. ej. una fila de una tabla sin
  `borrarXDePrueba()` propio): envolver el cuerpo entero del test, con la
  limpieza en el `finally`. Ver `tests/api/importarHorarios.test.ts` /
  `tests/api/exportarHorarios.test.ts`.

Lo que NUNCA hay que escribir: crear el dato, hacer varios `expect()`, y
borrar el dato en la última línea del `it` sin `try/finally` ni registro
previo.

**Caso aparte, `incidencias`/`operaciones`:** una incidencia de prueba se
siembra con `sembrarIncidencia()` y se lee con `leerIncidencias()` /
`leerIncidencia()` (`tests/setup/incidenciasDePrueba.ts`), que juntan la
operación y el detalle (docs/DATABASE.md §«Operaciones e incidencias»).
Basta con `limpieza.incidencia(id)`: borra la operación y el detalle cae en
cascada (o dejar que `borrarPabellonDePrueba`/`borrarEquipoDePrueba` la
borren). Solo las
`operaciones` de tipo `tarea`/`alerta`/`solicitud` (sin incidencia detrás)
necesitan su propio `limpieza.operacion(id)`.

**Cancha semilla compartida:** `CANCHA_SEED_ID` (de `supabase/seed.sql`)
la comparten varios tests y acumula sesiones `pendiente` de ejecuciones
anteriores. Un test que espere **ausencia** de conflicto o de incidencia
crea su propia cancha (`crearCanchaDePrueba()`): en la semilla, cualquier
sesión nueva choca casi seguro con una vieja. Los que esperan que sí haya
conflicto no se ven afectados.

**Agregados globales:** un test no debe comparar un total de toda la base
(conteos, sumas sin filtro): otros ficheros dejan o quitan filas. Se acota
siempre por los ids o el equipo del propio test.
