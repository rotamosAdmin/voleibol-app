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

## bugfix/<número>-...

Vamos a trabajar en el Bug #<número>.

1. Lee la documentación del proyecto relevante, pero accede a docs/PROJECT_HISTORY.md solo si es relevante para resolver el bug.
2. No propongas todavía una solución.
3. Primero:
   - Localiza la causa probable.
   - Indica los archivos afectados.
   - Explica cómo reproducir el error.
   - Propón la corrección.
   - Si la causa es un patrón que se repite en más de una función o archivo
     (no solo en el caso reportado — p. ej. varias funciones `SECURITY
     DEFINER` con la misma forma de comprobar permisos), revisa el resto de
     sitios con ese mismo patrón y añade un test de regresión propio a cada
     uno que lo tenga, no solo al caso original (precedente: issue #105).

## feature/<número>-...

Vamos a trabajar en la Feature #<número>.

1. Lee CLAUDE.md, docs/schema.sql y la documentación existente, accede a docs/PROJECT_HISTORY.md solo si es relevante para analizar la feature.
2. No implementes todavía.
3. Haz un plan indicando:
   - Archivos que modificarás.
   - Tablas implicadas.
   - Riesgos.
   - Documentación que actualizarás.
   - Tests de regresión: si la feature toca RPC `SECURITY DEFINER`, lógica de
     permisos, o estados con condiciones de carrera (cancelaciones,
     reasignaciones, huecos), el plan debe incluir una suite de tests de
     regresión (mismo patrón que `tests/rpc/*`). En el resto de casos basta
     con la verificación manual habitual.

## techdebt/<número>-...

Vamos a trabajar en la Historia de Deuda Técnica #<número>.

1. Lee CLAUDE.md, docs/ARCHITECTURE.md, docs/schema.sql, otra documentación relevante y el código.
2. No implementes todavía.
3. Haz una auditoría indicando:
   - Qué problema técnico existe realmente.
   - Dónde está el código afectado.
   - Qué duplicaciones o malas prácticas has encontrado.
   - Qué estrategia de refactor propones.
   - Qué riesgos tiene el cambio.

# Normas de Desarrollo para Claude Code

## Comprobación final antes de commitear

Cuando el usuario indique que el desarrollo ha terminado y pida hacer el commit,
antes de ejecutarlo realiza siempre una última comprobación — en ese mismo turno,
después de la petición de commit, no antes. Da igual que ya la hayas hecho durante
la tarea, que haya pasado más trabajo desde entonces (pruebas, ejecución de SQL,
ajustes) o que ya hicieras un commit anterior en esta misma conversación: se repite
igualmente, porque cualquier paso posterior puede haber dejado obsoleto lo que se
escribió antes.

1. Repasa los criterios de aceptación de la historia de usuario / bug y confirma,
   uno por uno, que están todos cubiertos por el código tal y como queda ahora
   mismo — no basta con recordar que se cubrieron al implementar.
2. Vuelve a LEER el contenido actual de docs/CURRENT_STATE.md,
   docs/ARCHITECTURE.md, docs/DATABASE.md y docs/TODO.md — no te limites a mirar
   el `git diff` del código, ni des por buenas ediciones de documentación que
   hiciste antes en la misma tarea sin releerlas. Comprueba en particular que no
   quede ninguna frase desactualizada por algo que solo se supo después de
   escribirla (p. ej. "pendiente de ejecutar" un script que entretanto ya se
   lanzó, o un resultado de prueba que llegó más tarde).
3. Ejecuta la suite de tests (`npx vitest run`) y confirma que está en verde.
   Si algo falla, corrígelo antes de commitear.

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

