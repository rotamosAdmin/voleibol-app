# Workflow de desarrollo

Este documento define el protocolo obligatorio según el tipo de rama.
Cuando se habla de `<id>`, se refiere al número de Issue en GitHub Projects.

---

## Crear issues (obligatorio, cualquier tipo)

Toda issue nueva creada con `gh issue create` debe quedar asociada al
proyecto "Voleibol App" (`gh project list --owner oianer` /
`gh project item-add 1 --owner oianer --url <url-de-la-issue>`) con
Status = Backlog (campo `Status`, opción `Backlog` — ver
`gh project field-list 1 --owner oianer` para los IDs). Sin este paso la
issue no aparece en el tablero y es fácil perderla de vista.

Esto aplica también a las issues generadas por una rama `analysis/<id>`
(ver más abajo), no solo a las creadas sueltas.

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
- Reutilizar los componentes canónicos definidos en `docs/DESIGN.md`.
- Ampliar componentes mediante `props`, nunca creando variantes visuales.
- Mantener el mismo orden, jerarquía tipográfica, espaciado e iconografía del mockup.

No está permitido reinterpretar el diseño aunque los mismos datos puedan organizarse de otra manera.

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
   `docs/ARCHITECTURE.md`, `docs/CURRENT_STATE.md`, `docs/DATABASE.md` y
   `docs/TODO.md` según aplique, y el propio código — recordando el orden de
   fuentes de verdad de este documento). El objetivo es saber qué ya existe,
   qué falta y qué se vería afectado.
3. Hacer todas las preguntas necesarias al usuario hasta poder decidir sin
   dudas el alcance y la solución. No rellenar huecos por suposición ni
   inventar comportamiento, tablas o endpoints que no existan.
4. No avanzar a la generación de issues mientras quede una ambigüedad
   relevante sin resolver.

Generación de issues:

5. Decidir cuántas issues o sub-issues hacen falta y clasificar cada una
   como `feature`, `bugfix` o `techdebt` según corresponda.
6. Redactar cada issue con la "Plantilla obligatoria para nuevas tareas" de
   `docs/TODO.md` (Objetivo, Prioridad, Archivos afectados, Impacto),
   incluyendo además lo que el protocolo de su tipo en este documento vaya a
   necesitar (p. ej. pasos de reproducción y causa raíz aproximada para una
   `bugfix`; mockups o referencia visual para una `feature`; qué se audita y
   qué riesgos hay para una `techdebt`).
7. Presentar el desglose propuesto al usuario y esperar su aprobación antes
   de crear las issues en GitHub — crear issues es una acción visible para
   terceros y no se hace sin confirmación explícita.
8. Si las issues están relacionadas entre sí (p. ej. dependen unas de
   otras, o son sub-issues de una misma necesidad), dejar esa relación
   explícita en su descripción.