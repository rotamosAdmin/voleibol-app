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

# Normas de Desarrollo para Claude Code

## Pull Requests y Commits
Siempre que generes una Pull Request (PR) o un commit que resuelva una historia de usuario o un bug, debes asociarlo obligatoriamente usando las palabras clave de GitHub.

- **Para Features / Historias de usuario:** Añade siempre `Closes #<número_issue>` en la descripción de la PR.
- **Para Bugs:** Añade siempre `Fixes #<número_issue>` en la descripción de la PR.

*Ejemplo de descripción de PR:*
"Implementa el sistema de autenticación JWT. Closes #45"

