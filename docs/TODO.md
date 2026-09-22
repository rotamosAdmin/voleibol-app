# Backlog

> Solo tareas pendientes — nada implementado o corregido aparece aquí
> (ver `docs/PROJECT_HISTORY.md` para la visión de producto, y el
> historial de commits/PRs de GitHub para el detalle técnico de cada
> issue ya cerrada). La versión completa de este documento anterior a
> la reestructuración de la techdebt #129 — con la crónica íntegra de
> cada bug y deuda técnica ya cerrados — queda conservada en
> `docs/historico/TODO.md` (ignorado por git, solo local).

## Alcance

Este documento contiene únicamente trabajo pendiente.

Cada entrada debe describir:

- el objetivo
- la prioridad
- los archivos afectados (si se conocen)
- el impacto esperado

No documenta funcionalidades implementadas, bugs ya resueltos ni decisiones históricas. Esa información pertenece a `CURRENT_STATE.md` y `PROJECT_HISTORY.md`.

---

## Plantilla obligatoria para nuevas tareas

Toda nueva entrada del backlog debe escribirse con este formato:

### Título de la tarea

**Prioridad:** Alta / Media / Baja / Deuda técnica

**Objetivo**

Descripción breve de lo que debe conseguirse.

**Archivos afectados**

- archivo1
- archivo2

**Impacto**

Explicación breve del beneficio o del riesgo que resuelve.

## Prioridad alta

### Interfaz de partidos (Fase 5 núcleo del análisis #239)

**Prioridad:** Alta

**Objetivo**

Desglosada en 4 issues tras el análisis `analysis/291-fase-5-mvp-ampliado`
(issue #291): #345 (modelo de datos de `partidos` sobre `eventos`, patrón
`sesiones`, cerrada), #346 (administración, cerrada — ver
docs/CURRENT_STATE.md "Partidos (administración)") y #347 (entrenador,
cerrada — ver docs/CURRENT_STATE.md "Partidos (entrenador)"). Solo #348
(cuadrante) sigue pendiente.

Quedan fuera de esta fase (decidido en el análisis #291): resultado,
marcador, acta y dorsal de juego. Issue #281 (épica #24, F-005.5) sigue
pendiente para cuando se construya el acta del partido: el dorsal de
juego, distinto del `equipo_jugadores.dorsal_camiseta` fijo
(docs/DATABASE.md), puede variar por partido (p. ej. una cinta adhesiva
que convierte visualmente el 7 en 17) aunque muchas veces coincida con el
de camiseta. Necesitará su propia tabla (algo como `partido_dorsales` con
`partido_id` + `equipo_jugador_id` + `dorsal`), que no existe todavía.

**Archivos afectados**

- Ver #345, #346, #347, #348.

**Impacto**

Completa el único módulo funcional del MVP que todavía no tiene interfaz.

---

### Integración con competiciones externas (análisis #356)

**Prioridad:** Media

**Objetivo**

Desglosada en 7 sub-issues de la #356 tras `analysis/356-integracion-federaciones`.
Cerradas: #357 (modelo de datos: `proveedores_competicion`/`competiciones`/
`catalogo_competiciones_proveedor`/`clasificaciones`/histórico de
sincronizaciones, PR #364), #358 (`CompetitionService` +
`ManualAdapter`/`CSVAdapter`, PR #365), #360 (`FMVBAdapter`, ya con acceso
real a la API de la Federación Madrileña de Voleibol), #359 (pantalla
"Competiciones" en `/admin/temporadas/[id]`, PR #367), #361 (cerrar
temporada — histórico inmutable, PR #370) y #362 (navegación: Equipos como
submódulo de Temporada — `/admin/temporadas/[id]/equipos[/:equipoId]`,
retirado de `AdminSidebar`/`BottomNav`, sustituido ahí por Temporadas) —
completa la Fase A ("capa genérica") de la integración.

Pendiente: #363 (clasificación visible en Entrenador/Jugador/Familia).

`RFEVBAdapter` (federación nacional) queda fuera de esta tanda — sin acceso
confirmado a esa API todavía; se abordará en su propia issue cuando lo haya.

**Archivos afectados**

- Ver #359, #361-#363.

**Impacto**

Sin esto, jornada/competición del partido se rellenan a mano; no hay
sincronización automática con ninguna federación.

---

### Convocatoria de partido (Entrenador/Jugador/Familia)

**Prioridad:** Media

**Objetivo**

La issue #356 nombra "Convocatoria" como responsabilidad de pantalla para
Entrenador (citar jugadores), Jugador y Familia (ver si han sido citados),
pero no define qué es: no hay tabla, ni campo, ni criterio de quién cita a
quién ni qué datos guarda. Decisión explícita del usuario al cerrar el
análisis #356: no abordarla en esa tanda de issues — queda pendiente de su
propio análisis `analysis/<id>` cuando se defina el alcance (mismo criterio
que se usó para separar Partidos del resto en el análisis #291).

**Archivos afectados**

- Por determinar en su propio análisis.

**Impacto**

Sin esto, un partido no tiene lista de jugadores citados — ni el entrenador
puede marcarla ni la familia/jugador puede consultarla.

---

### Desplegar la aplicación en producción

**Prioridad:** Alta

**Objetivo**

Verificar la publicación de la aplicación y configurar el despliegue si todavía no existe. Incluye reactivar el cron de cierre automático de sesiones (issue #32): añadir de nuevo el trigger `schedule` en `.github/workflows/cerrar-sesiones-vencidas.yml` (retirado temporalmente porque, sin despliegue, disparaba cada 15 min contra una URL inexistente) y configurar la variable de repo `APP_URL` (URL pública de Producción) y el secret `CRON_SECRET` en GitHub Actions, con ese mismo valor de `CRON_SECRET` también como variable de entorno en el proveedor de hosting.

**Archivos afectados**

- Configuración del proveedor de hosting
- Variables de entorno
- .github/workflows/cerrar-sesiones-vencidas.yml

**Impacto**

Permite utilizar la aplicación fuera del entorno de desarrollo local, y que el cierre automático de sesiones (issue #32) empiece a ejecutarse solo, sin depender de disparos manuales (`workflow_dispatch`).

## Prioridad media

### Restringir el restablecimiento de contraseña a administradores

**Prioridad:** Media

**Objetivo**

Impedir que un entrenador autenticado pueda invocar la Server Action de envío de enlaces de restablecimiento para otros usuarios.

**Archivos afectados**

- app/admin/personas/actions.ts

**Impacto**

Refuerzo de seguridad. Evita el envío indebido de correos de restablecimiento.

---

### Crear RPC para las transiciones de estado de las sesiones

**Prioridad:** Media

**Objetivo**

Sustituir las actualizaciones directas del campo `estado` por funciones SQL específicas para iniciar y finalizar sesiones.

**Archivos afectados**

- docs/schema.sql
- app/entrenador/sesion/[id]/page.tsx
- app/entrenador/sesion/[id]/PantallaSesion.tsx

**Impacto**

Mejora la integridad del modelo y elimina escrituras directas sobre `estado`.

---

### Separar el rol de gestor de material del administrador

**Prioridad:** Media

**Objetivo**

Introducir un segundo rol con permisos específicos para la gestión de material y estadísticas.

**Archivos afectados**

- perfiles
- Policies RLS
- app/admin/layout.tsx

**Impacto**

Permite distribuir responsabilidades entre distintos perfiles de usuario.

---

### Añadir notificaciones por Telegram

**Prioridad:** Media

**Objetivo**

Incorporar el envío de avisos al gestor de material mediante un bot de Telegram.

**Archivos afectados**

- lib/notificarIncidencia.ts
- Variables de entorno

**Impacto**

Ofrece una vía de notificación inmediata además del correo electrónico.

---

### Avisar automáticamente de sesiones sin registrar

**Prioridad:** Media

**Objetivo**

Crear un proceso programado que detecte entrenamientos pendientes de registrar y envíe un aviso.

**Archivos afectados**

- Nueva ruta API
- Tarea programada

**Impacto**

Reduce la necesidad de revisar manualmente las estadísticas.

---

### Utilizar un remitente propio del club para los emails

**Prioridad:** Media

**Objetivo**

Sustituir el envío mediante Gmail por un dominio propio del club.

**Archivos afectados**

- lib/notificarIncidencia.ts

**Impacto**

Mejora la imagen institucional y la entregabilidad del correo.

## Prioridad baja

### Mostrar las cancelaciones solo al entrenador que las realizó

**Prioridad:** Baja

**Objetivo**

Hacer que únicamente el entrenador que canceló una ocurrencia vea la opción de deshacer desde el cuadrante.

**Archivos afectados**

- app/entrenador/cuadrante/page.tsx
- historial_cancelaciones

**Impacto**

Mejora la experiencia de usuario sin modificar los permisos de seguridad.

---

### Automatizar la reserva de un hueco libre desde el email

**Prioridad:** Baja

**Objetivo**

Permitir crear un entrenamiento puntual directamente desde el aviso de hueco libre.

**Archivos afectados**

- lib/notificarIncidencia.ts
- app/entrenador/cuadrante/actions.ts
- Nueva ruta de creación

**Impacto**

Reduce pasos para aprovechar cancelaciones, aunque requiere resolver concurrencia.

---

### Definir la franja horaria disponible por pabellón

**Prioridad:** Baja

**Objetivo**

Añadir un rango horario máximo por pabellón y validar que los entrenamientos se encuentren dentro de él.

**Archivos afectados**

- pabellones
- app/admin/pabellones
- Validaciones de horarios

**Impacto**

Mejora la validación de planificación.

---

### Excluir las sesiones canceladas de las estadísticas

**Prioridad:** Baja

**Objetivo**

Verificar con datos reales el comportamiento actual y, si procede, modificar la función SQL para excluir las sesiones canceladas del cálculo de cumplimiento.

**Archivos afectados**

- docs/schema.sql

**Impacto**

Evita introducir cambios innecesarios en la lógica de estadísticas.

---

### Sugerir dividir canchas fusionadas al recolocar entrenamientos por incidencia

**Prioridad:** Baja

**Objetivo**

Cuando la futura gestión de incidencias de pabellones/canchas (indisponibilidad,
recolocación de entrenamientos) busque huecos libres, debe tener en cuenta que
un horario marcado como fusionado (issue #259, columna
`horarios_planificados.fusionado_con_id`) son dos pistas físicamente
independientes presentadas como un único entrenamiento — no una fusión real de
la infraestructura. Por tanto, dividirlas de nuevo para liberar una de las dos
como hueco nuevo debe ser una de las soluciones que la aplicación proponga,
no solo mover entrenamientos enteros a otro pabellón/franja.

El mecanismo de división ya existe (issue #261: `dividirFusionHorario`,
botón "Dividir" en la ficha de equipo y en `/admin/horarios`) — lo que falta
aquí es que la futura gestión de incidencias lo **sugiera automáticamente**
como una opción más al buscar huecos, no que el admin tenga que acordarse de
dividir manualmente antes de intentar recolocar.

**Archivos afectados**

- Futura pantalla/lógica de gestión de incidencias de pabellones/canchas (sin
  implementar todavía)
- horarios_planificados / sesiones (relación de fusión ya existente desde #259)

**Impacto**

Evita que la recolocación automática de entrenamientos ignore una fuente de
huecos disponible (dividir una fusión existente) precisamente porque el modelo
de datos no distingue "fusión de presentación" de "fusión física".

---

### Resolver la condición de carrera en entrenamientos puntuales

**Prioridad:** Baja

**Objetivo**

Garantizar que dos creaciones simultáneas no puedan reservar el mismo hueco horario.

**Archivos afectados**

- docs/schema.sql
- sesiones

**Impacto**

Aumenta la robustez bajo concurrencia.

## Deuda técnica

### Revisar el alcance de la issue #207 (Fase 4.6 de la épica #72) tras la #276

**Prioridad:** Deuda técnica

**Objetivo**

La issue #207 ("Rediseño front · Fase 4.6 Entrenadores, Pabellones y
Horarios") todavía planea migrar `app/admin/entrenadores` a `DataTable`. La
issue #276 (épica #24, F-005.1 · Módulo Personas) construyó `DataTable` por
primera vez y retiró esa ruta entera, consolidándola en `/admin/personas`
(que ya usa `DataTable`). Hay que reajustar el alcance de la #207 en
GitHub — quitar la parte de Entrenadores y dejar solo Pabellones y
Horarios — para que no quede una tarea fantasma sobre una ruta que ya no
existe.

**Archivos afectados**

- Ninguno (ajuste de la propia issue en GitHub, no de código)

**Impacto**

Evita que una futura rama `feature/207-...` intente migrar una ruta que ya
no existe.

### Unificar los selectores de horarios

**Prioridad:** Deuda técnica

**Objetivo**

Eliminar la duplicación entre `SelectoresHorario` y los selectores inline utilizados por `FormularioHorarioEquipo` y `FilaHorarioEquipo`, creando un único componente reutilizable para la selección de pabellón y cancha.

**Archivos afectados**

- app/admin/horarios/SelectoresHorario.tsx
- app/admin/temporadas/[id]/equipos/[equipoId]/FormularioHorarioEquipo.tsx
- app/admin/temporadas/[id]/equipos/[equipoId]/FilaHorarioEquipo.tsx

**Impacto**

Reduce la duplicación de código y garantiza un comportamiento idéntico en todas las pantallas de gestión de horarios. No existe ningún bug conocido asociado a esta deuda técnica.

### Completar la paridad local de los buckets de Storage "incidencias" y "personas"

**Prioridad:** Deuda técnica

**Objetivo**

La issue #308 (avisos Supabase) ya creó el registro de `storage.buckets` que faltaba en Supabase local para `incidencias` y `personas` (migración `1789579454309_corregir-listado-publico-buckets-storage`, idempotente en Producción) y retiró la policy de SELECT que permitía listar ambos buckets enteros. Sigue faltando la policy de INSERT de `personas` en local (la de `incidencias` sí venía con la baseline congelada de `supabase/migrations/`) — sin ella no se puede escribir un test de integración real para la subida de foto de persona (issue #181 tuvo que mockear `crearClienteSupabaseAdmin()` en `tests/lib/incidenciasActions.test.ts`, y la #280 hace lo mismo en `tests/lib/personasActions.test.ts`). Antes de replicarla, revisar si de verdad debe seguir exigiendo `auth.role() = 'authenticated'` — ya inalcanzable para cualquier cliente de la app desde la subida server-side de la 120.5.

**Archivos afectados**

- Nueva migración (`node-pg-migrate`) para la policy de INSERT de `personas`
- tests/lib/incidenciasActions.test.ts
- tests/lib/personasActions.test.ts

**Impacto**

Permite probar la subida real contra Supabase local en vez de mockear Storage, y evita que un futuro cambio de policy en Producción diverja sin que ningún test lo detecte.

### Reconsiderar un Context Provider para datos del club si el reparto por prop crece

**Prioridad:** Deuda técnica

**Objetivo**

La issue #241 (Fase 0 del análisis funcional #239) resolvió cómo llevar nombre/escudo del club (tabla `clubes`, issue #240) a `AppHeader`/`AuthLayout` — usados tanto desde layouts servidor (`admin`/`entrenador`) como desde páginas `'use client'` sueltas (login, recuperar/restablecer-contraseña, aceptar-invitación) — dividiendo cada página cliente en un `page.tsx` servidor (resuelve el club) + un componente cliente hijo con la interactividad, igual que ya hacía `app/admin/layout.tsx`. Se evaluó también un Context Provider sembrado en `app/layout.tsx` y se descartó por ser un patrón nuevo en el repo sin necesidad probada todavía (solo 2 componentes consumidores). Si fases posteriores de la #239 (multi-club) acaban necesitando datos del club — u otro dato por-tenant — en bastantes más componentes cliente repartidos por el árbol, revisar si compensa sustituir el reparto repetido de Server+Client por ese Context Provider único.

**Archivos afectados**

- app/layout.tsx
- components/ui/AppHeader.tsx
- layout/AuthLayout.tsx
- Páginas cliente que en ese momento necesiten el dato (a determinar)

**Impacto**

Evita repetir la división Server+Client en cada página nueva si el número de consumidores crece, y deja constancia de que la alternativa ya se evaluó una vez (issue #241) para no repetir el análisis desde cero.

### Reducir el coste de recrear jsdom por archivo en tests/components (issue #270)

**Prioridad:** Deuda técnica

**Objetivo**

Vitest recrea el entorno jsdom una vez por cada archivo de `tests/components/**/*.test.tsx` (aislamiento por archivo, `isolate: true` por defecto) — 34 archivos, 45% del tiempo total de esa parte de la suite (aviso propio de Vitest, detectado durante el diagnóstico de la bugfix #264). Evaluar `pool: 'vmThreads'` (mantiene aislamiento por archivo, más conservador) o `isolate: false` (más rápido, pero con riesgo real de contaminación de estado entre archivos y de tests dependientes del orden de ejecución) en el proyecto `componentes` de `vitest.config.mts`.

**Archivos afectados**

- vitest.config.mts

**Impacto**

Reduce el tiempo de `npm run test`/`npm run test:ui` sin cambiar el comportamiento de los tests, si se confirma que no introduce contaminación entre archivos.