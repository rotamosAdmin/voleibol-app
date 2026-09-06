# Voleibol App · Claude Code

## Tecnologías

* Node.js
* JavaScript
* Supabase
* Recursos gratuitos únicamente

## Fuentes de verdad

1. Código del repositorio.
2. docs/schema.sql.
3. docs/PROJECT_HISTORY.md.

## Documentación de dominio

* docs/ARCHITECTURE.md — estructura del código, rutas, componentes.
* docs/DATABASE.md — esquema de base de datos, RLS, triggers y funciones.
* docs/PROJECT_HISTORY.md — historia del proyecto, visión y alcance.

## Documentación obligatoria

Al finalizar cualquier tarea deben mantenerse sincronizados:

* docs/CURRENT_STATE.md
* docs/ARCHITECTURE.md
* docs/DATABASE.md
* docs/TODO.md

Nunca inventes tablas, RLS, endpoints o funcionalidades.
Si existe una contradicción entre la documentación y el código, prevalece siempre el código.

## Exclusiones de lectura

* docs/HANDOFF_PROMPT.md no forma parte de la documentación del proyecto.
  No lo leas cuando se te pida "leer la documentación" ni lo uses como
  fuente de contexto. Se mantiene en el repositorio pero no se sincroniza
  ni se referencia.

# Flujo de trabajo por tipo de rama

Las ramas siguen la convención `tipo/numero-descripcion` (ej. `bugfix/12-fix-duracion`,
`feature/45-nueva-vista`, `techdebt/7-refactor-x`).

Al empezar a trabajar en una rama nueva (distinta de `main`), identifica el tipo por el
prefijo antes de la barra y sigue el protocolo correspondiente antes de proponer o
implementar ninguna solución.

## Sincronización de la base de datos local con Producción

Si la tarea puede tocar SQL (funciones, triggers, RLS, columnas), sincroniza primero
la base de datos local con el estado real de Producción, antes de desarrollar nada.
Esto evita el desfase que causó el bug #105: un fix se aplicó a mano en el SQL Editor
de Producción pero no se reflejó en la migración local, dejando el entorno de test
desactualizado sin que nadie se diera cuenta hasta más tarde.

1. `supabase db pull` — trae a `supabase/migrations/` el esquema real de Producción,
   incluidos los cambios aplicados a mano en el SQL Editor desde la última
   sincronización.
2. `supabase start` — levanta Docker + Supabase local si no está ya arrancado.
3. `supabase db reset` — reconstruye la base de datos local desde las migraciones ya
   sincronizadas + `supabase/seed.sql`. Es obligatorio tras el `db pull`: `supabase
   start` por sí solo no vuelve a aplicar migraciones si el volumen local ya existía
   de una sesión anterior.

   Atajo: `npm run db:sync` ejecuta los pasos 1 y 3 (pull + reset) de una vez.
4. Desarrollo normal de la tarea.
5. Si la tarea requiere ejecutar SQL nuevo (función, migración, fix):
   - Aplícalo primero sobre el Supabase local levantado en el paso 2 y ejecuta
     `npx vitest run` contra él.
   - Si todo pasa, aplica el mismo SQL a mano en el SQL Editor de Producción.
   - Actualiza `docs/schema.sql` (fuente de verdad documental) para reflejar el
     cambio — a diferencia de la migración, `docs/schema.sql` no se actualiza solo
     con `db pull` y hay que editarlo a mano.

Si más adelante se olvida el último punto, el `db pull` del siguiente arranque de
tarea (paso 1) recogerá igualmente el cambio de esquema en la migración; lo que no
se autocorrige solo es `docs/schema.sql`, así que revísalo explícitamente en la
comprobación final antes de commitear si la tarea tocó SQL.

## Versión de la CLI de Supabase en CI

`.github/workflows/tests.yml` fija la versión de la CLI de Supabase
(`supabase/setup-cli@v3`, campo `version:`) en vez de dejar que la action la
resuelva sola — evita depender de su comportamiento por defecto ("latest" o
detectada del lockfile). Se fijó originalmente (issue #66) porque la
versión de la action entonces vigente (`v1`) sí dependía para eso de la API
de GitHub, sujeta a un límite de peticiones sin autenticar que puede saltar
sin relación con el uso propio del repositorio; la acción se actualizó
después en la deuda técnica #132.

Si actualizas la dependencia `supabase` en `devDependencies` de
`package.json` (por ejemplo con `npm install supabase@latest`), actualiza
también a mano ese mismo número de versión en `version:` dentro de
`.github/workflows/tests.yml`, para que CI siga usando la misma versión de
CLI que el entorno local. No se sincroniza solo — revísalo explícitamente
en la comprobación final antes de commitear si la tarea tocó esa
dependencia.

## bugfix/<número>-...

Vamos a trabajar en el Bug #<número>.

1. Sincroniza la base de datos local (ver sección anterior) si el bug puede estar
   relacionado con SQL. Lee la documentación del proyecto relevante, pero accede a
   docs/PROJECT_HISTORY.md solo si es relevante para resolver el bug.
2. No propongas todavía una solución.
3. Primero:
   - Localiza la causa probable.
   - Indica los archivos afectados.
   - Explica cómo reproducir el error.
   - Propón la corrección.
   - Tests de regresión: si la causa está en base de datos (funciones,
     triggers, RLS, columnas, tablas), añade un test de regresión propio
     (mismo patrón que `tests/rpc/*`) que reproduzca el bug corregido — no
     basta con la verificación manual. Si además la causa es un patrón que se
     repite en más de una función o archivo (no solo en el caso reportado —
     p. ej. varias funciones `SECURITY DEFINER` con la misma forma de
     comprobar permisos), revisa el resto de sitios con ese mismo patrón y
     añade también su propio test de regresión a cada uno que lo tenga, no
     solo al caso original (precedente: issue #105).

## feature/<número>-...

Vamos a trabajar en la Feature #<número>.

1. Sincroniza la base de datos local (ver sección "Sincronización de la base de
   datos local con Producción") si la feature puede tocar SQL. Lee CLAUDE.md,
   docs/schema.sql y la documentación existente, accede a docs/PROJECT_HISTORY.md
   solo si es relevante para analizar la feature.
2. No implementes todavía.
3. Haz un plan indicando:
   - Archivos que modificarás.
   - Tablas implicadas.
   - Riesgos.
   - Documentación que actualizarás.
   - Tests de regresión: si la feature toca base de datos (funciones,
     triggers, RLS, columnas, tablas), el plan debe incluir una suite de
     tests de regresión (mismo patrón que `tests/rpc/*`). En el resto de
     casos basta con la verificación manual habitual.

## techdebt/<número>-...

Vamos a trabajar en la Historia de Deuda Técnica #<número>.

1. Sincroniza la base de datos local (ver sección "Sincronización de la base de
   datos local con Producción") si la historia puede tocar SQL. Lee CLAUDE.md,
   docs/ARCHITECTURE.md, docs/schema.sql, otra documentación relevante y el código.
2. No implementes todavía.
3. Haz una auditoría indicando:
   - Qué problema técnico existe realmente.
   - Dónde está el código afectado.
   - Qué duplicaciones o malas prácticas has encontrado.
   - Qué estrategia de refactor propones.
   - Qué riesgos tiene el cambio.
   - Tests de regresión: si el refactor toca base de datos (funciones,
     triggers, RLS, columnas, tablas), qué tests de regresión (mismo patrón
     que `tests/rpc/*`) hacen falta para cubrir el comportamiento antes y
     después del cambio. En el resto de casos basta con la verificación
     manual habitual.

# Normas de Desarrollo para Claude Code

## Ejecutar tests durante el desarrollo

La suite de Vitest tiene dos proyectos independientes (`vitest.config.mts`,
detalle en `docs/ARCHITECTURE.md` sección "Tests"): `integracion`
(`tests/rpc`, `tests/api`, contra Supabase local real) y `componentes`
(`tests/components`, jsdom, con el cliente de Supabase mockeado). Mientras
se está desarrollando una tarea —no en la comprobación final antes de
commitear, ver la siguiente sección—, ejecuta solo el proyecto relevante
según lo que se esté tocando, para no esperar a la suite completa en cada
iteración:

- Toca solo componentes/páginas React (`app/**/*.tsx`), sin SQL ni rutas
  API: `npm run test:ui` (alias de `vitest run --project componentes`).
- Toca solo SQL (funciones, triggers, RLS, columnas) o rutas API:
  `npm run test:db` (alias de `vitest run --project integracion`).
- Toca ambas cosas a la vez, o el alcance no está claro todavía: `npm run
  test` (suite completa, ambos proyectos).

Esto es solo para agilizar la iteración — no sustituye la comprobación
final antes de commitear, que siempre ejecuta la suite completa sin
excepción. No se acota automáticamente qué proyecto correr a partir del
diff: el historial del proyecto tiene precedentes de bugs con efecto
cruzado entre funciones/componentes que no parecían relacionados a simple
vista (p. ej. issue #105, que afectó a 7 funciones `SECURITY DEFINER` con
el mismo patrón, no solo a la que se estaba revisando) — la comprobación
final es la red de seguridad y debe cubrir siempre todo, no solo lo
aparentemente tocado.

## Comprobación final antes de commitear

Cuando el usuario indique que el desarrollo ha terminado y pida hacer el commit,
antes de ejecutarlo realiza siempre una última comprobación — en ese mismo turno,
después de la petición de commit, no antes. Da igual que ya la hayas hecho durante
la tarea, que haya pasado más trabajo desde entonces (pruebas, ejecución de SQL,
ajustes) o que ya hicieras un commit anterior en esta misma conversación: se repite
igualmente, porque cualquier paso posterior puede haber dejado obsoleto lo que se
escribió antes.

1. Repasa los criterios de aceptación y los comentarios de la historia de usuario / bug y confirma,
   uno por uno, que están todos cubiertos por el código tal y como queda ahora
   mismo — no basta con recordar que se cubrieron al implementar.
2. Vuelve a LEER el contenido actual de docs/CURRENT_STATE.md,
   docs/ARCHITECTURE.md, docs/DATABASE.md y docs/TODO.md — no te limites a mirar
   el `git diff` del código, ni des por buenas ediciones de documentación que
   hiciste antes en la misma tarea sin releerlas. Comprueba en particular que no
   quede ninguna frase desactualizada por algo que solo se supo después de
   escribirla (p. ej. "pendiente de ejecutar" un script que entretanto ya se
   lanzó, o un resultado de prueba que llegó más tarde). Si la tarea tocó SQL,
   comprueba también que docs/schema.sql refleja el cambio: no se actualiza solo
   con `supabase db pull`, hay que editarlo a mano. Si la tarea tocó la
   dependencia `supabase` de `package.json`, comprueba también que
   `version:` en `.github/workflows/tests.yml` sigue coincidiendo (ver
   sección "Versión de la CLI de Supabase en CI").
3. Ejecuta la suite de tests **completa** (`npm run test` / `npx vitest
   run`, ambos proyectos — nunca `test:db`/`test:ui` por separado, ver
   sección "Ejecutar tests durante el desarrollo") y confirma que está en
   verde. Si algo falla, corrígelo antes de commitear.

Si detectas que falta cobertura de algún criterio de aceptación, que la
documentación no está actualizada o que algún test falla, corrígelo antes de
commitear y explica al usuario qué has ajustado.

Esta comprobación final se hace una única vez por petición de commit: tras
completarla (y aplicar los ajustes necesarios si los hubiera), procede a hacer
el commit sin repetir la comprobación de nuevo, para evitar un bucle.

**Nunca hagas `git commit` sin una orden explícita del usuario en el turno
correspondiente.** Que el usuario apruebe o dé por implementada/verificada una
tarea ("hazlo", "verificado", "perfecto") no es lo mismo que pedir el commit:
son dos órdenes distintas. Tras terminar una implementación, sí puedes (y
debes) hacer sin preguntar la comprobación final de este apartado y sincronizar
la documentación — pero deja los cambios sin commitear hasta que el usuario
pida explícitamente el commit en ese turno.

## Pull Requests y Commits
Siempre que generes una Pull Request (PR) o un commit que resuelva una historia de usuario o un bug, debes asociarlo obligatoriamente usando las palabras clave de GitHub.

- **Para Features / Historias de usuario:** Añade siempre `Closes #<número_issue>` en la descripción de la PR.
- **Para Bugs:** Añade siempre `Fixes #<número_issue>` en la descripción de la PR.

*Ejemplo de descripción de PR:*
"Implementa el sistema de autenticación JWT. Closes #45"

