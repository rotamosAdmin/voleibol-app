# Base de datos (Supabase / PostgreSQL)

> Referencia técnica del esquema vigente.
>
> Este documento describe exclusivamente la estructura y el comportamiento actual de la base de datos.
> No documenta la historia de bugs, migraciones ni decisiones descartadas.
> Para el contexto histórico consultar `docs/PROJECT_HISTORY.md`.

**Fuente de verdad:** `docs/schema.sql`

Ningún cambio en este documento puede introducir tablas, columnas, funciones o políticas que no existan previamente en `docs/schema.sql`.

---

# Arquitectura

## Motor

- PostgreSQL
- Supabase
- Row Level Security (RLS)
- Funciones `SECURITY DEFINER`

## Estado actual

| Área | Estado |
|---|---|
| RLS | Activo en todas las tablas |
| Auth | Identidad propia: login/cierre de sesión (issue #178), recuperación/restablecimiento (issue #179) e invitación de entrenadores (issue #180) |
| Driver servidor | PostgreSQL (`pg`) |
| Cliente web | Supabase SDK |
| Migraciones | `node-pg-migrate` (`migrations/`) |

---

# Modelo de datos

## Tablas principales

| Tabla | Responsabilidad |
|---|---|
| perfiles | Usuarios y roles |
| equipos | Equipos del club |
| pabellones | Instalaciones |
| canchas | Pistas e inventario |
| horarios_recurrentes | Plantillas semanales |
| sesiones | Entrenamientos materializados |
| partidos | Modelo preparado (sin interfaz) |
| incidencias | Incidencias con fotografías |
| historial_balones | Auditoría de balones |
| historial_reasignaciones | Auditoría de cambios de entrenador |
| historial_cancelaciones | Auditoría de cancelaciones |
| horarios_ocurrencias_canceladas | Cancelaciones futuras |
| historial_intentos_acceso_bloqueado | Auditoría de accesos |
| sesiones_autenticacion | Sesiones de la infraestructura de identidad propia (issue #177) |
| tokens_credencial | Tokens de un solo uso para recuperación de contraseña e invitación (issue #177) |

---

# Seguridad

## Roles

### Admin

Puede gestionar:

- equipos
- entrenadores
- pabellones
- horarios
- incidencias
- estadísticas

### Entrenador

Puede:

- consultar sus sesiones
- registrar balones
- cancelar entrenamientos autorizados
- reportar incidencias

---

## Row Level Security

**Estado:** Activo en todas las tablas.

`sesiones_autenticacion` y `tokens_credencial` no tienen ninguna policy (RLS
activo sin excepciones): son de uso exclusivo del driver Postgres directo
(`lib/db/`), que corre como dueño de las tablas y por tanto no está sujeto a
RLS — ni `anon` ni `authenticated` (PostgREST) deben ver una fila.

Principios:

- Nunca ampliar una policy para resolver un caso puntual.
- El acceso extraordinario se realiza mediante funciones `SECURITY DEFINER`.
- El código nunca debe asumir permisos implícitos.

---

# Funciones principales

## Sesiones

| Función | Responsabilidad |
|---|---|
| crear_entrenamiento_puntual | Crear sesión puntual |
| cancelar_entrenamiento | Cancelar sesión |
| deshacer_cancelacion_entrenamiento | Revertir cancelación |
| reasignar_sesion | Cambiar entrenador |
| balones_disponibles_cancha | Inventario disponible |

---

## Horarios

| Función | Responsabilidad |
|---|---|
| cancelar_ocurrencia_horario | Cancelar entrenamiento futuro |
| deshacer_cancelacion_ocurrencia | Restaurar ocurrencia |

---

## Cuadrante

| Función | Responsabilidad |
|---|---|
| cuadrante_entrenamientos_puntuales | Vista semanal entrenador |
| nombres_perfiles | Resolver nombres visibles |

---

# Triggers

| Trigger | Función |
|---|---|
| al_cambiar_balones | Auditoría automática |
| generación de sesiones | Materialización diaria |
| incidencias de conflicto | Apertura y cierre automático |

---

# Inventario de balones

## Tipos

- V4000
- V5000

El tipo se determina al crear la sesión y permanece congelado como snapshot histórico.

---

# Persistencia híbrida

## Driver PostgreSQL

Todo el acceso a datos del servidor (lecturas y escrituras, en `page.tsx`,
`layout.tsx`, `proxy.ts`, Server Actions y rutas API).

La conexión desactiva el parseo automático de `date`/`timestamp`/`timestamptz`
a `Date` de JavaScript, para que el driver devuelva el mismo formato de texto
ISO que el SDK de Supabase.

## Identidad del usuario actual

`app_current_user_id()` devuelve el `uuid` del usuario para el que las
policies RLS y las funciones `SECURITY DEFINER` evalúan permisos. Solo
resuelve un valor dentro de una transacción que lo haya fijado
explícitamente con `set_config('app.current_user_id', ...)`
(`lib/db/conTransaccion()`); en cualquier otra conexión —incluida cualquier
petición que llegue vía PostgREST— devuelve `NULL`.

## Supabase SDK

Ya no se usa para autenticación (la invitación de entrenadores migró a
identidad propia en la sub-issue 120.4, issue #180). Solo queda Storage:
subida de fotos de incidencias.

---

# Convenciones

## Snapshot histórico

Estos valores nunca se recalculan retroactivamente:

- tipo_balon
- duracion_minutos
- balones_recibidos

## SECURITY DEFINER

Se utiliza únicamente cuando una operación necesita más permisos que el usuario autenticado.

Nunca sustituye al RLS como mecanismo general de seguridad.

---

# Desarrollo

Las reglas de sincronización, despliegue y pruebas no pertenecen a este documento.

Consultar:

- `docs/CI.md`
- `docs/TESTING.md`

---

# Criterio editorial

Cada apartado debe responder únicamente a:

1. ¿Qué objeto existe?
2. ¿Cuál es su responsabilidad?
3. ¿Cómo se relaciona con el resto del esquema?

No añadir aquí:

- bugs corregidos
- techdebt
- cronología de migraciones
- procedimientos de despliegue
- decisiones históricas