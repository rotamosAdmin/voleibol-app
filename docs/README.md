# Documentación del proyecto

Mapa de la documentación. Cada tema vive en un solo documento; los demás
enlazan a él. Las reglas de trabajo para Claude Code están en
[`CLAUDE.md`](../CLAUDE.md).

| Documento | Qué contiene |
|---|---|
| [`WORKFLOW.md`](WORKFLOW.md) | Protocolo de trabajo: crear issues (plantilla, proyecto, sub-issues), qué hacer antes de implementar según el tipo de rama, cierre de rama (commit, PR, merge), definición de hecho y estilo de la documentación |
| [`DECISIONES.md`](DECISIONES.md) | Decisiones de arquitectura y de producto vigentes, con su motivo y su origen |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Estructura del código, patrones, rutas, autenticación, proxy, APIs, tests y variables de entorno |
| [`CURRENT_STATE.md`](CURRENT_STATE.md) | Funcionalidades implementadas, por módulo (con índice) |
| [`DATABASE.md`](DATABASE.md) | Modelo de datos, RLS, triggers y funciones SQL. El esquema exacto es [`schema.sql`](schema.sql) |
| [`DESIGN.md`](DESIGN.md) | Sistema de diseño: principios, tokens, tipografía, iconografía, responsive y anatomía de los componentes canónicos |
| [`COMPONENTES.md`](COMPONENTES.md) | Catálogo de componentes: qué existe, dónde vive y sus reglas de uso |
| [`mockups/`](mockups/) | Mockups de referencia del diseño (contractuales: si contradicen el texto, manda el mockup) |
| [`pantallas/`](pantallas/) | Especificación de cada pantalla o módulo (Resumen, Entrenador, Deportista y Familia, Partidos, Temporadas, Pabellones, Ajustes, Patrocinadores, Ligas, Web pública, Privacidad) |
| [`TESTING.md`](TESTING.md) | Estrategia y reglas de los tests (comandos, limpieza de datos, tests intermitentes) |
| [`CI.md`](CI.md) | Migraciones, entornos por club, GitHub Actions y regeneración de `schema.sql` |
| [`API_LIGA_EJEMPLOS.md`](API_LIGA_EJEMPLOS.md) | Ejemplos de respuesta de la API pública de liga, para quien la consume |
| [`INSTALACION_CLUB.md`](INSTALACION_CLUB.md) | Dar de alta un club nuevo y mantener todos los clubes al día |
| [`TODO.md`](TODO.md) | Índice para orientarse en el backlog, que vive en GitHub |
| [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md) | Historia del proyecto y de la suite de tests: solo cuando el contexto histórico importa |
| [`../compliance/`](../compliance/README.md) | Protección de datos (RGPD): registro de actividades, política de privacidad, contratos, conservación, brechas |

El backlog vive en GitHub: proyecto «Voleibol App» (`gh project view 1 --owner rotamosAdmin`).
