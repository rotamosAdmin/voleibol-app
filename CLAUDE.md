# Voleibol App · Claude Code

## Stack tecnológico

- Next.js (App Router)
- React + TypeScript
- PostgreSQL / Supabase
- Recursos gratuitos únicamente

## Fuentes de verdad

En caso de contradicción, prevalece siempre este orden:

1. Código del repositorio
2. docs/schema.sql
3. Documentación sincronizada

Nunca inventes tablas, funciones SQL, RLS, endpoints ni comportamiento que no exista en el código.

---

## Ejecución de SQL y migraciones

Regla dura, sin excepciones implícitas: **Claude Code NUNCA ejecuta scripts SQL ni
comandos de migración** (`npm run migrate`, `npm run migrate:down`,
`node-pg-migrate` directo, `psql`, o cualquier otra vía que aplique cambios sobre
una base de datos — local, `.env.test`, o Producción). El usuario los ejecuta
personalmente. Esto incluye explícitamente `npm run migrate` "en local": pese a lo
que sugiere `docs/CI.md`, por defecto ese comando apunta a Producción (ver
`.env.local` vs `.env.test` en `docs/CI.md`) — no asumas que "en local" es seguro.

Claude Code SÍ puede: crear el archivo de migración con `node-pg-migrate create`,
escribir su contenido (`-- Up Migration` / `-- Down Migration`), y hacer
`--dry-run` (de solo lectura, no aplica nada) para informar al usuario de qué
está pendiente.

La única excepción es que el usuario pida expresamente, en ese mismo turno, que
Claude ejecute un comando concreto contra un entorno concreto — esa autorización
no se extiende a turnos futuros ni a otros entornos.

(Incidente: 2026-09-08, techdebt #31 — `npm run migrate` se ejecutó pensando que
apuntaba a local y en realidad aplicó el rename directamente en Producción.)

---

# Documentación del proyecto

| Documento | Cuándo leerlo |
|-----------|---------------|
| docs/ARCHITECTURE.md | Estructura del código y componentes |
| docs/CURRENT_STATE.md | Funcionalidades actualmente implementadas |
| docs/DATABASE.md | Esquema SQL, RLS y funciones |
| docs/TODO.md | Backlog pendiente |
| docs/PROJECT_HISTORY.md | Solo cuando el contexto histórico sea relevante |

No leer nunca `docs/HANDOFF_PROMPT.md` como fuente de contexto.

## Lectura eficiente

Lee únicamente la documentación necesaria para la tarea actual.

No consultes `docs/PROJECT_HISTORY.md` salvo que el usuario solicite contexto histórico o la tarea dependa de decisiones de diseño anteriores.

---

# Identificación del trabajo

Las ramas siguen el formato:

- bugfix/<id>-descripcion
- feature/<id>-descripcion
- techdebt/<id>-descripcion

Al detectar el tipo de rama, consulta `docs/WORKFLOW.md` y sigue exclusivamente el protocolo correspondiente antes de implementar.

---

# Desarrollo

Durante cualquier tarea:

- Mantén actualizado el código antes que la documentación.
- Si modificas arquitectura, estado funcional, base de datos o backlog, sincroniza su documento correspondiente.
- Si la tarea afecta SQL, consulta también `docs/CI.md`.

## Tests

- Durante el desarrollo y las iteraciones, ejecuta únicamente la suite mínima relevante para el cambio.
- Antes de realizar el commit, ejecuta la suite completa (`npm run test`).
- Ejecuta la suite completa durante el desarrollo solo cuando sea necesaria para validar interacciones entre módulos o detectar regresiones que la suite específica no pueda cubrir.
- Evita ejecutar repetidamente la suite completa cuando una suite específica sea suficiente.
- Consulta `docs/TESTING.md` para conocer la estrategia, comandos y convenciones de testing del proyecto.