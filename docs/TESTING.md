# Estrategia de pruebas

## Durante el desarrollo

### Componentes React

Ejecutar únicamente:

npm run test:ui

Incluye:

- tests/components

---

### SQL o rutas API

Ejecutar:

npm run test:db

Incluye:

- tests/rpc
- tests/api

---

### Conexiones a la base de datos en los tests (feature #583)

El código de la app conecta con el rol `app_voleibol`, sujeto a RLS
(`DATABASE_URL_APP`, que `tests/setup/config.ts` deriva de la URL local).
Sembrar, limpiar y comprobar datos directamente va con la conexión de dueño:
`conTransaccionPropietario()` (`tests/setup/conTransaccionPropietario.ts`)
o `admin` (service role). Nunca ejercitar el código que se prueba con esa
conexión: se saltaría el RLS. Las funciones de lectura de `lib/` reciben un
usuario real del club (`idDeUsuarioDePrueba()` de `seedUsuarios.ts`).
Requisito local: el rol `app_voleibol` con contraseña `app_voleibol` (ver
docs/CI.md).

### Alcance mixto

Ejecutar los tests relacionados con el cambio (ver §"Antes de hacer
commit"):

npm run test:cambios

### Fechas relativas al reloj real

Un test que guarde en BD o compare contra `now()`/`new Date()` una fecha
que deba ser futura (o pasada) no puede llevarla escrita a mano: se calcula
a partir de hoy, con `sumarDias(fechaHoyEnZonaClub().fechaISO, n)`
(`lib/zonaHoraria.ts`), o se usa un año muy lejano (`2099-12-31`) si el
valor exacto no importa. Las fechas fijas cercanas solo valen en funciones
puras que reciben el "ahora" como parámetro (p. ej. `AHORA` en
`puedeActualizarResultadoPartido.test.ts`).

(Incidente: `gestionarMensajeEquipo.test.ts`, escrito el 2026-09-25 con
`expiraFecha: '2026-10-05'`, empezó a fallar el 2026-10-06 por el CHECK
`mensajes_equipo_vigencia_check` — `expira_en > publicado_en` — al quedar
esa fecha en el pasado.)

---

## Antes de hacer commit

Ejecutar los tests relacionados con el cambio (techdebt #746):

git fetch
npm run test:cambios

`test:cambios` es `vitest run --changed origin/main`: en los dos proyectos
(`componentes` e `integracion`), los tests que importan, directa o
indirectamente, algún fichero cambiado respecto a `main` —incluidos los que
aún no tienen commit— y los propios tests nuevos o modificados. Con
`origin/main` desactualizado compara contra una base antigua y ejecuta de
más (nunca de menos); de ahí el `git fetch`. Referencia (feature #743): 211
tests en 29 s, frente a ~2.370 en ~4,5 min de la suite completa.

Y el lint, que GitHub Actions exige sin errores ni avisos (techdebt #760,
ver `docs/CI.md` §"Lint"):

npm run lint -- --max-warnings 0

En los tests, una relación embebida de supabase-js muchos-a-uno
(`select('..., eventos(...)')`) se lee con `relacionUna<T>()`
(`tests/setup/relacionUna.ts`), no con `as any`: sin los tipos generados
de la base, supabase-js la tipa como array aunque llegue como un objeto.

La suite completa (`npm run test`) en local solo hace falta cuando el
análisis de imports no basta:

- Cambios SQL (migraciones, `docs/schema.sql`, RLS, funciones): los tests
  de integración hablan con la base de datos y no importan el `.sql`.
- Cambios de configuración o infraestructura de tests: `package.json`,
  `package-lock.json`, `vitest.config.*`, `tests/setup/**`,
  `next.config.ts`, `tsconfig*.json`, `.env.*`.
  Con `package.json` o `vitest.config.*` cambiados, el propio
  `test:cambios` ya lanza la suite entera (`forceRerunTriggers` de Vitest;
  comprobado en la #746).
- Cambios en módulos muy compartidos (`lib/db/`, `lib/auth/`,
  `components/ui/`, `layout/`): `--changed` arrastraría casi toda la suite
  de todos modos.

La comprobación definitiva es la suite completa que GitHub Actions lanza en
cada PR que toque algo más que documentación: un fallo que `--changed` no
detecte (p. ej. datos de prueba compartidos entre ficheros sin un import
común) aparece ahí y se corrige en la misma rama. Tras el squash en `main` solo se repite si el código
mergeado no es exactamente el que ya se probó en el PR (techdebt #734, ver
`docs/CI.md` §"Cuándo se ejecuta la suite en GitHub Actions").

Además verificar:

- Criterios de aceptación
- CURRENT_STATE.md
- ARCHITECTURE.md
- DATABASE.md
- TODO.md

Si hubo cambios SQL, comprobar también docs/schema.sql.

---

## Timeouts intermitentes (bugfix #264)

`npm run test` sufría timeouts intermitentes en 4 tests sin relación
aparente entre sí (login, restablecer contraseña, pantalla de sesión,
`generarSesiones`). La primera hipótesis (coste "en frío" del primer await
de cada archivo) quedó descartada al reproducirse el mismo timeout en
`generarSesiones.test.ts` corriendo la suite completa, incluso con el
margen de timeout ya ampliado a 25000ms.

**Causa raíz confirmada: contención real de paralelismo, no un coste
puntual.** Con `isolate: true` (default de Vitest), cada archivo de test
crea su propio registro de módulos — y los archivos que importan
`lib/db/pool.ts` (directa o indirectamente vía `conTransaccion`) creaban
así, cada uno, su propio `Pool` de `pg` sin límite de conexiones. Con hasta
8 hilos en paralelo (uno por CPU) ejecutando esos archivos a la vez contra
el Postgres local (sin pooler en local, a diferencia de Producción), las
conexiones se multiplicaban hasta acercarse al límite de `max_connections`
del servidor — confirmado con una consulta de diagnóstico: ya había 42
conexiones abiertas en reposo (servicios propios de Supabase local) antes
de arrancar ningún test. Esa misma saturación de las 8 CPUs por el proyecto
`integracion` dejaba sin CPU al proyecto `componentes` (que no toca red,
pero sí necesita CPU para el render de React/jsdom), explicando por qué los
3 tests de componentes también eran intermitentes sin tocar la BD.

**Solución adoptada:**

- `lib/db/pool.ts`: `max: 5` en el `Pool` — corrección pensada sobre todo
  para Producción (cada instancia serverless de Vercel es un proceso con
  su propio `Pool`; sin techo, se multiplican con el número de instancias
  concurrentes), que de paso reduce el techo de conexiones en los tests.
- `vitest.config.mts`: `maxWorkers: 3` en el proyecto `integracion` —
  limita cuántos archivos que hablan con la BD real corren a la vez.
  Vitest 5 exige `sequence.groupOrder` distinto entre proyectos con
  `maxWorkers` distinto, así que además `integracion` y `componentes` ya
  no corren a la vez (antes competían por las 8 CPUs; ahora uno después
  del otro), lo que también corrige la intermitencia de los 3 tests de
  componentes.
- El margen de timeout ampliado (`componentes`: 5000 → 10000ms;
  `integracion`: 15000 → 20000ms) se mantiene como colchón adicional.

**Resultado real, no solo teórico:** estas dos mejoras son correctas y
reducen la contención de verdad, pero **no eliminan el fallo del todo** en
esta máquina de desarrollo — se repitió `npm run test` varias veces tras
aplicarlas y `generarSesiones.test.ts` volvió a agotar el timeout una vez
más, justo al límite. Comprobado con `docker stats` y la carga de CPU de
Windows: el problema de fondo es que **Docker Desktop, sosteniendo los 11
contenedores del stack local de Supabase, ya consume una parte notable de
CPU en reposo** (varios contenedores al 20-30% cada uno sin ningún test
corriendo) en una máquina que además ya estaba al 78% de CPU global — algo
que ninguna configuración de Vitest puede corregir por sí sola.

**Mitigación pragmática final:** `retry: 1` en ese test concreto
(`tests/lib/generarSesiones.test.ts`), documentado en el propio test como
lo que es — un colchón ante contención de la máquina, no una corrección de
un bug de lógica.

Si estos timeouts intermitentes vuelven a aparecer con más frecuencia de
la que el `retry` puede absorber, no asumir que esto ya está resuelto —
hay que repasar el diagnóstico desde cero, probablemente mirando la carga
general de la máquina de desarrollo en ese momento, no solo el código.

---

## Coste de recrear jsdom por archivo (techdebt #270)

El proyecto `componentes` de `vitest.config.mts` recreaba jsdom una vez por
cada archivo de test (`isolate: true`, default de Vitest) — con 62 archivos
en `tests/components/**/*.test.tsx`, esa recreación era el 44% del tiempo
total de ese proyecto (120s de duración total, según el propio aviso de
Vitest).

**Solución adoptada:** `pool: 'vmThreads'` en el proyecto `componentes` —
crea jsdom una vez por *worker* en vez de una vez por archivo, manteniendo
el aislamiento por archivo (a diferencia de `isolate: false`, que además
comparte el registro de módulos entre archivos de un mismo worker). Se
descartó `isolate: false` por el riesgo de contaminación de estado entre
archivos que señalaba la propia issue — `tests/components/setup/setupTests.ts`
no guarda nada a nivel de módulo (solo hooks `beforeEach`/`afterEach`), así
que ese riesgo concreto no aplica aquí, pero `vmThreads` ya da la mayor
parte de la ganancia sin asumirlo.

No se tocó `pool` en el proyecto `integracion`: ese proyecto habla con
Supabase local por red (`environment: 'node'`, sin jsdom) y ya tiene su
propia historia de contención de conexiones (ver la sección de arriba,
bugfix #264) — mezclar un cambio de pool ahí habría sido una variable sin
evaluar, sin relación con el problema que resuelve esta issue.

**Resultado medido** (misma máquina, sin cambios en los tests): 120s → ~35s
en el proyecto `componentes` solo. Verificado sin contaminación entre
archivos con varias ejecuciones, incluida `--sequence.shuffle` con
distintas semillas — los 375 tests de `componentes` (893 de la suite
completa) pasan igual en cualquier orden.

---

## Limpieza de datos de prueba y una carrera nueva (techdebt #296)

### Regla obligatoria: todo test que escriba en la base de datos deja la base como la encontró

Sin excepciones: **cualquier fila que un test cree en la base de datos —
directamente o a través de la acción/ruta que prueba— debe borrarse al
terminar**, también las que se crean de forma indirecta: familias que da de
alta una API, filas que escriben triggers (`auditoria_datos_personales`) o
cambios sobre los usuarios base de `USUARIOS_PRUEBA`, que no se borran
nunca. La base local es la misma que se usa para probar la app a mano (y no
se resetea entre ejecuciones), así que cualquier fuga se acumula en cada
pasada de la suite.

- Registrar cada fila para su borrado nada más crearla (ver la regla de la
  #368 más abajo): `limpieza.persona()`/`usuario()`/`familia()`/`equipo()`…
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
  serie (`maxWorkers: 1`).
- El club piloto (techdebt #784) tampoco se borra: `tests/setup/clubPiloto.ts`
  (primer paso del `globalSetup`, antes que los usuarios de prueba, que
  acusan la política vigente) rellena los datos del responsable del
  tratamiento y publica la política de privacidad desde la plantilla de
  `compliance/03` solo si faltan. Las migraciones ya no los siembran: en
  la base nueva de CI los pone este paso; en la local, migrada antes, no
  hace nada. Los tests que los leen (`tests/lib/club.test.ts`,
  `tests/lib/textosLegales.test.ts`, el email de invitación de
  `tests/api/entrenadores.test.ts`) valen para las dos.
- Las sesiones que abren `clienteComo()`/`peticionComo()`/`accionComo()`
  y `crearSesion()` se borran solas al final de la pasada (teardown de
  `tests/setup/globalSetup.ts`); los intentos de acceso bloqueado de un
  usuario de prueba, al borrarlo con `borrarUsuarioDePrueba`; las
  cancelaciones de ocurrencias, con `borrarEquipoDePrueba`/
  `borrarPabellonDePrueba`.
- Al escribir o revisar un test que escriba en la base de datos, comprobar
  que no deja nada: contar las filas de las tablas afectadas antes y
  después de ejecutar ese fichero (feature #637 — así se encontraron miles
  de `personas`, `familias` y filas de auditoría acumuladas por 13
  ficheros que no las borraban, y 7 filas de auditoría por fichero que
  dejaba `crearUsuariosDePrueba()` al reescribir sin necesidad el hash de
  las contraseñas de los usuarios base).

Para limpiar lo que ya se acumuló en local antes de la feature #637:
`scripts/limpieza-datos-prueba-637.sql` (personas, familias, auditoría) y
`scripts/limpieza-datos-prueba-637-b.sql` (sesiones, intentos de acceso,
cancelaciones, equipos/temporadas/proveedores de prueba, historial de
sincronización, mensajes y alertas). Para los usuarios de prueba que dejaba
la limpieza cortada por el timeout antes de la techdebt #727:
`scripts/limpieza-datos-prueba-727.sql`. Los ejecuta la persona usuaria a
mano, nunca Claude Code — ver `CLAUDE.md`.

Desde la techdebt #727, `limpiar()` borra cada tipo **en lote** (un
`delete ... where id = any($1)` por tabla, en una transacción por tipo) en
vez de fila a fila, y solo llama a GoTrue (`admin.auth.admin.deleteUser`)
para los usuarios que siguen en `auth.users`. Antes, en serie, un fichero
con ~70 usuarios tardaba ~5 s solo en borrarlos; en la suite completa el
`afterAll` se pasaba del `hookTimeout` por defecto (10 s), el fichero salía
como fallido con todos sus tests en verde y los usuarios restantes quedaban
huérfanos. Ahora la limpieza del fichero más cargado tarda ~0,3 s, así que
no se sube el `hookTimeout`. Al añadir un tipo nuevo a `registroDeLimpieza()`,
borrarlo también en lote. `borrarUsuariosDePrueba()` nunca borra a los
usuarios base de `USUARIOS_PRUEBA`, aunque se le pasen.

Desde la #296, los tests de `tests/lib`, `tests/rpc` y `tests/api` borran al
terminar (`afterAll`) los `equipos`/`pabellones`/`incidencias` que crean —
antes se acumulaban para siempre en la base local, hasta hacerla ilegible
(más de 6000 equipos, más de 5000 pabellones, casi 1000 incidencias). Ver
`tests/setup/limpiezaDatosPrueba.ts` (`borrarEquipoDePrueba`,
`borrarPabellonDePrueba`, `registroDeLimpieza`).

Desde la feature #584, cada alta y baja de una persona (o de sus datos
personales) deja filas en `auditoria_datos_personales`.
`borrarUsuarioDePrueba` y `limpieza.persona()` las borran también, por
`persona_id`, con `borrarAuditoriaDePrueba()` (`tests/setup/seedUsuarios.ts`).
Un fichero que borre personas por su cuenta (sin esos helpers) debe llamar
a ese helper, o borrar la auditoría de su club de prueba (ver
`tests/rpc/rlsReal.test.ts`).

### Regla obligatoria: registrar la limpieza ANTES de cualquier `expect()` (techdebt #368)

Un dato de prueba (`crearPerfilDePrueba`, `crearEquipoDePrueba`,
`crearPabellonDePrueba`, `crearOperacionDePrueba`, ...) debe quedar marcado
para su borrado **en el mismo momento en que se crea**, nunca como última
línea del `it`. Si la limpieza se escribe al final del cuerpo del test y
CUALQUIER `expect()` intermedio falla, esa línea de limpieza no llega a
ejecutarse nunca y la fila queda huérfana en la base local para siempre —
exactamente así se acumularon, sin que ningún fichero incumpliera a
propósito la regla de la #296: 248 `operaciones`, 186 `equipos`, 164
`pabellones` y 30 `personas`/`usuarios` de prueba (issue #368).

Dos formas válidas de conseguirlo, ambas seguras frente a un `expect()` que
falle a mitad de test:

- **Registro + `registroDeLimpieza()`** (preferido cuando el fichero ya crea
  varios recursos de prueba): envolver el id nada más crearlo —
  `const id = limpieza.usuario(await crearPerfilDePrueba(...))` — y dejar un
  único `afterAll(() => limpieza.limpiar())` al principio del fichero.
  `registroDeLimpieza()` admite `equipo()`, `pabellon()`, `incidencia()`,
  `temporada()`, `operacion()`, `competicion()`, `usuario()`, `persona()`,
  `familia()` (feature #637: borra la familia y su auditoría, que no
  lleva `persona_id`; sus vínculos caen en cascada) y `mensaje()`
  (feature #637: un mensaje sin destinatario no lo alcanza
  `borrarEquipoDePrueba`).
  Si varios tests del mismo fichero reutilizan un valor no aleatorio (un
  nombre o email fijo, no generado con `randomUUID()`) que la propia
  aplicación valida como único, usar `afterEach(() => limpieza.limpiar())`
  en vez de `afterAll` — si no, esas filas de prueba coexistirían hasta el
  final del fichero y colisionarían entre sí (visto en la práctica en
  `tests/lib/personasActions.test.ts`, varios tests reutilizando el nombre
  literal "Nombre sin cambios").
- **`try/finally`** (cuando el test crea datos que no encajan en
  `registroDeLimpieza()`, p. ej. una fila de una tabla sin
  `borrarXDePrueba()` propio): envolver el cuerpo entero del test, con la
  limpieza en el `finally`. Ver `tests/api/importarHorarios.test.ts` /
  `tests/api/exportarHorarios.test.ts`.

Lo que NUNCA hay que escribir: crear el dato, hacer varios `expect()`, y
borrar el dato en la última línea del `it` sin `try/finally` ni registro
previo.

**Caso aparte, `incidencias`/`operaciones`:** no hace falta registrar ni
borrar la `operacion` asociada a una `incidencia` — los triggers
`al_crear_incidencia_generar_operacion`/`al_borrar_incidencia_borrar_operacion`
(`crear_operacion_para_incidencia()`/`borrar_operacion_de_incidencia()`,
techdebt #332) la crean y la borran solos, en el mismo INSERT/DELETE de la
incidencia, de forma incondicional. Borrar (o dejar que
`borrarPabellonDePrueba`/`borrarEquipoDePrueba` borren en cascada) la
`incidencia` es suficiente; añadir un borrado explícito de `operaciones` ahí
sería redundante. Solo las `operaciones` de tipo `tarea`/`alerta`/`solicitud`
(sin incidencia detrás, issue #334) necesitan su propio
`limpieza.operacion(id)`.

Ese borrado, ahora real, expone una carrera que antes era imposible: varios
ficheros crean `horarios_planificados` con `entrenador_habitual_id =
principal@test.local` (el entrenador de pruebas compartido) y `dia_semana`
igual al día real de hoy — `asegurarSesionesDeHoy()`
(`lib/generarSesiones.ts`), que se apoya en `entrenador_habitual_id` sin
acotar por equipo, puede leer el horario de OTRO fichero en su `SELECT` y
fallar al `INSERT` la sesión si ese fichero borra su propia cancha/equipo
justo en medio (`maxWorkers: 3` del proyecto `integracion`, arriba). En
producción esto no puede ocurrir: `ON DELETE RESTRICT` bloquea borrar una
cancha/equipo mientras tenga un horario vigente — solo la limpieza de test
lo hace, a propósito, saltándose ese RESTRICT en su propio orden de borrado.

Por eso la corrección vive en el lado de test, no en `generarSesiones.ts`:
`borrarEquipoDePrueba`/`borrarPabellonDePrueba` reintentan ante un 23503
(foreign_key_violation), y `tests/lib/generarSesiones.test.ts` — el fichero
que de verdad ejercita el barrido, llamando a `asegurarSesionesDeHoy()`
directamente — usa un entrenador de usar-y-tirar propio
(`crearPerfilDePrueba`/`borrarUsuarioDePrueba` de `seedUsuarios.ts`, mismo
patrón que ya usaba `politicasLecturaAutenticados.test.ts`) en vez de
`principal@test.local`, así que ningún otro fichero puede crearle horarios
que ese barrido recoja: la carrera queda eliminada de raíz para ese
fichero, no solo mitigada.

`tests/lib/paginaEntrenadorHome.test.ts` sigue expuesta en un test
concreto ("las dos sesiones de hoy de un par fusionado"): necesita cargar
`PaginaEntrenador` autenticada como `entrenadorPrincipal` de verdad
(`accionComo`, que solo soporta los 4 usuarios fijos de
`USUARIOS_PRUEBA`), así que no puede aislarse con un entrenador propio sin
tocar también `accionComo`/`clienteComo` — fuera de alcance de la #296. Ese
`it` lleva `{ retry: 1 }` con el mismo criterio pragmático que el bugfix
#264. Si vuelve a fallar con más frecuencia de la que el retry absorbe, la
solución de fondo es la misma: dejar de compartir `principal@test.local`
como `entrenador_habitual_id` entre ficheros no relacionados.