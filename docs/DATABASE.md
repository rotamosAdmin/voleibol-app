# Base de datos (Supabase / PostgreSQL)

> Fuente exclusiva: `docs/schema.sql`. No se documenta ninguna tabla, columna,
> política, trigger o función que no aparezca literalmente en ese archivo.
> Los buckets de Storage (p. ej. `incidencias`, usado desde
> `FormularioIncidencia.tsx`) **no están incluidos en el volcado** — no se
> pueden documentar sus políticas desde aquí. No encontrado en `schema.sql`.

RLS está activo en las 13 tablas de `public`, sin excepción.

---

## Antes de desplegar un cambio de esquema

Ningún cambio de esquema (tabla, política RLS, trigger, función
`SECURITY DEFINER`) se aplica nunca directamente desde el SQL Editor de
Supabase sin pasar antes por el entorno local. El procedimiento es siempre:

1. Sincronizar primero el Supabase local con el estado real de Producción:
   `npm run db:sync` (equivale a `supabase db pull && supabase db reset`) —
   evita el desfase que causó el bug #105, un fix aplicado a mano en
   Producción que no se reflejó en la migración local.
2. Escribir el SQL del cambio en un script suelto dentro de `supabase/`
   (p. ej. `supabase/coalesce_permisos_null_auth_uid.sql`) — el proyecto no
   usa `supabase migration new` por cambio; las migraciones versionadas de
   `supabase/migrations/` se generan solas en el siguiente `db pull`.
3. Aplicar ese script sobre el Supabase local ya sincronizado y ejecutar
   `npx vitest run` (o `npm run test`). Si el cambio toca alguna de las
   funciones críticas (`cancelar_entrenamiento`, `crear_entrenamiento_puntual`,
   `comprobar_conflicto_horario`, `reasignar_sesion`, u otra `SECURITY
   DEFINER` con el mismo patrón de comprobación de permisos), añadir o
   actualizar sus tests en `tests/rpc/` antes de continuar — no basta con la
   verificación manual.
4. Con la suite en verde, abrir un Pull Request: `.github/workflows/tests.yml`
   corre automáticamente toda la suite contra un Supabase efímero.
5. Solo cuando el PR está en verde y fusionado, aplicar el mismo SQL a mano
   en el SQL Editor del proyecto real de Supabase.
6. Actualizar `docs/schema.sql` a mano para reflejar el cambio — a
   diferencia de la migración, no se actualiza solo con `db pull`.

Procedimiento completo, con más contexto, en la sección "Sincronización de
la base de datos local con Producción" de `CLAUDE.md`.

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
`historial_balones`, `historial_reasignaciones`, `historial_cancelaciones`,
`horarios_ocurrencias_canceladas`, `historial_intentos_acceso_bloqueado`.

**`activo` y el acceso (issue #8):** hasta esta historia, `activo` no
formaba parte de ninguna policy RLS ni de ninguna comprobación de acceso —
un entrenador desactivado conservaba todos sus permisos mientras tuviera
sesión abierta. Desde el issue #8, `activo = false` bloquea por completo el
acceso (login, `proxy.ts` en cada petición de una ruta protegida,
recuperación y restablecimiento de contraseña), de forma indistinguible
desde fuera de una cuenta inexistente — ver `historial_intentos_acceso_bloqueado`
más abajo y la sección "Rutas API" de `docs/ARCHITECTURE.md`. La
comprobación no vive en RLS ni en una función `SECURITY DEFINER` nueva
(decisión explícita de Oiane, issue #8): el propio perfil se lee con el SDK
de Supabase donde ya hay sesión (login, `proxy.ts`, restablecer-contraseña,
permitido por la policy `Ver el propio perfil o todos si admin`), y la
comprobación por email sin sesión (recuperar-contraseña) usa una ruta API
con `SUPABASE_SERVICE_ROLE_KEY`.

**RLS / Policies:**
- `Ver el propio perfil o todos si admin` (SELECT): `id = auth.uid() OR es_admin()`.
- `Solo el admin gestiona perfiles`: sin cláusula `FOR`, aplica a
  INSERT/UPDATE/DELETE (y también SELECT) — `es_admin()` en `USING`/`WITH CHECK`.
- ~~`Ver entrenadores activos para poder reasignar`~~ — retirada (deuda
  técnica #49): daba a cualquier autenticado SELECT sobre `nombre` y
  `email` de todos los entrenadores activos (RLS no puede restringir
  columnas). La necesidad real — listar entrenadores activos para los
  selectores de reasignación/horario desde una sesión no admin — la cubre
  ahora la función `entrenadores_activos()`, que solo expone `id` y
  `nombre`.

**Triggers/Functions:** ninguno declarado directamente sobre esta tabla en
`schema.sql`. El alta de fila la dispara `al_crear_usuario`, un `AFTER INSERT`
sobre `auth.users` (no sobre `perfiles`) que ejecuta `gestionar_nuevo_usuario()`
— ver más abajo.

**Archivos que la usan:** prácticamente toda la app resuelve `rol` desde aquí
(`proxy.ts` no, pero sí `app/page.tsx`, `admin/layout.tsx`,
`app/api/*/route.ts`); `admin/entrenadores/*`, `admin/equipos/*` (selects de
entrenador principal/secundario, ya en contexto admin); la lista de
entrenadores para reasignar en `app/entrenador/sesion/[id]/page.tsx`
(prop de `PantallaSesion.tsx`) ya no consulta esta tabla directamente —
usa `entrenadores_activos()`; `app/entrenador/cuadrante/page.tsx` tampoco
la consulta directamente para el nombre del entrenador principal — usa
`nombres_perfiles()`.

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

**Nota de orden (issue #86):** la tabla no tiene ninguna columna de orden
explícito, y ninguna consulta (ni una función `security definer` equivalente
a `entrenadores_activos()`) aplica `ORDER BY` sobre `canchas` — Postgres/
PostgREST las devolvía en orden de creación, así que en un pabellón con
varias pistas "Pista 2" podía aparecer antes que "Pista 1" en cualquier
selector. Corregido en cliente con `lib/ordenarCanchas.ts`
(`ordenarPabellonesConCanchas()`, orden natural numérico vía
`localeCompare('es', { numeric: true })`), aplicado tras cada consulta que
trae `canchas` embebidas dentro de `pabellones` — sin tocar el esquema ni
las policies, ya que varias pantallas hacen `.select()` directo del cliente.

---

## `horarios_recurrentes`

**Propósito:** plantilla semanal ("el equipo X entrena los martes a las
17:00, 90 min, en la Pista 1") que genera sesiones automáticamente.

**Divergencia de nombre con la UI:** desde la feature #18, el front (admin y
entrenador) llama a esto "entrenamiento planificado" en todo el texto
visible — el nombre "recurrente" se consideró demasiado rimbombante para el
usuario final. El modelo de datos, deliberadamente, no se renombró (tabla
`horarios_recurrentes`, columna `sesiones.horario_recurrente_id`, RPC
`borrar_horario_recurrente`): la feature solo pedía el cambio de texto, no de
esquema. Ver la deuda técnica correspondiente en `docs/TODO.md` para el
renombrado completo del modelo de datos, si se decide abordarlo más adelante.

**Estructura:** `id uuid PK`, `equipo_id NOT NULL` (FK RESTRICT),
`cancha_id NOT NULL` (FK RESTRICT), `entrenador_habitual_id` (FK
`perfiles`, `SET NULL`), `dia_semana integer NOT NULL` (check 0–6),
`hora_inicio time NOT NULL`, `vigente_desde date NOT NULL DEFAULT CURRENT_DATE`,
`vigente_hasta date` (nullable = sin fin), `duracion_minutos integer NOT NULL
DEFAULT 90`, `created_at`.

**RLS:** `Lectura para autenticados`; `Solo admin gestiona horarios`.

**Triggers/Functions:** ninguna a nivel de tabla; se lee desde
`estadisticas_entrenadores()` para calcular "sesiones esperadas", desde
`asegurarSesionesDeHoy()` (código de aplicación) para generar `sesiones`, y
el borrado pasa por la RPC `borrar_horario_recurrente()` (en vez de un
`DELETE` directo) para poder resolver conflictos huérfanos de camino. Desde
la corrección del bug #71, editar `entrenador_habitual_id` desde el admin
también dispara `comprobar_reasignacion_sesion_planificada_hoy()` +
`sincronizar_entrenador_sesion_planificada_hoy()`, para reconciliar la
sesión de HOY de ese horario si ya se había materializado con el
entrenador anterior.

**Archivos que la usan:** `admin/horarios/*`, `admin/equipos/[id]/*`
(alta/edición desde la ficha del equipo, con comprobación de solapamiento en
el propio cliente; el borrado usa la RPC `borrar_horario_recurrente()`,
no un `.delete()` directo), `admin/cuadrante`, `entrenador/cuadrante`,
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
fijado en el momento de crear la sesión), `motivo_cancelacion text`
(check: 6 valores fijos — `ausencia_entrenador`, `faltan_jugadores`,
`problema_pabellon`, `climatologia_adversa`, `material_insuficiente`,
`otros` —, nulo salvo mientras `estado = 'cancelada'`), `created_at`,
`updated_at`.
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
  `entrenador_real_id = auth.uid() OR es_admin()`. La policy en sí no
  restringe columnas (RLS no puede comparar OLD/NEW), pero desde la deuda
  técnica #50 el `GRANT UPDATE` de la tabla para `anon`/`authenticated` está
  acotado a nivel de columna a `balones_recibidos`, `balones_perdidos`,
  `balones_recibidos_confirmado`, `nota_horario_real` y `estado` — las
  únicas que la aplicación escribe con `.update()` directo desde el cliente.
  El resto de columnas (`equipo_id`, `cancha_id`, `fecha_hora`,
  `entrenador_asignado_id`, `motivo_cancelacion`, etc.) solo son
  alcanzables vía las RPC `SECURITY DEFINER` correspondientes (no sujetas a
  este `GRANT`, corren con los privilegios del owner).
- `Solo admin borra sesiones` (DELETE): `es_admin()`. En la práctica solo se
  ejerce vía la RPC `borrar_entrenamiento_puntual()`, no con un `.delete()`
  directo desde el cliente.

**Triggers:**
- `al_cambiar_balones` (AFTER UPDATE) → `registrar_cambio_balones()`,
  que inserta en `historial_balones` si cambian `balones_recibidos` o
  `balones_perdidos`, usando `app.origen_cambio` (seteado por
  `actualizar_balones_automatico`) para distinguir manual/automático.
- `al_generar_sesion_recurrente_comprobar_conflicto` (AFTER INSERT, solo si
  `horario_recurrente_id IS NOT NULL`) → `comprobar_conflicto_al_generar_sesion()`.
  Comprueba, en el momento en que una sesión recurrente se materializa de
  forma perezosa (`asegurarSesionesDeHoy()`), si ya existe otra sesión
  (típicamente un entrenamiento puntual creado antes de que este horario se
  generara) solapada en la misma cancha; si la hay, marca `conflicto_aviso`
  en ambas y crea una `incidencia` de tipo `conflicto_horario` con
  `reportado_por = auth.uid()` (necesario para que la política RLS de
  `incidencias` permita al propio entrenador leerla de vuelta).
  `asegurarSesionesDeHoy()` detecta esa incidencia justo después y llama a
  `notificarIncidencia()` (`lib/notificarIncidencia.ts`) para avisar por
  email al admin, igual que con una incidencia reportada a mano. Cierra el
  hueco simétrico al de `crear_entrenamiento_puntual()` (bug "sesiones
  puntuales superpuestas" — ver `docs/TODO.md`).

**Nota:** `duracion_minutos` se copia del horario planificado al generar
la sesión (`asegurarSesionesDeHoy()`) — bug corregido: antes se dejaba en
`NULL`, y como toda comprobación de conflicto usa
`coalesce(duracion_minutos, 90)`, un horario con duración distinta de 90
minutos se trataba como si durara 90 exactamente en cualquier chequeo de
solapamiento, dando falsos conflictos con el siguiente horario de la
misma cancha aunque no hubiera solape real.

**Archivos que la usan:** `lib/generarSesiones.ts` (alta),
`app/entrenador/page.tsx`, `app/entrenador/sesion/[id]/*` (edición de
balones, reasignación, cancelación, finalización), `app/entrenador/puntual`
(alta vía RPC), `admin/cuadrante` (lectura + borrado de puntuales vía RPC
`borrar_entrenamiento_puntual`, `BotonBorrarPuntual.tsx`), `admin/equipos/[id]`
(histórico de puntuales + borrado, `FilaEntrenamientoPuntual.tsx`),
`admin/estadisticas` (vía RPC `estadisticas_entrenadores`),
`admin/pabellones` (cálculo de disponibles).

---

## `horarios_ocurrencias_canceladas`

**Propósito:** cancela una ocurrencia FUTURA de un horario planificado que
todavía no tiene sesión generada (las sesiones recurrentes se materializan
de forma perezosa, solo la de "hoy"), sin crear ninguna fila de `sesiones`
para ello — evita una sesión vacía que solo existiría para poder cancelarla.
Mientras exista la fila, esa fecha se ignora en la detección de conflictos
(`comprobar_conflicto_horario()`, `crear_entrenamiento_puntual()`) y no
cuenta como hueco ocupado: quien cree un puntual en ese hueco no ve ningún
aviso de solapamiento.

**Estructura:** `horario_recurrente_id uuid NOT NULL` (FK `CASCADE`),
`fecha date NOT NULL`, `motivo text NOT NULL` (check: mismos 6 valores que
`sesiones.motivo_cancelacion`), `cancelado_por` (FK `perfiles`, `SET NULL`),
`fecha_hora timestamptz NOT NULL DEFAULT now()`. Clave primaria compuesta
`(horario_recurrente_id, fecha)` — como mucho una cancelación activa por
ocurrencia.

**RLS:** `Lectura para autenticados` (mismo patrón que `horarios_recurrentes`
— el contenido no es más sensible). Sin policy de escritura: solo se
inserta/borra desde `cancelar_ocurrencia_horario()` /
`deshacer_cancelacion_ocurrencia()` (`SECURITY DEFINER`).

**Ciclo de vida:** cuando llega el día y `asegurarSesionesDeHoy()`
materializa la sesión de esa ocurrencia, la crea directamente con
`estado = 'cancelada'` y el mismo motivo, y borra la fila de esta tabla — a
partir de ahí `sesiones.estado` es la única fuente de verdad para esa
ocurrencia (ver `docs/CURRENT_STATE.md`, riesgos técnicos).

**Archivos que la usan:** `lib/generarSesiones.ts` (lectura + borrado al
materializar), `app/entrenador/cuadrante/*` (oculta del todo las ocurrencias
con una fila aquí; botón "Cancelar" → RPC `cancelar_ocurrencia_horario`),
`app/admin/cuadrante/page.tsx` (muestra la ocurrencia con etiqueta
"Cancelado" en vez de ocultarla).

---

## `historial_cancelaciones`

**Propósito:** evento independiente por cada cancelación o "deshacer" de un
entrenamiento (ya materializado como sesión, o una ocurrencia futura de un
horario planificado sin sesión todavía), con motivo, quién y cuándo — mismo
patrón que `historial_reasignaciones` (tabla de eventos, no se infiere del
estado actual).

**Estructura:** `id uuid PK`, `sesion_id` (FK `sesiones`, `CASCADE`, nulo si
la cancelación fue de una ocurrencia sin materializar), `horario_recurrente_id`
(FK `SET NULL`), `fecha_ocurrencia date` (nulo salvo para el caso sin
sesión), `equipo_id` / `cancha_id` (FK `SET NULL`), `accion text NOT NULL`
(check: `cancelada`|`deshecha`), `motivo text` (check condicionado: si
`accion = 'cancelada'`, uno de los 6 motivos de cancelación; si
`accion = 'deshecha'`, uno de los 2 motivos de deshacer —
`ya_no_aplica_motivo` | `cancelado_por_error`, obligatorio desde la
ampliación de issue #4; antes de esa ampliación quedaba nulo en las filas
`deshecha`), `actor_id` (FK `perfiles`, `SET NULL`), `fecha_hora timestamptz
NOT NULL DEFAULT now()`.

**RLS:** `Solo admin ve el historial de cancelaciones` (SELECT,
`es_admin()`). Sin policy de escritura — se inserta únicamente desde
`cancelar_entrenamiento()`, `deshacer_cancelacion_entrenamiento()`,
`cancelar_ocurrencia_horario()` y `deshacer_cancelacion_ocurrencia()`
(todas `SECURITY DEFINER`).

**Archivos que la usan:** ninguna pantalla del admin la consulta todavía
(igual que `historial_balones`, es de solo escritura desde la aplicación
actual — pendiente una pantalla de auditoría si se necesita en el futuro).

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
`pabellon_id` (FK `SET NULL`), `cancha_id` (FK `SET NULL`),
`resuelta_en timestamptz` (nulo mientras está abierta), `resuelta_por` (FK
`perfiles`, `SET NULL` — nulo si el cierre fue automático, el admin que la
marcó resuelta a mano si no). Checks: `incidencia_max_un_origen` (no puede
tener sesión Y partido a la vez), `incidencia_tiene_ubicacion` (debe tener
sesión, partido, o pabellón).

**RLS:**
- `Cualquier autenticado puede reportar una incidencia` (INSERT):
  `auth.role() = 'authenticated' AND reportado_por = auth.uid() AND
  puede_reportar_incidencia(sesion_id, partido_id)` — corregido en la deuda
  técnica #48 (antes solo exigía autenticación, sin comprobar pertenencia
  de `sesion_id`/`partido_id` ni que `reportado_por` fuera quien reporta de
  verdad). `puede_reportar_incidencia()` reutiliza el mismo criterio que
  `cancelar_entrenamiento()` y funciones similares (admin, entrenador
  asignado/real de la sesión, o principal/secundario del equipo de la
  sesión/partido); si no hay `sesion_id` ni `partido_id` (incidencia
  general de pabellón/cancha), no hay propietario natural que restringir y
  permite a cualquier autenticado.
- `Ver incidencias propias o todas si admin` (SELECT):
  `reportado_por = auth.uid() OR es_admin()`.
- `Solo admin actualiza o resuelve incidencias` (UPDATE): `es_admin()`.
- No hay policy de DELETE → nadie puede borrar incidencias vía API con RLS
  (solo `service_role` la saltaría).

**Triggers:**
- `al_cambiar_estado_incidencia` (BEFORE UPDATE, solo si `estado` cambia) →
  `registrar_resolucion_incidencia()`. Cuando `estado` pasa a `resuelta`,
  fija `resuelta_en = now()` y decide `resuelta_por` según
  `app.origen_incidencia` (mismo patrón que `app.origen_cambio` en
  `historial_balones`): si vale `'automatico'` (lo fijan
  `cancelar_entrenamiento()`, `borrar_horario_recurrente()` y
  `borrar_entrenamiento_puntual()` antes de resolver incidencias como
  efecto colateral), `resuelta_por` queda `null`; en cualquier otro caso
  (el botón "Marcar resuelta" de `/admin/incidencias`, que no toca esa
  variable) se atribuye a `auth.uid()`. Si `estado` vuelve a `abierta`
  (reabrir), limpia ambos campos.

**Archivos que la usan:** `entrenador/incidencia/nueva/FormularioIncidencia.tsx`
(alta + subida a Storage), `admin/incidencias/*` (listado, filtros,
resolución manual — el botón "Marcar resuelta"/"Reabrir" solo hace
`.update({ estado })`, `resuelta_en`/`resuelta_por` los rellena el trigger;
`FilaIncidencia.tsx` muestra ambas fechas y, si está resuelta, "automático"
o "Nombre (admin)"), `lib/notificarIncidencia.ts` (lectura para el email —
`notificarIncidencia()` desde `app/api/notificar-incidencia` y
`lib/generarSesiones.ts`; `notificarConflictoResuelto()` desde
`app/api/notificar-conflicto-resuelto`), `crear_entrenamiento_puntual()` y
el trigger `al_generar_sesion_recurrente_comprobar_conflicto` (insertan
incidencias de tipo `conflicto_horario` al detectar un solapamiento),
`cancelar_entrenamiento()`, `borrar_horario_recurrente()` y
`borrar_entrenamiento_puntual()` (las resuelven automáticamente,
`estado = 'resuelta'`, cuando el solapamiento deja de existir — vía el
helper `sesion_sigue_en_conflicto()`). Al borrar una sesión puntual, su
propia incidencia `conflicto_horario` abierta (si la tiene) se resuelve y
se desvincula (`sesion_id = null`, reasociada a `pabellon_id`/`cancha_id`)
**antes** de borrar la fila, precisamente para que no caiga en la cascada
sin resolverse; el resto de incidencias de esa sesión (de otro tipo) sí
desaparecen en cascada (`ON DELETE CASCADE` desde `sesiones`), sin
resolverse.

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
escritura" desde la aplicación actual. Sus filas desaparecen en cascada si
se borra la sesión a la que pertenecen (`borrar_entrenamiento_puntual()`).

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
ranking de quién cede más). Sus filas desaparecen en cascada si se borra la
sesión a la que pertenecen (`borrar_entrenamiento_puntual()`).

---

## `historial_intentos_acceso_bloqueado`

**Propósito:** auditoría de cada intento de acceso bloqueado por tratarse de
un perfil `activo = false` (issue #8) — login con contraseña correcta, o
solicitud de recuperación de contraseña. No cubre el email que no
corresponde a ningún perfil (ese caso no cambia de comportamiento ni se
registra) ni el corte de sesión a mitad de uso que hace `proxy.ts` (no
pedido por los criterios de aceptación de la historia).

**Estructura:** `id uuid PK`, `email text NOT NULL`, `perfil_id` (FK
`perfiles`, `ON DELETE SET NULL` — mismo criterio que `historial_reasignaciones`),
`tipo text NOT NULL` (check: `login`|`recuperacion_contrasena`),
`fecha_hora timestamptz NOT NULL DEFAULT now()`.

**RLS:** `Solo admin ve el historial de intentos de acceso bloqueado`
(SELECT, `es_admin()`). Sin policy de escritura para el cliente — a
diferencia del resto de tablas de histórico del esquema (que se escriben
desde una función `SECURITY DEFINER`), esta se escribe únicamente desde dos
rutas API de servidor con `SUPABASE_SERVICE_ROLE_KEY`
(`app/api/auth/comprobar-acceso`, `app/api/auth/registrar-intento-login-bloqueado`)
— decisión explícita de Oiane en el issue #8, para no acoplar esta
comprobación a una función SQL nueva de cara a una futura reducción de la
dependencia de RLS/Postgres.

**Archivos que la usan:** ninguna pantalla del admin la consulta todavía
(mismo patrón "de solo escritura desde la aplicación" que `historial_balones`
— se consulta directamente en Supabase, fuera de alcance de esta historia).
Se escribe desde `app/api/auth/comprobar-acceso/route.ts` (tipo
`recuperacion_contrasena`, llamado por `app/recuperar-contrasena/page.tsx`
antes de disparar `resetPasswordForEmail`) y desde
`app/api/auth/registrar-intento-login-bloqueado/route.ts` (tipo `login`,
llamado por `app/login/page.tsx` justo tras detectar `activo = false` en el
propio perfil, antes de cerrar la sesión).

---

## Funciones

Todas concedidas (`GRANT`) a `anon`, `authenticated` y `service_role` por
defecto de Supabase; la seguridad real la da la lógica interna
(`auth.uid()`, `es_admin()`), no el `GRANT`.

- **`es_admin()`** — `SQL STABLE SECURITY DEFINER`, `SET "search_path" TO
  'public'` (fijado en la deuda técnica #47 — antes era la única función
  `SECURITY DEFINER` del esquema sin esa cláusula). Comprueba si
  `auth.uid()` tiene `rol='admin'` en `perfiles`. Es la base de casi todas
  las policies.
- **`entrenadores_activos()`** — `SQL STABLE SECURITY DEFINER`, `SET
  "search_path" TO 'public'`. Devuelve solo `id` y `nombre` de los
  `perfiles` con `rol='entrenador' AND activo=true`, ordenados por
  nombre. Añadida en la deuda técnica #49 para sustituir el acceso
  directo a `perfiles` desde sesiones no admin (p. ej.
  `app/entrenador/sesion/[id]/page.tsx`, selector de reasignación), que
  hasta entonces dependía de una policy de fila que no podía impedir
  pedir también la columna `email` — mismo patrón que
  `cuadrante_entrenamientos_puntuales()`.
- **`nombres_perfiles(p_ids)`** — `SQL STABLE SECURITY DEFINER`, `SET
  "search_path" TO 'public'`. Mismo patrón que `entrenadores_activos()`
  (expone solo `id` y `nombre`, nunca `email`) pero por lista explícita de
  ids en vez de "todos los entrenadores activos" — necesaria para poder
  resolver el nombre de un entrenador aunque esté desactivado. Corrige un
  bug detectado por el usuario al probar la corrección del #71: en
  `app/entrenador/cuadrante`, el nombre del entrenador principal de cada
  equipo se pedía con un `join` embebido directo a `perfiles`
  (`perfiles!equipos_entrenador_principal_id_fkey`), sujeto a la policy de
  SELECT de esa tabla (`id = auth.uid() OR es_admin()`) — así que
  devolvía `null` ("Sin asignar") para cualquier entrenador que no fuera
  precisamente el principal del equipo que estaba mirando (no solo tras
  una reasignación: le pasaba a cualquiera con cualquier equipo ajeno).
  Ampliado su uso, ya en la misma revisión del issue #71, a resolver de una
  sola llamada todos los nombres de entrenador que puedan hacer falta en un
  cuadrante (principal y secundario del equipo, habitual del horario, real
  de la sesión o del puntual) — usada desde
  `app/entrenador/cuadrante/page.tsx` y, por consistencia de cálculo de rol
  con la vista de entrenador (aunque ahí no haría falta por RLS, admin ya
  tiene acceso completo), también desde `app/admin/cuadrante/page.tsx`.
- **`balones_disponibles_cancha(cancha_id, tipo_balon)`** — calcula
  balones asignados menos perdidos en sesiones/partidos de ese tipo. Única
  versión vigente desde la deuda técnica #43 (antes coexistía con una
  versión sin `tipo_balon`, retirada por no usarse — ver `docs/TODO.md`).
- **`sesion_sigue_en_conflicto(p_sesion_id)`** — `PLPGSQL STABLE SECURITY
  DEFINER`. Helper compartido: responde si una sesión concreta sigue
  solapándose con **cualquier otra sesión activa O con algún
  `horarios_recurrentes` vigente sin materializar ese día** (la misma
  comprobación de dos fuentes que usan `comprobar_conflicto_horario()` /
  `crear_entrenamiento_puntual()` al detectar un conflicto nuevo, pero
  aplicada hacia atrás sobre una sesión que ya existe). La usan
  `cancelar_entrenamiento()` y `borrar_horario_recurrente()` para decidir si
  un aviso ya se puede resolver. Desde el fix del bug #10, el contraste
  contra `horarios_recurrentes` no se limita al `dia_semana` de la sesión:
  también comprueba las ocurrencias de ayer y de mañana (relativas a la
  fecha local de la sesión), para no dejar pasar sin detectar el
  solapamiento de un horario que cruza la medianoche (ver
  `comprobar_conflicto_horario()` más abajo para el detalle del mecanismo).
- **`cancelar_entrenamiento(p_sesion_id, p_motivo)`** — `PLPGSQL SECURITY
  DEFINER`. Sustituye al `UPDATE` directo que hacía `PantallaSesion.tsx`
  para cancelar un entrenamiento (issue #4 amplió esta función, que ya
  existía con un solo parámetro). Comprueba permiso — `es_admin()`, ser
  `entrenador_real_id`/`entrenador_asignado_id`, o ser el entrenador
  principal/secundario del equipo de la sesión (aunque ahora mismo no la
  lleve) —, rechaza cancelar una sesión `finalizada`, pone `estado =
  'cancelada'`, guarda `p_motivo` en `motivo_cancelacion` y limpia el
  `conflicto_aviso` propio; inserta el evento en `historial_cancelaciones`
  (`accion = 'cancelada'`); marca `app.origen_incidencia = 'automatico'`
  (lo lee el trigger `al_cambiar_estado_incidencia` para no atribuir estas
  resoluciones al que canceló, como si las hubiera resuelto a mano desde
  `/admin/incidencias`); resuelve (`estado = 'resuelta'`) sus propias
  incidencias de `conflicto_horario` abiertas; y revisa el resto de
  sesiones activas de la misma cancha con `conflicto_aviso` no nulo,
  resolviéndolas (aviso + incidencias) para las que
  `sesion_sigue_en_conflicto()` ya devuelve `false`. Devuelve (`RETURNS
  TABLE`) los `id` de todas las incidencias resueltas, para que el cliente
  dispare un email de "conflicto resuelto" por cada una
  (`lib/notificarIncidencia.ts` → `notificarConflictoResuelto`) — y,
  aparte, el cliente siempre dispara `notificarHuecoLiberado()` (a todos
  los entrenadores activos salvo quien cancela). Desde el bug #105, la
  comprobación de permiso envuelve `entrenador_real_id = auth.uid()` y
  `entrenador_asignado_id = auth.uid()` en `coalesce(..., false)`: antes,
  con una sesión sin tomar todavía (ambas columnas `NULL`) y un llamante que
  tampoco era principal/secundario del equipo, el `OR` completo evaluaba
  `NULL` en vez de `false` y el `IF NOT (...)` no bloqueaba — dejaba
  cancelar a cualquier entrenador autenticado sin relación con el equipo.
- **`deshacer_cancelacion_entrenamiento(p_sesion_id, p_motivo)`** —
  `PLPGSQL SECURITY DEFINER` (nueva en issue #4; amplió a un segundo
  parámetro obligatorio, `p_motivo`, en una ampliación posterior de la misma
  historia). Mismo permiso que `cancelar_entrenamiento()`. Exige `estado =
  'cancelada'` y que `sesion_sigue_en_conflicto()` devuelva `false` (nadie ha
  ocupado ya el hueco); si no, rechaza la operación. Revierte `estado =
  'pendiente'`, limpia `motivo_cancelacion` e inserta el evento en
  `historial_cancelaciones` (`accion = 'deshecha'`, con `p_motivo` — uno de
  `ya_no_aplica_motivo` | `cancelado_por_error`). El cliente, tras deshacer
  con éxito, dispara `notificarHuecoOcupado()` (a todos los entrenadores
  activos salvo quien deshace) — contrapartida de `notificarHuecoLiberado()`.
  Mismo fix del bug #105 que `cancelar_entrenamiento()`: las comparaciones
  de `entrenador_real_id`/`entrenador_asignado_id` con `auth.uid()` van
  envueltas en `coalesce(..., false)`.
- **`cancelar_ocurrencia_horario(p_horario_id, p_fecha, p_motivo)`** /
  **`deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha, p_motivo)`** —
  `PLPGSQL SECURITY DEFINER` (nuevas, issue #4; ampliadas en dos rondas
  posteriores de la misma historia). Cancelan/deshacen una ocurrencia
  FUTURA de un horario planificado que todavía no tiene sesión generada,
  sin crear ninguna fila de `sesiones` — insertan/borran en
  `horarios_ocurrencias_canceladas` (ver esa tabla) y registran el evento en
  `historial_cancelaciones`. Permiso: `es_admin()`, entrenador
  principal/secundario del equipo del horario, o
  `horarios_recurrentes.entrenador_habitual_id = auth.uid()` (issue #80 —
  antes no contemplaban que la ocurrencia puede llevarla un tercero
  distinto del principal/secundario oficial del equipo, "Entrenador
  temporal" según `lib/rolEntrenador.ts`; mismo criterio combinado que ya
  usan `cancelar_entrenamiento()`/`deshacer_cancelacion_entrenamiento()`
  para `entrenador_real_id`/`entrenador_asignado_id` de una sesión ya
  materializada). `cancelar_ocurrencia_horario`
  rechaza la llamada si ya existe una sesión generada para esa fecha (hay
  que cancelarla con `cancelar_entrenamiento()` en su lugar).
  `deshacer_cancelacion_ocurrencia` exige `p_motivo` (igual que
  `deshacer_cancelacion_entrenamiento`) y, desde la última ampliación,
  también comprueba que nadie haya ocupado ya el hueco antes de borrar el
  override: reutiliza `comprobar_conflicto_horario(cancha_id, fecha_hora,
  duracion)` con la fecha/hora que tendría la ocurrencia si se reactivara
  (como el propio override sigue existiendo en ese momento,
  `comprobar_conflicto_horario()` ya se excluye a sí mismo — ver esa
  función); si devuelve algún solapamiento, rechaza la operación con el
  mismo mensaje que la versión de sesión materializada. El cliente, tras
  deshacer con éxito, dispara `notificarHuecoOcupado()` igual que
  `deshacer_cancelacion_entrenamiento()`. Expuesta desde
  `app/entrenador/cuadrante` vía `BotonDeshacerCuadrante.tsx`. Mismo fix del
  bug #105: `entrenador_habitual_id = auth.uid()` va envuelto en
  `coalesce(..., false)` en ambas funciones — antes, una ocurrencia sin
  `entrenador_habitual_id` asignado y un llamante que no era
  principal/secundario del equipo colaba la operación igual, por el mismo
  motivo que en `cancelar_entrenamiento()`.
- **`borrar_entrenamiento_puntual(p_sesion_id)`** — `PLPGSQL SECURITY
  DEFINER`. Sustituye a un `.delete()` directo sobre `sesiones` para el
  borrado de entrenamientos puntuales por el admin (`admin/equipos/[id]` y
  `admin/cuadrante`). Comprueba `es_admin()`, rechaza la operación si la
  sesión no es puntual (`horario_recurrente_id IS NOT NULL`). Marca
  `app.origen_incidencia = 'automatico'` (mismo mecanismo que en
  `cancelar_entrenamiento()`) antes de tocar `incidencias`. Si la sesión
  tiene su propia incidencia `conflicto_horario` abierta, la resuelve
  primero — `estado = 'resuelta'`, `sesion_id = null`, reasociada a la
  cancha/pabellón como incidencia general — **antes** de borrar la sesión,
  para que sobreviva al `ON DELETE CASCADE` de `incidencias.sesion_id` y el
  cliente pueda leerla y disparar el email de "conflicto resuelto" (si no
  se hiciera en este orden, la incidencia se borraría físicamente junto con
  la sesión sin pasar nunca por `resuelta`). Como al desvincularla se
  pierde el `equipo_id` (solo derivable por join desde `sesiones`, que ya
  no existirá), captura el equipo/pabellón/cancha ANTES de borrar y los
  guarda como texto en la propia `descripcion` de la incidencia ya
  resuelta — mismo contexto que se veía mientras estaba abierta. El resto
  de `incidencias` de la sesión, `historial_balones` e
  `historial_reasignaciones` sí caen en cascada sin dejar rastro. Después
  revisa, igual que
  `borrar_horario_recurrente()`, el resto de sesiones activas de la misma
  cancha con `conflicto_aviso` no nulo, resolviendo (vía
  `sesion_sigue_en_conflicto()`) las que ya no tengan con qué solaparse.
  Devuelve los `id` de todas las incidencias resueltas (la propia y las de
  otras sesiones). La UI muestra un aviso de confirmación reforzado si la
  sesión ya tiene `balones_perdidos > 0` o incidencias abiertas, porque ese
  historial (salvo el conflicto, ya cubierto) se pierde al borrar (a
  diferencia de cancelar, que conserva la fila).
- **`borrar_horario_recurrente(p_horario_id)`** — `PLPGSQL SECURITY
  DEFINER`. Sustituye al `.delete()` directo que hacían
  `FilaHorarioEquipo.tsx` y `FilaHorario.tsx`. Comprueba `es_admin()`, borra
  el horario (las sesiones ya generadas quedan con `horario_recurrente_id =
  null` por el `ON DELETE SET NULL` de la FK, no se borran); marca
  `app.origen_incidencia = 'automatico'` antes de tocar `incidencias`; y
  revisa todas las sesiones activas de esa cancha con `conflicto_aviso` no nulo,
  resolviendo (mismo mecanismo que `cancelar_entrenamiento()`, vía
  `sesion_sigue_en_conflicto()`) las que ya no tengan con qué solaparse —
  cubre el caso de una sesión cuyo único conflicto era contra este horario
  en concreto, sin que llegara a materializarse nunca una sesión suya.
  También devuelve los `id` de las incidencias resueltas.
- **`comprobar_conflicto_horario(cancha_id, fecha_hora, duracion_minutos)`**
  — devuelve las sesiones y horarios recurrentes que se solapan en esa
  cancha. Única versión vigente desde la deuda técnica #43 (antes coexistía
  con una versión con margen fijo de 90 min, retirada por no usarse — ver
  `docs/TODO.md`). Desde el fix del bug
  "sesiones puntuales superpuestas", la versión activa (3 parámetros)
  consulta tanto `sesiones` como `horarios_recurrentes` — antes solo miraba
  `sesiones`, así que un horario recurrente vigente cuya sesión de ese día
  todavía no se había generado (generación perezosa, ver
  `lib/generarSesiones.ts`) era invisible para este chequeo. De camino se
  corrigió un bug relacionado: la comprobación de "¿este horario recurrente
  ya tiene sesión generada para este día?" no excluía las sesiones
  **canceladas** — una ocurrencia cancelada tapaba el horario frente al
  chequeo de conflicto, dejando pasar solapamientos reales sin detectar.
  También se corrigió un bug de zona horaria (detectado por el usuario en
  producción): el `hora_texto` que devuelve para las sesiones ya existentes
  usaba `to_char(timestamptz, 'HH24:MI')` sin convertir a Madrid — Postgres
  formatea con el huso horario de la sesión (UTC en Supabase), así que con
  el horario de verano activo una sesión de las 20:40 se mostraba como
  "18:40" en el aviso de conflicto. Corregido con `at time zone
  'Europe/Madrid'` antes de formatear (también en `crear_entrenamiento_puntual()`,
  para el texto del `conflicto_aviso`, y en `lib/notificarIncidencia.ts`,
  para la fecha que aparece en los emails). Desde issue #4, también excluye
  del cálculo cualquier ocurrencia de `horarios_recurrentes` con una fila en
  `horarios_ocurrencias_canceladas` para esa fecha — un hueco cancelado no
  puede generar un aviso de conflicto. Desde el fix del bug #10 (entrenamientos
  que cruzan la medianoche), el contraste contra `horarios_recurrentes` ya no
  se limita al `dia_semana` de `p_fecha_hora`: antes, un horario "lunes
  23:30–00:30" era invisible para el chequeo de un entrenamiento del martes
  de madrugada, porque solo se comparaba contra horarios con
  `dia_semana` = martes (falso negativo). Ahora se comprueban las
  ocurrencias de ayer, hoy y mañana (relativas a la fecha local de
  `p_fecha_hora`) — cubre tanto un horario tardío del día anterior que
  todavía no ha terminado como uno tempranero del día siguiente que empieza
  antes de que termine un horario tardío de hoy. Mismo mecanismo aplicado en
  `crear_entrenamiento_puntual()` y `sesion_sigue_en_conflicto()`. Script:
  `supabase/conflicto_horario_medianoche.sql`.
- **`comprobar_conflicto_al_generar_sesion()`** — función de trigger nueva
  (ver trigger homónimo en `sesiones`), complemento simétrico de lo
  anterior: comprueba conflictos en el momento en que una sesión recurrente
  se materializa, no solo al crear un puntual. Desde issue #4, no hace nada
  si la sesión nace ya `cancelada` (ocurrencia de hoy con una cancelación
  previa vía `horarios_ocurrencias_canceladas`) — no tiene sentido avisar de
  un conflicto contra un entrenamiento que no va a darse.
- **`crear_entrenamiento_puntual(equipo_id, cancha_id, fecha_hora, balones_recibidos, duracion_minutos, tipo_balon)`**
  — `PLPGSQL SECURITY DEFINER`. Inserta
  la sesión puntual con `auth.uid()` como entrenador asignado y real, detecta
  conflictos (contra `sesiones` y, desde el fix, también contra
  `horarios_recurrentes` no materializados, excluyendo desde issue #4 las
  ocurrencias con una cancelación en `horarios_ocurrencias_canceladas`) y,
  si los hay, marca `conflicto_aviso` tanto en las sesiones afectadas como en
  la propia sesión recién creada (antes solo se marcaban las preexistentes,
  dejando a quien creaba el puntual sin ningún aviso en su propia pantalla),
  y crea una `incidencia` de tipo `conflicto_horario`. Única versión vigente
  desde la deuda técnica #43 (antes coexistía con dos versiones más cortas —
  sin duración, y con duración pero sin tipo de balón —, retiradas por no
  usarse; la app siempre llamó a la más completa). El aviso sigue siendo
  "blando": nunca
  bloquea la creación, por diseño (ver `docs/PROJECT_HISTORY.md`). Desde el
  fix del bug #10, el contraste contra `horarios_recurrentes` no
  materializados usa el mismo mecanismo de ocurrencias de ayer/hoy/mañana
  que `comprobar_conflicto_horario()`, en vez de comparar solo contra el
  `dia_semana` de `p_fecha_hora`. Tras la
  llamada RPC, `app/entrenador/puntual/page.tsx` comprueba si se creó esa
  incidencia y, si es así, llama a `/api/notificar-incidencia` para avisar
  por email al admin — la propia función SQL no envía el correo, solo
  dispara los datos.
- **`cuadrante_entrenamientos_puntuales(desde, hasta)`** — `SQL STABLE
  SECURITY DEFINER`. Expone solo los campos no sensibles de las sesiones
  puntuales de todo el club (nombre de equipo, liga, categoría, entrenador
  principal, pabellón/cancha), para que cualquier entrenador vea el cuadrante
  completo sin acceso directo a `sesiones` (que sí tiene balones e
  incidencias). Desde issue #4 también expone `estado`,
  `motivo_cancelacion`, `equipo_entrenador_principal_id` y
  `equipo_entrenador_secundario_id` — necesarios para que
  `app/entrenador/cuadrante` sepa a quién mostrarle el botón "Cancelar"
  (desactivado si la sesión ya está `finalizada`) y para mostrar, en vez de
  ocultarlas, las sesiones puntuales ya `cancelada` con su motivo y botón
  "Deshacer" — el filtro `estado <> 'cancelada'` que tenía al principio se
  retiró en la misma ampliación que dejó de ocultar las ocurrencias
  canceladas de horarios planificados (ver `docs/CURRENT_STATE.md`). Desde
  la corrección del issue #71 también expone `entrenador_real_id` —
  necesario para que los cuadrantes (admin y entrenador) calculen el rol
  del entrenador que de verdad lleva ese puntual (principal/segundo/
  temporal, vía `lib/rolEntrenador.ts`) en vez de mostrar siempre al
  entrenador principal del equipo; `entrenador_principal_nombre` se
  mantiene por compatibilidad pero ninguna pantalla lo consume ya (ambos
  cuadrantes resuelven todos los nombres de una vez con
  `nombres_perfiles()`). Desde la corrección del issue #12 también expone
  `duracion_minutos` (de `sesiones`) — hasta entonces `/entrenador/cuadrante`
  no podía calcular ni la hora de fin ni la duración de un entrenamiento
  puntual, a diferencia de `/admin/cuadrante`, que lee `sesiones`
  directamente y ya tenía la columna disponible.
- **`estadisticas_entrenadores(desde, hasta[, tipo_liga])`** — `PLPGSQL
  SECURITY DEFINER`, exige `es_admin()` internamente. Calcula sesiones
  esperadas (desde `horarios_recurrentes`, sin filtrar `sesiones`),
  registradas (cualquier sesión existente en el rango, **incluidas las
  canceladas** — ver Inconsistencias), balones perdidos y reasignaciones,
  todo por entrenador.
- **`reasignar_sesion(sesion_id, nuevo_entrenador_id)`** — `PLPGSQL SECURITY
  DEFINER`. Rechaza explícitamente reasignar una sesión `cancelada` (issue
  #4 — antes lo permitía en silencio, sin cambiar el estado; "tomar el
  hueco" pasa a ser siempre crear un entrenamiento puntual nuevo, nunca
  reasignar la sesión cancelada). Comprueba que quien llama es admin, el
  asignado, el real, o el segundo entrenador del equipo; actualiza
  `entrenador_real_id` y, si la sesión no está finalizada, la vuelve a
  `pendiente` y resetea `balones_recibidos_confirmado`; registra el evento
  en `historial_reasignaciones`. Fix del bug #105: las comparaciones de
  `entrenador_asignado_id`/`entrenador_real_id` con `auth.uid()` van
  envueltas en `coalesce(..., false)` — antes, con ambas `NULL` y un
  llamante que tampoco era el segundo entrenador del equipo, el guard no
  bloqueaba.
- **`comprobar_reasignacion_sesion_planificada_hoy(p_horario_id,
  p_nuevo_entrenador_habitual_id)`** / **`sincronizar_entrenador_sesion_planificada_hoy(p_horario_id,
  p_deshacer_reasignacion)`** — `PLPGSQL SECURITY DEFINER`, ambas
  restringidas a `es_admin()` (bug #71, ampliadas en la feature #79). Causa
  original del bug #71: `asegurarSesionesDeHoy()` materializa la sesión de
  hoy con un `upsert` `ON CONFLICT ... DO NOTHING`; si esa sesión ya existía
  (el entrenador anterior ya había entrado a `/entrenador` antes de que el
  admin cambiara `entrenador_habitual_id`), el cambio nunca la alcanzaba —
  el entrenador nuevo no la veía, el antiguo la seguía viendo.
  `comprobar_reasignacion_sesion_planificada_hoy()` es de solo lectura y se
  llama **antes** de guardar el cambio de entrenador habitual — por eso
  recibe `p_nuevo_entrenador_habitual_id` como parámetro explícito en vez de
  leerlo de `horarios_recurrentes` (que en ese momento todavía tiene el
  valor antiguo): así el cliente puede ofrecer una opción real de
  "cancelar, no guardar nada" sin haber tocado ya la planificación
  (corrección tras probar en producción: la primera versión de esta feature
  llamaba a la RPC leyendo el valor de la tabla, lo que obligaba a guardar
  el horario antes de preguntar, y "cancelar" no podía deshacer ese guardado).
  Devuelve una fila (con el nombre de quien la lleva) si la sesión de hoy de
  ese horario ya fue reasignada manualmente (vía `reasignar_sesion()`) a
  alguien distinto tanto del entrenador asignado original como del
  candidato a nuevo entrenador habitual — el cliente usa el resultado para
  saber si hace falta preguntar. Si el candidato coincide con quien ya lleva
  la sesión de hoy (issue #79, caso A: no hay nada que decidir), la función
  no devuelve fila y el cliente guarda directamente sin preguntar.
  `sincronizar_entrenador_sesion_planificada_hoy()` se llama después de
  guardar `horarios_recurrentes`, y aplica el cambio: si no había
  reasignación manual, o si el nuevo entrenador habitual ya coincide con
  quien lleva la sesión (caso A), sincroniza siempre `entrenador_asignado_id`
  y `entrenador_real_id` con el nuevo `entrenador_habitual_id`, sin
  preguntar y sin tocar `historial_reasignaciones` (es una decisión
  administrativa sobre la planificación, no una reasignación voluntaria); si
  la sesión ya estaba reasignada a un tercero distinto (caso B), deja la
  sesión completamente intacta salvo que `p_deshacer_reasignacion = true`.
  Ambas funciones consideran la sesión de HOY solo mientras esté `pendiente`
  o `en_curso` y su `fecha_hora` de inicio no se haya alcanzado todavía —
  una sesión ya iniciada (en cualquier estado) o `cancelada` se deja tal
  cual, sin aviso ni cambio. Verificado con datos reales en el proyecto de
  Supabase (issue #79, criterio de verificación previa) que la versión
  original de ambas, restringida a `estado = 'pendiente'`, era ciega a una
  sesión ya reasignada y puesta `en_curso` — reproducía exactamente el
  síntoma reportado.
  `sincronizar_entrenador_sesion_planificada_hoy()` cambió además su tipo de
  retorno (de `void` a `TABLE`, recreada con `DROP FUNCTION` + `CREATE OR
  REPLACE`): cuando de verdad sustituye a un entrenador ya reasignado (caso
  B con "cambiar también esta sesión"), devuelve el contexto (equipo,
  pabellón, cancha, fecha/hora, id del entrenador saliente, nombre del
  nuevo) para que el cliente dispare el email a quien pierde la sesión de
  hoy (`lib/notificarIncidencia.ts` → `notificarCambioEntrenadorSesion()`,
  ruta `/api/notificar-cambio-entrenador-sesion`); en el caso A y en "solo
  futuros entrenamientos" no devuelve fila, y no se envía ningún email.
  En el cliente, el aviso al admin cuando hay conflicto (caso B) es un modal
  propio con tres botones visibles a la vez —
  `app/admin/horarios/ModalConflictoEntrenadorHabitual.tsx`, reutilizado
  desde la ficha de equipo—: "Cambiar también esta sesión", "Solo futuros
  entrenamientos" y "Cancelar" (no guarda nada, vuelve a la vista normal).
  El estado que decide cuándo mostrarlo vive en el hook
  `useDecisionCambioEntrenador()` (`lib/sincronizarEntrenadorHorario.ts`):
  `pedirDecision()` llama a la RPC y, si hay conflicto, deja pendiente una
  promesa que `decidir()` resuelve con el botón que pulse el admin. Una
  versión intermedia usó dos `confirm()` nativos encadenados en vez del
  modal — descartada tras probarla por ser demasiado trabajo y texto para
  una decisión tan simple. Llamadas desde
  `app/admin/horarios/FilaHorario.tsx` y
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx` alrededor de guardar un
  cambio de `entrenador_habitual_id`.
- **`actualizar_balones_automatico(sesion_id, valor)`** — `PLPGSQL SECURITY
  DEFINER`. Actualiza `balones_recibidos` marcando el origen como
  `automatico` (vía `set_config('app.origen_cambio', ...)`) para que el
  trigger de auditoría lo distinga de un cambio manual del entrenador.
  Comprueba `es_admin()`, o `entrenador_asignado_id`/`entrenador_real_id =
  auth.uid()`; desde el bug #105, ambas comparaciones van envueltas en
  `coalesce(..., false)` para que una sesión sin ninguna de las dos
  columnas asignada no deje pasar a cualquier entrenador autenticado.
- **`registrar_cambio_balones()`** — trigger function, inserta en
  `historial_balones` cuando cambian los campos de balones.
- **`registrar_resolucion_incidencia()`** — trigger function sobre
  `incidencias` (`al_cambiar_estado_incidencia`, `BEFORE UPDATE`). Cuando
  `estado` pasa a `resuelta`, fija `resuelta_en` y decide `resuelta_por`
  igual que `registrar_cambio_balones()` decide `origen` para
  `historial_balones` — vía una variable de sesión (`app.origen_incidencia`
  en vez de `app.origen_cambio`, para no mezclar los dos conceptos aunque
  el mecanismo sea el mismo).
- **`puede_reportar_incidencia(p_sesion_id, p_partido_id)`** — `PLPGSQL
  STABLE SECURITY DEFINER`. Nueva en la deuda técnica #48. Comprueba si
  quien llama tiene relación con la sesión o el partido indicado (admin,
  entrenador asignado/real de la sesión, entrenador del partido, o
  principal/secundario del equipo correspondiente); si ambos parámetros son
  `NULL` (incidencia general de pabellón/cancha), devuelve `true` siempre.
  Usada en la `WITH CHECK` de la policy de INSERT de `incidencias`. Fix del
  bug #105: las comparaciones de entrenador asignado/real/del partido con
  `auth.uid()` van envueltas en `coalesce(..., false)` — antes, si esas
  columnas eran `NULL`, la función podía devolver `NULL` en vez de `false`
  (efecto contrario al resto de funciones de este bug: aquí `if not
  puede_reportar_incidencia(...)` trataba el `NULL` como `false` y denegaba
  de más, en vez de conceder de más).
- **`gestionar_nuevo_usuario()`** — `PLPGSQL SECURITY DEFINER`. Inserta un
  `perfiles` a partir de un nuevo `auth.users`. Disparada por el trigger
  `al_crear_usuario` (`AFTER INSERT ON auth.users FOR EACH ROW`), confirmado
  por consulta directa a `pg_trigger` (issue #46) y añadido a `schema.sql`.
  El trigger vive en el esquema `auth`, no en `public`, por lo que no
  aparecía en un volcado limitado a `public`.

---

## Riesgos de seguridad detectados en las Policies

1. ~~**UPDATE de `sesiones` sin restricción de columnas.**~~ — corregido
   (deuda técnica #50): la policy `Solo quien lleva la sesión ahora mismo
   puede editarla` seguía sin poder restringir columnas por sí sola (RLS no
   compara OLD/NEW), pero el `GRANT UPDATE` de la tabla para
   `anon`/`authenticated` está acotado ahora a nivel de columna a las que la
   aplicación realmente escribe por `.update()` directo (balones, nota de
   horario, estado). El resto de columnas (`equipo_id`, `cancha_id`,
   `fecha_hora`, `entrenador_asignado_id`, `motivo_cancelacion`, etc.) ya no
   son alcanzables por `.update()` directo del cliente, solo vía las RPC
   `SECURITY DEFINER` correspondientes. Alcance mínimo deliberado: `estado`
   queda dentro de las columnas permitidas porque las transiciones
   `pendiente→en_curso` y `→finalizada` no tienen hoy una RPC propia (a
   diferencia de cancelar/deshacer/reasignar, que sí la tienen y no se ven
   afectadas por este cambio); riesgo residual menor, ver `docs/TODO.md`.
2. **INSERT de `sesiones` no valida `entrenador_real_id`.** La policy de
   INSERT solo exige `entrenador_asignado_id = auth.uid()`; un entrenador
   podría, en teoría, insertar una fila con `entrenador_real_id` apuntando a
   otra persona. La aplicación nunca hace esto (usa siempre `auth.uid()` en
   ambos campos), pero no está impedido por RLS.
3. ~~**INSERT de `incidencias` no comprueba pertenencia.**~~ — corregido
   (deuda técnica #48): la policy de INSERT ahora exige
   `reportado_por = auth.uid()` y `puede_reportar_incidencia(sesion_id,
   partido_id)`, que valida que quien reporta tenga relación real con la
   sesión o el partido indicado (o sea admin).
4. ~~**Exposición de email de entrenadores.**~~ — corregido (deuda técnica
   #49): la policy `Ver entrenadores activos para poder reasignar` daba a
   cualquier autenticado SELECT sobre `nombre` y `email` de todos los
   entrenadores activos del club, sin ninguna restricción de columnas (RLS
   no las tiene) más allá de lo que el cliente decidiera pedir con
   `.select()`. Retirada; el selector de reasignación pasa a usar la
   función `entrenadores_activos()`, que solo expone `id` y `nombre`.

## Inconsistencias detectadas entre código/esquema y `PROJECT_HISTORY.md`

- El backlog heredado pide "excluir entrenamientos cancelados del cálculo de
  sesión esperada sin registrar". En el código actual de
  `estadisticas_entrenadores()`, `sesiones_filtradas` **no** filtra por
  `estado`, así que una sesión cancelada sigue contando como "registrada"
  (tiene una fila) y por tanto no penaliza el cumplimiento. El problema tal y
  como está descrito en el histórico no se reproduce leyendo el SQL actual —
  recomendable confirmarlo con datos reales antes de priorizar un cambio.
