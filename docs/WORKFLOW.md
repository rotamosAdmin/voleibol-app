# Workflow de desarrollo

Este documento define el protocolo obligatorio de trabajo: cómo se crean
las issues, qué se hace antes de implementar según el tipo de rama y cómo
se cierra una rama. Cuando se habla de `<id>`, se refiere al número de la
issue en GitHub.

El backlog vive **solo en GitHub** (proyecto «Voleibol App»): toda tarea
pendiente es una issue. `docs/TODO.md` es un índice breve, no un segundo
backlog.

---

## Crear issues (obligatorio, cualquier tipo)

Toda issue nueva creada con `gh issue create` debe quedar asociada al
proyecto "Voleibol App" (`gh project list --owner rotamosAdmin` /
`gh project item-add 1 --owner rotamosAdmin --url <url-de-la-issue>`) con
Status = Backlog (campo `Status`, opción `Backlog` — ver
`gh project field-list 1 --owner rotamosAdmin` para los IDs). Sin este paso la
issue no aparece en el tablero y es fácil perderla de vista.

Esto aplica también a las issues generadas por una rama `analysis/<id>`
(ver más abajo), no solo a las creadas sueltas.

Si una issue es parte de otra (una sub-tarea de una épica o de un
análisis), se enlaza como **sub-issue nativa** de GitHub
(`gh api repos/rotamosAdmin/voleibol-app/issues/<padre>/sub_issues -X POST -F sub_issue_id=<id interno de la hija>`;
el id interno es el campo `.id` de `gh api repos/rotamosAdmin/voleibol-app/issues/<número>`,
no el número visible), además de mencionarlo en el texto.

Etiquetas: `bug` (bugfix), `tech` (techdebt), `feature`, `analysis`, y
`pte refinar` mientras falte definir el alcance.

### Plantilla de issue

Toda issue usa este esquema, más lo que pida el protocolo de su tipo
(abajo):

```
**Prioridad:** Alta / Media / Baja

## Objetivo            (o «Problema» / «Problema técnico»)
Qué debe conseguirse y por qué.

## Archivos afectados
- archivo1
- archivo2

## Impacto             (o «Beneficio esperado»)
Beneficio o riesgo que resuelve.

## Riesgos
## Criterios de aceptación
- [ ] …
## Relación            (issues de las que depende o con las que se relaciona)
```

---

## bugfix/<id>

Antes de escribir código:

1. Localizar la causa raíz.
2. Explicar cómo reproducir el error.
3. Identificar archivos afectados.
4. Proponer la solución.
5. Si afecta SQL, preparar un test de regresión.

No implementar hasta haber presentado el diagnóstico.

---

## feature/<id>

Antes de implementar:

1. Analizar documentación relevante.
2. Elaborar un plan.
3. Indicar:
   - Archivos
   - Tablas
   - Riesgos
   - Documentación a actualizar
   - Estrategia de pruebas

### Regla de implementación visual (obligatoria)

Si la Historia de Usuario incluye mockups, éstos forman parte de la especificación funcional.

Claude Code debe:

- Reproducir la composición visual del mockup.
- Reutilizar los componentes canónicos definidos en `docs/DESIGN.md` (catálogo en `docs/COMPONENTES.md`).
- Ampliar componentes mediante `props`, nunca creando variantes visuales.
- Mantener el mismo orden, jerarquía tipográfica, espaciado e iconografía del mockup.
- No «embellecer» el mockup: no añadir cajas, bordes, fondos ni rejillas que no aparecen en él. Ante un elemento ambiguo, muestrear los colores de la imagen (p. ej. con `sharp`) antes de suponer que hay un contenedor, y elegir la opción más sobria.
- Controles de periodo, semana, mes y similares: nunca píldoras `rounded-full` ni grupos de botones sueltos. Se usa la anatomía de `FilterBar` (rótulo encima y campo de 44 px con borde de 1 px y radio de 8 px).

No está permitido reinterpretar el diseño aunque los mismos datos puedan organizarse de otra manera.

Las revisiones visuales llegan en rondas muy concretas. Si una instrucción
contradice algo confirmado en una ronda anterior de la misma tarea, se
señala antes de implementar. Si se pide un color que no es un token de
`app/globals.css`, se usa el token más parecido (y se dice) o, si la
usuaria pide un token nuevo, se da de alta en `@theme`. Una imagen de
mockup prevalece sobre la descripción en texto de la misma ronda.

### Validación antes de cerrar la Feature

Comprobar obligatoriamente:

- Desktop coincide visualmente con el mockup.
- Mobile coincide visualmente con el mockup.
- Se reutilizan componentes existentes.
- No se introducen colores, iconos ni estilos fuera del Design System.

---

## techdebt/<id>

Antes del refactor:

1. Auditar el código existente.
2. Detectar duplicaciones.
3. Definir estrategia.
4. Evaluar riesgos.
5. Identificar cobertura de regresión necesaria.

El objetivo de una deuda técnica es mejorar la arquitectura sin alterar el comportamiento funcional.

### Convenciones nuevas

Si la rama fija una forma de hacer algo que los desarrollos siguientes
tienen que respetar (dónde va el SQL, cómo se agrupan las transacciones,
qué componente se usa para algo…), no basta con aplicarla al código
existente. Se deja como buena práctica, en tres sitios:

1. **El detalle**, en su documento (`docs/ARCHITECTURE.md`,
   `docs/DESIGN.md`, `docs/TESTING.md`…): qué se hace, por qué y cómo.
2. **Una línea en `CLAUDE.md` §«Desarrollo»** que lo enuncie y remita a
   ese documento: es lo único que se lee en todas las sesiones.
3. **Una comprobación automática**, si se puede: un test de guarda que
   falle en CI cuando se incumpla (como `tests/lib/paginasSinSql.test.ts` o
   `tests/lib/webPublicaSinServerActions.test.ts`). Si no se puede
   comprobar de forma fiable en la misma rama, se abre una issue `techdebt`
   para hacerlo y se dice en la PR.

Vale igual para una `feature` o un `bugfix` que introduzca una convención.

---

## analysis/<id>

Esta rama no implementa código. Su única salida son issues nuevas
(`feature`, `bugfix` o `techdebt`) listas para que otra rama las implemente
siguiendo el protocolo correspondiente de este documento.

Antes de proponer ninguna issue:

1. Leer la issue `<id>` por completo y entenderla: qué necesidad describe,
   quién la plantea y qué problema resuelve — no asumir nada que no esté
   escrito en ella.
2. Relacionarla con el código y la arquitectura ya existentes (consultar
   `docs/ARCHITECTURE.md`, `docs/CURRENT_STATE.md`, `docs/DATABASE.md`,
   `docs/DECISIONES.md` y las issues abiertas según aplique, y el propio
   código — recordando el orden de fuentes de verdad de `CLAUDE.md`). El
   objetivo es saber qué ya existe, qué falta y qué se vería afectado.
3. Hacer todas las preguntas necesarias a la usuaria hasta poder decidir sin
   dudas el alcance y la solución. No rellenar huecos por suposición ni
   inventar comportamiento, tablas o endpoints que no existan.
4. No avanzar a la generación de issues mientras quede una ambigüedad
   relevante sin resolver.

Generación de issues:

5. Decidir cuántas issues o sub-issues hacen falta y clasificar cada una
   como `feature`, `bugfix` o `techdebt` según corresponda.
6. Redactar cada issue con la plantilla de arriba («Plantilla de issue»),
   incluyendo además lo que el protocolo de su tipo en este documento vaya a
   necesitar (p. ej. pasos de reproducción y causa raíz aproximada para una
   `bugfix`; mockups o referencia visual para una `feature`; qué se audita y
   qué riesgos hay para una `techdebt`).
7. Presentar el desglose propuesto a la usuaria y esperar su aprobación antes
   de crear las issues en GitHub — crear issues es una acción visible para
   terceros y no se hace sin confirmación explícita. Si la usuaria pide en
   ese mismo turno que se creen («crea las sub-issues»), esa petición ya es
   la confirmación.
8. Si las issues están relacionadas entre sí (p. ej. dependen unas de
   otras, o son sub-issues de una misma necesidad), dejar esa relación
   explícita en su descripción y enlazarlas como sub-issues nativas.
9. Las decisiones de alcance que tome la usuaria durante el análisis se
   anotan en `docs/DECISIONES.md` si afectan a más de una issue.

---

## Durante la implementación (todas las ramas)

- **Una issue cada vez.** Al terminar una issue, se para. No se crea la
  rama de la siguiente de un desglose por iniciativa propia: la usuaria
  abre cada rama y decide cuándo pasar a la siguiente.
- **Cerrar la funcionalidad completa.** Si aparece un hueco cercano, un
  fallo con la misma causa en otro fichero o un riesgo de lógica
  duplicada, se señala y, si el arreglo es mecánico y de bajo riesgo, se
  incluye en la misma rama. Solo se pregunta antes si es grande (varias
  funcionalidades) o arriesgado (estado compartido o de Producción). Nada
  de dejar «fuera de alcance» en silencio.
- **Tests intermitentes: la causa raíz, no otro parche.** Si un test falla
  de forma intermitente por segunda vez tras un arreglo local, se busca la
  causa estructural (configuración del runner, datos compartidos, CI) en
  lugar de volver a tocar el test (`docs/TESTING.md`).
- **SQL:** nunca se ejecutan scripts ni migraciones (regla dura de
  `CLAUDE.md`). Se preparan y se dejan para la usuaria.
- **Decisiones ya tomadas:** antes de proponer un cambio de enfoque,
  comprobar `docs/DECISIONES.md`. Lo que está ahí no se reabre salvo que la
  usuaria lo pida.

---

## Cierre de una rama (todas)

1. **Comprobación final**, en el mismo turno del commit y releyendo los
   ficheros (no solo el `git diff`): criterios de aceptación de la issue;
   `docs/CURRENT_STATE.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`,
   `docs/DESIGN.md`/`docs/COMPONENTES.md` y `docs/DECISIONES.md` según lo
   que haya cambiado. Si la rama fija una convención para lo que venga
   después, que esté recogida como pide «Convenciones nuevas» (techdebt).
   Si entre la implementación y el commit ha pasado más
   trabajo (pruebas, SQL ejecutado por la usuaria, ajustes), se revisa
   como si fuera la primera vez: un texto escrito antes puede haberse
   quedado viejo («pendiente de ejecutar» cuando ya se ejecutó).
2. **Tests** según `CLAUDE.md` §Tests: `git fetch` + `npm run test:cambios`,
   o la suite completa en los casos que allí se indican. `npx tsc --noEmit`
   y `npm run lint` sin errores.
3. **Commit solo cuando la usuaria lo pide** en ese turno. Aprobar la
   implementación («hazlo», «verificado», «perfecto») no autoriza el
   commit: son dos órdenes distintas.
4. **PR** con `gh pr create` (ruta completa del ejecutable si `gh` no se
   resuelve). El cuerpo lleva un resumen, una línea `Closes #<id>` por cada
   issue que cierra (la de la rama y, si nació de un análisis y es la última
   de sus sub-issues pendientes, también la del análisis: un análisis no se
   cierra mientras quede alguna sub-issue sin implementar), qué se ha
   probado y si hay migraciones pendientes de aplicar por la usuaria.
5. **Tras el merge** (la usuaria hace *squash merge* en GitHub y avisa):
   `git checkout main && git pull`, borrar la rama local y limpiar las
   referencias remotas (`git fetch --prune`), sin pedir confirmación paso a
   paso.

### Definición de hecho

| Tipo | Hecho cuando… |
|---|---|
| `bugfix` | El diagnóstico se presentó; hay test de regresión que falla sin el arreglo y pasa con él; la causa raíz (no solo el síntoma) está corregida. |
| `feature` | Se cumplen los criterios de aceptación; desktop y móvil coinciden con el mockup; la documentación funcional (`CURRENT_STATE.md`), la especificación de la pantalla (`docs/pantallas/`) y, si aplica, `DESIGN.md`/`COMPONENTES.md` describen el nuevo estado. |
| `techdebt` | El comportamiento funcional no cambia (los tests existentes pasan sin tocar sus aserciones); la documentación técnica refleja la nueva estructura; si fija una convención, está en su documento, en `CLAUDE.md` y, si se puede, con test de guarda (§«Convenciones nuevas»). |
| `analysis` | Las issues están creadas, asociadas al proyecto, enlazadas y con su relación explícita; las decisiones están en `DECISIONES.md`. |

---

## Publicar una versión

Cada club tiene su proyecto de Vercel (`rotamos-cv-villalba`,
`rotamos-dragons`) conectado al mismo repositorio. Los dos despliegan **solo
`main`** (sin previews; lo fija `vercel.json`, `git.deploymentEnabled`) y a la
vez: fusionar una PR es publicarla en los dos clubes. No hay despliegue manual.

1. **La versión se sube en la propia PR**, en `package.json` y en las dos
   entradas de `package-lock.json` (las compara
   `tests/lib/versionCoherente.test.ts`): minor para una `feature`, patch
   para un `bugfix`. Una `techdebt` que solo toca documentación, tests o
   herramientas (nada que cambie en producción) no la sube; la que cambia el
   comportamiento de lo publicado sin que se vea (RLS, credenciales, conexión,
   cabeceras, migraciones) sube el patch, para poder comprobar y revertir el
   despliegue por versión. La
   muestran Ajustes › Identidad › «Versión de la aplicación» (con la fecha
   del despliegue) y el pie de las pantallas previas al login (solo el
   número).
2. **Con migraciones**, antes de fusionar la usuaria las aplica club a club
   (`docs/INSTALACION_CLUB.md` §12: `--dry-run` y Dragons primero): el código
   nuevo no debe arrancar contra una base sin ellas.
3. **Fusionar** la PR (*squash merge*). Vercel construye `main` en los dos
   proyectos; tarda un par de minutos.
4. **Verificar**, con Dragons por delante: *Deployments* de los dos proyectos
   en verde, la pantalla o ruta de la feature, y la versión en Ajustes › Identidad
   (o en el pie del login).
5. **Si algo falla**: *Deployments* → el despliegue anterior → *Instant
   Rollback*. Se corrige en una rama nueva; no se arregla sobre `main`.

Variables de entorno y dominios de cada proyecto: `docs/INSTALACION_CLUB.md`.

---

## Estilo de la documentación

- La documentación describe **el estado actual**. La historia de cómo se
  llegó (qué issue lo cambió, qué había antes) va en la issue o en la PR.
  Como mucho se cita una vez la issue que tomó la decisión, entre
  paréntesis.
- Cada tema vive en un solo documento; los demás enlazan. Mapa:
  `docs/README.md`.
- Los comentarios del código siguen la misma regla: explican el porqué
  vigente, no el historial del cambio.
