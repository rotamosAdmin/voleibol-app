# Base de datos (Supabase / PostgreSQL)

> Fuente exclusiva: `docs/schema.sql`. No se documenta ninguna tabla, columna,
> política, trigger o función que no aparezca literalmente en ese archivo.
> Los buckets de Storage (p. ej. `incidencias`, usado desde
> `FormularioIncidencia.tsx`) **no están incluidos en el volcado** — no se
> pueden documentar sus políticas desde aquí. No encontrado en `schema.sql`.

RLS está activo en las 10 tablas de `public`, sin excepción.

---

## `perfiles`

**Propósito:** perfil de aplicación de cada usuario (1:1 con `auth.users`),
con nombre, email, rol y estado activo/inactivo.

**Estructura:** `id uuid PK` (FK a `auth.users.id`, `ON DELETE CASCADE`),
`nombre text NOT NULL UNIQUE`, `email text NOT NULL`,
`rol text NOT NULL DEFAULT 'entrenador'` (check: `admin`|`entrenador`),
`activo boolean NOT NULL DEFAULT true`, `created_at timestamptz`.

**Relaciones:** referenciado por `equipos` (entrenador principal/secundario),
`horarios_recurrentes`, `sesiones`, `partidos`, `incidencias`,
`historial_balones`, `historial_reasignaciones`.

**RLS / Policies:**
- `Ver el propio perfil o todos si admin` (SELECT): `id = auth.uid() OR es_admin()`.
- `Ver entrenadores activos para poder reasignar` (SELECT): cualquiera puede
  ver `rol='entrenador' AND activo=true` — necesario para los selectores de
  reasignación/horario, pero expone nombre y email de todos los entrenadores
  activos a cualquier usuario autenticado (ver Riesgos).
- `Solo el admin gestiona perfiles`: sin cláusula `FOR`, aplica a
  INSERT/UPDATE/DELETE (y también SELECT) — `es_admin()` en `USING`/`WITH CHECK`.

**Triggers/Functions:** ninguno declarado directamente sobre esta tabla en
`schema.sql` (ver `gestionar_nuevo_usuario()` más abajo — no se encuentra el
`CREATE TRIGGER` que la conecte a `auth.users`).

**Archivos que la usan:** prácticamente toda la app resuelve `rol` desde aquí
(`middleware.ts` no, pero sí `app/page.tsx`, `admin/layout.tsx`,
`app/api/*/route.ts`); `admin/entrenadores/*`, `admin/equipos/*` (selects de
entrenador principal/secundario), `PantallaSesion.tsx` (lista para reasignar).

---

## `equipos`

**Propósito:** cada equipo del club, con su clasificación deportiva y sus
entrenadores asignados.

**Estructura:** `id uuid PK`, `nombre text NOT NULL UNIQUE`, `tipo_liga text`
(check: `federado`|`ads`|`nacional`|`adultos`), `categoria text` (check: 7
valores, de `alevin` a `superliga2`), `genero text` (check:
`masculino`|`femenino`|`mixto`), `entrenador_principal_id` /
`entrenador_secundario_id` (FK a `perfiles`, `ON DELETE SET NULL`),
`created_at`.

**Relaciones:** `horarios_recurrentes`, `sesiones`, `partidos`,
`historial_reasignaciones` cuelgan de `equipo_id`.

**RLS:** `Lectura para autenticados` (SELECT, cualquier autenticado);
`Solo admin gestiona equipos` (todas las escrituras, `es_admin()`).

**Archivos que la usan:** `admin/equipos/*` (CRUD, clasificación,
entrenadores), `admin/horarios/*`, `admin/cuadrante`, `entrenador/cuadrante`,
`entrenador/puntual` (para calcular `tipo_balon` vía
`tipoBalonDeEquipo()`), `lib/generarSesiones.ts`.

---

## `pabellones`

**Propósito:** instalación municipal (una dirección física) que agrupa una o
varias canchas.

**Estructura:** `id uuid PK`, `nombre text NOT NULL`, `direccion text`,
`created_at`.

**Relaciones:** `canchas.pabellon_id` (`ON DELETE CASCADE` — borrar un
pabellón borra sus canchas), `incidencias.pabellon_id` (`ON DELETE SET NULL`).

**RLS:** `Lectura para autenticados`; `Solo admin gestiona pabellones`.

**Archivos que la usan:** `admin/pabellones/*`, todos los selectores de
pabellón/cancha (`admin/equipos/[id]`, `admin/horarios`, `admin/cuadrante`,
`entrenador/puntual`, `entrenador/incidencia/nueva`).

---

## `canchas`

**Propósito:** pista concreta dentro de un pabellón; unidad sobre la que se
lleva el inventario de balones.

**Estructura:** `id uuid PK`, `pabellon_id uuid NOT NULL` (FK,
`ON DELETE CASCADE`), `nombre text NOT NULL DEFAULT 'Pista única'`,
`balones_v4000 integer NOT NULL DEFAULT 0`,
`balones_v5000 integer NOT NULL DEFAULT 0`, `created_at`.

**Relaciones:** referenciada por `horarios_recurrentes`, `sesiones`,
`partidos` (todas `ON DELETE RESTRICT` — no se puede borrar una cancha con
entrenamientos u horarios asociados), `incidencias.cancha_id`
(`ON DELETE SET NULL`).

**RLS:** `Lectura para autenticados`; `Solo admin gestiona canchas`.

**Archivos que la usan:** `admin/pabellones/*` (inventario editable),
`FilaCancha.tsx` (muestra disponibles = asignados − perdidos, calculado en
`admin/pabellones/page.tsx` a partir de `sesiones` y `partidos`), y de forma
indirecta por las RPC `balones_disponibles_cancha` /
`comprobar_conflicto_horario`.

---

## `horarios_recurrentes`

**Propósito:** plantilla semanal ("el equipo X entrena los martes a las
17:00, 90 min, en la Pista 1") que genera sesiones automáticamente.

**Estructura:** `id uuid PK`, `equipo_id NOT NULL` (FK RESTRICT),
`cancha_id NOT NULL` (FK RESTRICT), `entrenador_habitual_id` (FK
`perfiles`, `SET NULL`), `dia_semana integer NOT NULL` (check 0–6),
`hora_inicio time NOT NULL`, `vigente_desde date NOT NULL DEFAULT CURRENT_DATE`,
`vigente_hasta date` (nullable = sin fin), `duracion_minutos integer NOT NULL
DEFAULT 90`, `created_at`.

**RLS:** `Lectura para autenticados`; `Solo admin gestiona horarios`.

**Triggers/Functions:** ninguno propio; se lee desde
`estadisticas_entrenadores()` para calcular "sesiones esperadas", y desde
`asegurarSesionesDeHoy()` (código de aplicación) para generar `sesiones`.

**Archivos que la usan:** `admin/horarios/*`, `admin/equipos/[id]/*`
(alta/edición desde la ficha del equipo, con comprobación de solapamiento en
el propio cliente), `admin/cuadrante`, `entrenador/cuadrante`,
`app/api/exportar-horarios`, `app/api/importar-horarios`,
`lib/generarSesiones.ts`.

---

## `sesiones`

**Propósito:** registro de un entrenamiento concreto (generado desde un
horario recurrente, o puntual), con sus balones, estado y quién lo lleva.
Es la tabla central de la aplicación.

**Estructura:** `id uuid PK`, `horario_recurrente_id` (FK `SET NULL`, nulo =
puntual), `equipo_id NOT NULL` (FK RESTRICT), `cancha_id NOT NULL` (FK
RESTRICT), `entrenador_asignado_id` / `entrenador_real_id` (FK `perfiles`,
`SET NULL` — "asignado" es quien debería llevarla por horario, "real" es
quien la lleva de hecho tras posibles reasignaciones), `fecha_hora
timestamptz NOT NULL`, `modificada boolean DEFAULT false`,
`balones_recibidos integer`, `balones_perdidos integer NOT NULL DEFAULT 0`,
`balones_recibidos_confirmado boolean NOT NULL DEFAULT false` (una vez el
entrenador confirma manualmente, deja de recalcularse en automático),
`observaciones text`, `estado text NOT NULL DEFAULT 'pendiente'` (check:
`pendiente`|`en_curso`|`finalizada`|`cancelada`), `nota_horario_real text`,
`conflicto_aviso text`, `duracion_minutos integer`,
`tipo_balon text NOT NULL DEFAULT 'v4000'` (check `v4000`|`v5000`,
fijado en el momento de crear la sesión), `created_at`, `updated_at`.
Restricción única: `(horario_recurrente_id, fecha_hora)` — evita duplicar la
sesión de un mismo horario el mismo día.

**RLS:**
- `Entrenador ve sus sesiones o admin ve todas` (SELECT):
  `entrenador_asignado_id = auth.uid() OR entrenador_real_id = auth.uid() OR es_admin()`.
- `Segundo entrenador ve las sesiones de su equipo` (SELECT): vía subconsulta
  a `equipos.entrenador_secundario_id = auth.uid()`.
- `Admin inserta cualquier sesión, entrenador solo las suyas` (INSERT):
  `es_admin() OR entrenador_asignado_id = auth.uid()`.
- `Solo quien lleva la sesión ahora mismo puede editarla` (UPDATE):
  `entrenador_real_id = auth.uid() OR es_admin()`, sin restricción de columnas
  (ver Riesgos).
- `Solo admin borra sesiones` (DELETE): `es_admin()`.

**Triggers:** `al_cambiar_balones` (AFTER UPDATE) → `registrar_cambio_balones()`,
que inserta en `historial_balones` si cambian `balones_recibidos` o
`balones_perdidos`, usando `app.origen_cambio` (seteado por
`actualizar_balones_automatico`) para distinguir manual/automático.

**Archivos que la usan:** `lib/generarSesiones.ts` (alta),
`app/entrenador/page.tsx`, `app/entrenador/sesion/[id]/*` (edición de
balones, reasignación, cancelación, finalización), `app/entrenador/puntual`
(alta vía RPC), `admin/cuadrante`, `admin/equipos/[id]` (histórico de
puntuales), `admin/estadisticas` (vía RPC `estadisticas_entrenadores`),
`admin/pabellones` (cálculo de disponibles).

---

## `partidos`

**Propósito:** modelo de datos para partidos (con su propia gestión de
balones), **preparado pero sin interfaz construida** — ver
`docs/CURRENT_STATE.md`.

**Estructura:** `id uuid PK`, `equipo_id NOT NULL` (FK RESTRICT),
`cancha_id NOT NULL` (FK RESTRICT), `rival text NOT NULL`,
`fecha_hora timestamptz NOT NULL`, `entrenador_id` (FK `perfiles`,
`SET NULL`), `balones_entregados integer`, `todos_devueltos boolean`,
`balones_no_devueltos integer NOT NULL DEFAULT 0`,
`estado text NOT NULL DEFAULT 'pendiente'` (check
`pendiente`|`en_curso`|`finalizado`), `tipo_balon text NOT NULL
DEFAULT 'v4000'` (check `v4000`|`v5000`), `created_at`, `updated_at`.

**RLS:**
- `Entrenador ve sus partidos o admin ve todos` (SELECT):
  `entrenador_id = auth.uid() OR es_admin()`.
- `Entrenador actualiza su partido o admin todos` (UPDATE): igual condición.
- `Solo admin crea o borra partidos` (INSERT): `es_admin()`.
- `Solo admin borra partidos` (DELETE): `es_admin()`.

**Archivos que la usan:** `app/entrenador/incidencia/nueva/FormularioIncidencia.tsx`
(lee contexto si recibe `partidoId` por query param, pero nada del código
genera ese enlace) y `app/api/notificar-incidencia/route.ts` (mismo caso,
solo lectura de contexto para el email). Ninguna pantalla de alta/edición.

---

## `incidencias`

**Propósito:** reporte de un problema (red, poste, material, u otra, o un
conflicto de horario detectado automáticamente) en una instalación, asociado
a una sesión, un partido, o de forma independiente a un pabellón/cancha.

**Estructura:** `id uuid PK`, `sesion_id` (FK `sesiones`, `CASCADE`),
`partido_id` (FK `partidos`, `CASCADE`), `tipo text NOT NULL`,
`descripcion text`, `foto_url text`, `foto_error text` (registra que se
quiso subir una foto y falló, sin perder la incidencia),
`estado text NOT NULL DEFAULT 'abierta'` (check `abierta`|`resuelta`),
`reportado_por` (FK `perfiles`, `SET NULL`), `fecha_hora timestamptz`,
`pabellon_id` (FK `SET NULL`), `cancha_id` (FK `SET NULL`).
Checks: `incidencia_max_un_origen` (no puede tener sesión Y partido a la
vez), `incidencia_tiene_ubicacion` (debe tener sesión, partido, o pabellón).

**RLS:**
- `Cualquier autenticado puede reportar una incidencia` (INSERT):
  `auth.role() = 'authenticated'` — sin comprobar que `sesion_id`/`partido_id`
  pertenezcan a quien reporta (ver Riesgos).
- `Ver incidencias propias o todas si admin` (SELECT):
  `reportado_por = auth.uid() OR es_admin()`.
- `Solo admin actualiza o resuelve incidencias` (UPDATE): `es_admin()`.
- No hay policy de DELETE → nadie puede borrar incidencias vía API con RLS
  (solo `service_role` la saltaría).

**Archivos que la usan:** `entrenador/incidencia/nueva/FormularioIncidencia.tsx`
(alta + subida a Storage), `admin/incidencias/*` (listado, filtros,
resolución), `app/api/notificar-incidencia` (lectura para el email),
`crear_entrenamiento_puntual()` (inserta incidencias de tipo
`conflicto_horario` automáticamente).

---

## `historial_balones`

**Propósito:** auditoría de cada cambio de `balones_recibidos` /
`balones_perdidos` en `sesiones`, con distinción manual/automático.

**Estructura:** `id uuid PK`, `sesion_id NOT NULL` (FK `CASCADE`),
`campo text NOT NULL` (check: `balones_recibidos`|`balones_perdidos`),
`valor_anterior` / `valor_nuevo integer`, `cambiado_por` (FK `perfiles`, sin
`ON DELETE` explícito → `NO ACTION`), `fecha_hora`, `origen text NOT NULL
DEFAULT 'manual'` (check `manual`|`automatico`).

**RLS:** `Solo admin ve el historial de balones` (SELECT, `es_admin()`). No
hay policy de INSERT/UPDATE/DELETE — solo se escribe vía el trigger
`registrar_cambio_balones()`, que corre `SECURITY DEFINER` y por tanto no
está sujeto al RLS del usuario que disparó el UPDATE en `sesiones`.

**Archivos que la usan:** ninguna pantalla del admin la consulta
directamente — No encontrado ningún componente que lea `historial_balones`
(solo se escribe, vía el trigger). Es una tabla de auditoría "de solo
escritura" desde la aplicación actual.

---

## `historial_reasignaciones`

**Propósito:** evento independiente por cada reasignación de sesión, para
poder sacar estadísticas de quién cede sesiones con más frecuencia (no se
infiere del estado actual de `sesiones`, que solo refleja el último cambio).

**Estructura:** `id uuid PK`, `sesion_id` (FK `CASCADE`), `equipo_id` (FK
`SET NULL`), `entrenador_anterior_id` / `entrenador_nuevo_id` (FK
`perfiles`, `SET NULL`), `reasignado_por` (FK `SET NULL`), `fecha_hora`.

**RLS:** `Solo admin ve el historial de reasignaciones` (SELECT). Sin policy
de escritura — se inserta únicamente desde `reasignar_sesion()`
(`SECURITY DEFINER`).

**Archivos que la usan:** `admin/reasignaciones/page.tsx` (historial +
ranking de quién cede más).

---

## Funciones

Todas concedidas (`GRANT`) a `anon`, `authenticated` y `service_role` por
defecto de Supabase; la seguridad real la da la lógica interna
(`auth.uid()`, `es_admin()`), no el `GRANT`.

- **`es_admin()`** — `SQL STABLE SECURITY DEFINER`. Comprueba si
  `auth.uid()` tiene `rol='admin'` en `perfiles`. Es la base de casi todas
  las policies. **Es la única función `SECURITY DEFINER` del esquema sin
  `SET "search_path" TO 'public'`** (ver Riesgos).
- **`balones_disponibles_cancha(cancha_id[, tipo_balon])`** — calcula
  balones asignados menos perdidos en sesiones/partidos de ese tipo. Existe
  en dos versiones (con y sin `tipo_balon`); la app usa siempre la versión
  con `tipo_balon`.
- **`comprobar_conflicto_horario(cancha_id, fecha_hora[, duracion_minutos])`**
  — devuelve las sesiones que se solapan en esa cancha. Dos versiones (la
  antigua usaba un margen fijo de 90 min; la app usa la que compara
  solapamiento real con duración).
- **`crear_entrenamiento_puntual(...)`** — `PLPGSQL SECURITY DEFINER`. Inserta
  la sesión puntual con `auth.uid()` como entrenador asignado y real, detecta
  conflictos y, si los hay, marca `conflicto_aviso` en las sesiones afectadas
  y crea una `incidencia` de tipo `conflicto_horario`. Tres versiones
  superpuestas (sin duración, con duración, con duración + tipo de balón); la
  app usa siempre la más completa.
- **`cuadrante_entrenamientos_puntuales(desde, hasta)`** — `SQL STABLE
  SECURITY DEFINER`. Expone solo los campos no sensibles de las sesiones
  puntuales de todo el club (nombre de equipo, liga, categoría, entrenador
  principal, pabellón/cancha), para que cualquier entrenador vea el cuadrante
  completo sin acceso directo a `sesiones` (que sí tiene balones e
  incidencias).
- **`estadisticas_entrenadores(desde, hasta[, tipo_liga])`** — `PLPGSQL
  SECURITY DEFINER`, exige `es_admin()` internamente. Calcula sesiones
  esperadas (desde `horarios_recurrentes`, sin filtrar `sesiones`),
  registradas (cualquier sesión existente en el rango, **incluidas las
  canceladas** — ver Inconsistencias), balones perdidos y reasignaciones,
  todo por entrenador.
- **`reasignar_sesion(sesion_id, nuevo_entrenador_id)`** — `PLPGSQL SECURITY
  DEFINER`. Comprueba que quien llama es admin, el asignado, el real, o el
  segundo entrenador del equipo; actualiza `entrenador_real_id` y, si la
  sesión no está finalizada/cancelada, la vuelve a `pendiente` y resetea
  `balones_recibidos_confirmado`; registra el evento en
  `historial_reasignaciones`.
- **`actualizar_balones_automatico(sesion_id, valor)`** — `PLPGSQL SECURITY
  DEFINER`. Actualiza `balones_recibidos` marcando el origen como
  `automatico` (vía `set_config('app.origen_cambio', ...)`) para que el
  trigger de auditoría lo distinga de un cambio manual del entrenador.
- **`registrar_cambio_balones()`** — trigger function, inserta en
  `historial_balones` cuando cambian los campos de balones.
- **`gestionar_nuevo_usuario()`** — `PLPGSQL SECURITY DEFINER`. Inserta un
  `perfiles` a partir de un nuevo `auth.users`. **El `CREATE TRIGGER` que la
  dispararía sobre `auth.users` no está en `docs/schema.sql`** — no se puede
  confirmar desde aquí que esté activa.

---

## Riesgos de seguridad detectados en las Policies

1. **UPDATE de `sesiones` sin restricción de columnas.** La policy
   `Solo quien lleva la sesión ahora mismo puede editarla` permite a
   `entrenador_real_id` actualizar **cualquier columna** de su fila, no solo
   los balones — incluyendo `equipo_id`, `cancha_id`, `fecha_hora` o
   `entrenador_asignado_id`, saltándose así la lógica de `reasignar_sesion()`
   (que sí registra histórico) si se llama directamente a `.update()` desde
   el cliente de Supabase en vez de a la RPC. La UI actual siempre pasa por
   los caminos correctos, pero el RLS por sí solo no lo impide.
2. **INSERT de `sesiones` no valida `entrenador_real_id`.** La policy de
   INSERT solo exige `entrenador_asignado_id = auth.uid()`; un entrenador
   podría, en teoría, insertar una fila con `entrenador_real_id` apuntando a
   otra persona. La aplicación nunca hace esto (usa siempre `auth.uid()` en
   ambos campos), pero no está impedido por RLS.
3. **INSERT de `incidencias` no comprueba pertenencia.** Cualquier
   autenticado puede insertar una incidencia con cualquier `sesion_id` o
   `partido_id` (no solo los propios) siempre que respete los checks de
   estructura. Impacto limitado (solo permite "reportar de más", no leer ni
   modificar), pero es una superficie de spam/ruido no restringida.
4. **Exposición de email de entrenadores.** La policy
   `Ver entrenadores activos para poder reasignar` da a cualquier
   autenticado SELECT sobre `nombre` y `email` de todos los entrenadores
   activos del club — necesario para los selectores de reasignación, pero
   sin ninguna restricción de columnas (RLS no las tiene) más allá de lo que
   el cliente decida pedir con `.select()`.
5. **`es_admin()` sin `search_path` fijado.** A diferencia de todas las
   demás funciones `SECURITY DEFINER` del esquema, `es_admin()` no fija
   `SET "search_path" TO 'public'`. Es la función de la que depende casi
   toda la seguridad del esquema (se usa en 15 policies), por lo que
   endurecerla es la corrección de mayor impacto por esfuerzo de todo el
   esquema.

## Inconsistencias detectadas entre código/esquema y `PROJECT_HISTORY.md`

- El backlog heredado pide "excluir entrenamientos cancelados del cálculo de
  sesión esperada sin registrar". En el código actual de
  `estadisticas_entrenadores()`, `sesiones_filtradas` **no** filtra por
  `estado`, así que una sesión cancelada sigue contando como "registrada"
  (tiene una fila) y por tanto no penaliza el cumplimiento. El problema tal y
  como está descrito en el histórico no se reproduce leyendo el SQL actual —
  recomendable confirmarlo con datos reales antes de priorizar un cambio.
