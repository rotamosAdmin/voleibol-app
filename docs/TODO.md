# Backlog

> Solo tareas pendientes — nada implementado o corregido aparece aquí
> (ver `docs/PROJECT_HISTORY.md` para la visión de producto, y el
> historial de commits/PRs de GitHub para el detalle técnico de cada
> issue ya cerrada). La versión completa de este documento anterior a
> la reestructuración de la techdebt #129 — con la crónica íntegra de
> cada bug y deuda técnica ya cerrados — queda conservada en
> `docs/historico/TODO.md` (ignorado por git, solo local).

## Prioridad alta

- **Construir la interfaz de partidos.**
  Descripción: la tabla `partidos` existe con RLS y `tipo_balon` ya
  preparado, pero no hay ninguna pantalla de alta/edición/listado. Es la
  única funcionalidad del MVP original completamente sin construir.
  Archivos afectados: nuevo `app/admin/partidos/*`, posiblemente
  `app/entrenador/partido/*`; reutiliza patrones de `sesiones` (contadores
  de balones, incidencias) y las RPC `balones_disponibles_cancha`.
  Dificultad: 4/5. Impacto: alto (cierra el alcance original del MVP).

- **Confirmar el despliegue en producción.**
  Descripción: no se encuentra `vercel.json` ni ninguna referencia de
  despliegue en el repositorio (la issue #66 añadió CI de tests,
  `.github/workflows/tests.yml`, pero no despliega nada). No se puede
  verificar desde aquí si la app está publicada. Si no lo está, es el único
  paso que falta para que sea usable fuera de desarrollo local.
  Archivos afectados: ninguno en el repo — configuración externa (variables
  de entorno en el proveedor de hosting, apuntando al mismo proyecto de
  Supabase que `.env.local`).
  Dificultad: 2/5. Impacto: alto.

## Prioridad media

- **Crear RPC para las transiciones de `estado` pendiente→en_curso y
  →finalizada, y retirar `estado` del `GRANT UPDATE` de columnas de `sesiones`.**
  Descripción: la deuda técnica #50 acotó el `UPDATE` directo de `sesiones`
  (para `anon`/`authenticated`) a nivel de columna, pero dejó `estado` dentro
  de las columnas permitidas porque esas dos transiciones (abrir sesión,
  finalizar entrenamiento) no tenían RPC propia — a diferencia de
  cancelar/deshacer/reasignar, que sí la tienen. Riesgo residual menor: un
  `entrenador_real_id` podría en teoría poner `estado` en un valor inesperado
  sin pasar por `cancelar_entrenamiento()` (sin motivo ni histórico). Cerrarlo
  del todo requiere dos RPC `SECURITY DEFINER` nuevas (mismo patrón que las
  existentes) y migrar los 3 puntos que hoy hacen `.update({estado})` directo.
  Archivos afectados: `docs/schema.sql` (nuevas RPC + `GRANT UPDATE` sin
  `estado`), `app/entrenador/sesion/[id]/page.tsx`,
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`.
  Dificultad: 3/5. Impacto: bajo (refuerzo defensivo adicional, no hay
  explotación conocida desde la UI actual).

- **Separar "gestor de material" de "gestor de entrenamientos".**
  Descripción: hoy el rol `admin` concentra todo el control. Si estas
  responsabilidades acaban en manos distintas, hará falta un segundo rol con
  permisos más acotados.
  Archivos afectados: `perfiles.rol` (nuevo valor de check), la mayoría de
  las policies de `docs/schema.sql`, `admin/layout.tsx`.
  Dificultad: 4/5. Impacto: medio (no bloquea nada hoy).

- **Notificación por Telegram al gestor de material.**
  Descripción: alternativa más inmediata que el email. No hay ninguna
  integración de Telegram en el código actual.
  Archivos afectados: `app/api/notificar-incidencia/route.ts` (añadir envío),
  nueva variable de entorno para el token del bot y el `chat_id`.
  Dificultad: 2/5. Impacto: medio.

- **Aviso proactivo de sesiones no registradas.**
  Descripción: no hay ningún job/cron ni ruta que revise sesiones sin
  registrar y avise por email o Telegram — depende hoy de que el admin entre
  a mirar `/admin/estadisticas`.
  Archivos afectados: nueva ruta API + tarea programada (el proyecto no
  tiene ningún mecanismo de cron configurado en el repo).
  Dificultad: 3/5. Impacto: medio.

- **Emails con remitente propio del club.**
  Descripción: el envío de incidencias sigue usando Gmail SMTP personal
  (`smtp.gmail.com` hardcodeado en `app/api/notificar-incidencia/route.ts`),
  no un dominio propio del club.
  Archivos afectados: `app/api/notificar-incidencia/route.ts`. Depende de que
  el club consiga un dominio propio (restricción externa, no técnica).
  Dificultad: 2/5. Impacto: bajo/medio (cosmético, no funcional).

## Prioridad baja

- **Que una ocurrencia cancelada solo se vea, en el cuadrante del
  entrenador, para quien la canceló (no para todos).**
  Descripción: desde la corrección de "deshacer desde el propio cuadrante",
  cualquier entrenador con permiso sobre el equipo (principal o secundario)
  ve la etiqueta "Cancelado" y el botón "Deshacer"/"Hueco ocupado" de una
  ocurrencia cancelada, no solo quien la canceló. El usuario pidió
  explícitamente dejarlo así por ahora y anotar como mejora futura que solo
  la vea (o pueda deshacerla) quien la canceló.
  Archivos afectados: `app/entrenador/cuadrante/page.tsx` (tendría que
  filtrar por `actor_id` de la última fila `cancelada` en
  `historial_cancelaciones` para esa sesión/ocurrencia, o guardar
  `cancelado_por` directamente en `sesiones`/`horarios_ocurrencias_canceladas`
  para no depender de una consulta extra al histórico).
  Dificultad: 2/5. Impacto: bajo (cosmético/de alcance, no hay ningún fallo
  de seguridad: el permiso para deshacer lo sigue exigiendo la RPC).

- **Automatizar "tomar el hueco" desde un enlace en el email de cancelación.**
  Descripción: hoy `notificarHuecoLiberado()` es puramente informativo — quien
  quiera aprovechar un hueco liberado tiene que crear su propio entrenamiento
  puntual a mano desde la app. Se planteó (feature #4) un enlace en el propio
  email que creara el puntual automáticamente, y se descartó explícitamente
  por el usuario para esta primera versión: con dos entrenadores pulsando el
  enlace casi a la vez, ambos podrían "reclamar" el mismo hueco sin que
  ninguno lo detectara — el flujo completamente manual evita esa condición de
  carrera sin necesitar ningún candado nuevo en `sesiones`.
  Archivos afectados: `lib/notificarIncidencia.ts` (`notificarHuecoLiberado`),
  `app/api/notificar-hueco-liberado/route.ts`, probablemente una nueva ruta
  que reutilice `crear_entrenamiento_puntual()` tras verificar el hueco.
  Dificultad: 3/5 (la lógica de creación ya existe; lo difícil es la
  concurrencia). Impacto: bajo (mejora de comodidad, no bloqueante).

- **Franja horaria total cedida por pabellón, con aviso si un horario se
  sale de ella.**
  Descripción: no existe ningún campo de franja horaria en `pabellones`; hoy
  la única validación es la detección de solapamientos entre horarios.
  Archivos afectados: `pabellones` (nuevas columnas), `admin/pabellones/*`,
  validaciones en `FormularioHorarioEquipo.tsx` / `FilaHorarioEquipo.tsx` /
  `app/api/importar-horarios`.
  Dificultad: 3/5. Impacto: bajo (mejora de validación, no bloqueante).

- **Verificar el comportamiento de estadísticas con sesiones canceladas.**
  Descripción: el backlog heredado describe un problema (cancelar sigue
  contando como "esperada sin registrar") que no se reproduce leyendo el SQL
  actual de `estadisticas_entrenadores()` — las sesiones canceladas sí
  cuentan como "registradas". Confirmar con datos reales si el problema
  persiste antes de tocar la función.
  Archivos afectados: `docs/schema.sql` (función `estadisticas_entrenadores`)
  si finalmente hace falta un cambio.
  Dificultad: 2/5. Impacto: bajo (a falta de confirmar que el problema
  exista de verdad).

- **Condición de carrera entre dos creaciones simultáneas de entrenamiento
  puntual.**
  Descripción: el chequeo de conflicto sigue siendo "leer y luego escribir"
  sin ningún candado ni restricción a nivel de base de datos. Dos creaciones
  casi simultáneas (dos entrenadores, o el mismo desde dos pestañas) para la
  misma cancha y horario solapado pueden completarse ambas sin que ninguna
  detecte a la otra. El aviso de conflicto sigue siendo deliberadamente
  blando (no bloquea la creación) — esto es sobre la fiabilidad de la
  detección bajo concurrencia, no sobre si debe bloquear.
  Archivos afectados: `docs/schema.sql` (tabla `sesiones` — requeriría una
  restricción `EXCLUDE` con `btree_gist` para cerrarlo de raíz).
  Dificultad: 3/5. Impacto: bajo (caso límite de concurrencia, no el
  reportado originalmente).

## Deuda técnica

- **Renombrar `horarios_recurrentes` / `horario_recurrente_id` a "planificado"
  en el modelo de datos.**
  Descripción: la feature #18 cambió la terminología visible en el front de
  "recurrente" a "planificado" (admin y entrenador), pero deliberadamente no
  tocó el modelo de datos — así lo pedía el propio criterio de aceptación de
  esa feature. Queda una divergencia consciente entre lo que ve el usuario
  ("planificado") y el nombre real en base de datos (`recurrente`), que debe
  cerrarse en una tarea propia para no confundir a quien lea el esquema en el
  futuro.
  Por qué se pospuso: el radio de impacto es mucho mayor que un cambio de
  texto — toca prácticamente todas las funciones SQL del esquema (no una
  tabla aislada), y el despliegue en Supabase es manual (pegar script en el
  SQL Editor, sin rollback automático). Conviene aislarlo en su propia
  rama/PR, probarlo a fondo, y poder revertirlo sin arrastrar cambios de UI
  no relacionados.
  Objetos a renombrar: tabla `horarios_recurrentes` → `horarios_planificados`;
  columna `sesiones.horario_recurrente_id` → `horario_planificado_id`; función
  `borrar_horario_recurrente()` → `borrar_horario_planificado()`; revisar tras
  el rename si la restricción única `(horario_recurrente_id, fecha_hora)` de
  `sesiones` conserva un nombre autogenerado con el nombre antiguo.
  Funciones SQL que referencian el nombre actual y deben recrearse en el
  mismo script (el `ALTER TABLE/COLUMN RENAME` de Postgres actualiza las
  políticas RLS y triggers automáticamente, pero no el texto SQL dentro de
  los cuerpos de función, que hay que tocar a mano):
  `crear_entrenamiento_puntual` (todas las versiones activas),
  `comprobar_conflicto_horario`, `comprobar_conflicto_al_generar_sesion()`
  (función de trigger, incluida su condición `WHEN`),
  `sesion_sigue_en_conflicto`, `borrar_horario_recurrente` (además de
  renombrarla), `estadisticas_entrenadores` (lee `horarios_recurrentes` para
  calcular "sesiones esperadas").
  Archivos de frontend que referencian el nombre literal de tabla/columna/RPC
  y deben actualizarse en la misma tarea: `lib/generarSesiones.ts`,
  `app/admin/horarios/page.tsx`, `app/admin/horarios/FilaHorario.tsx`,
  `app/admin/horarios/FormularioHorario.tsx`, `app/admin/equipos/[id]/page.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`,
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`,
  `app/admin/cuadrante/page.tsx`, `app/entrenador/cuadrante/page.tsx`,
  `app/entrenador/page.tsx`, `app/entrenador/puntual/page.tsx`,
  `app/api/importar-horarios/route.ts`, `app/api/exportar-horarios/route.ts`.
  Enfoque recomendado: un único script SQL idempotente con
  `ALTER TABLE horarios_recurrentes RENAME TO horarios_planificados`,
  `ALTER TABLE sesiones RENAME COLUMN horario_recurrente_id TO
  horario_planificado_id`, y `ALTER FUNCTION ... RENAME TO ...` para la RPC,
  seguido de `CREATE OR REPLACE FUNCTION` de cada función listada arriba con
  el nuevo nombre de tabla/columna en su cuerpo, y por último una pasada de
  frontend que actualice cada `.from('horarios_recurrentes')`,
  `.select('horario_recurrente_id')`/`.eq('horario_recurrente_id', ...)` y
  `supabase.rpc('borrar_horario_recurrente', ...)` de los archivos listados.
  Archivos afectados: `docs/schema.sql`, nuevo script en `supabase/`, y todos
  los ficheros de frontend listados arriba.
  Dificultad: 4/5 (muchos puntos de contacto, aunque cada uno es mecánico).
  Impacto: bajo/nulo a nivel funcional (cambio de nombre interno, no de
  comportamiento) — el valor es solo consistencia y mantenibilidad del
  esquema.

- **[En curso: `techdebt/68-test-funcionales-componentes-ui`, fase 2]
  Tests funcionales para los Client Components restantes.**
  Descripción: la fase 1 (issue #68) cubrió los 7 Client Components de mayor
  historial de bugs/complejidad de estado, la #121 (rama
  `techdebt/121-test-autenticacion`) cubrió las 3 pantallas de autenticación
  (`PaginaLogin`, `PaginaRecuperarContrasena`, `PaginaRestablecerContrasena`),
  la #122 (rama `techdebt/122-test-pantalla-sesion-entrenador`) cubrió
  `PantallaSesion.tsx` (contadores de balones, reasignación, nota de hora
  real, cancelar/deshacer con motivo y finalizar), la #123 (rama
  `techdebt/123-test-entreno-puntual`) cubrió `PaginaEntrenamientoPuntual`
  (`app/entrenador/puntual/page.tsx`), la #124 (rama
  `techdebt/124-test-crud-equipos`) cubrió el CRUD de equipos
  (`FormularioEquipo`, `FilaEquipo`, `EditarEntrenadoresEquipo`,
  `FilaEntrenamientoPuntual`), la #125 (rama
  `techdebt/125-test-crud-pabellones`) cubrió el CRUD de pabellones y
  canchas (`FormularioPabellon`, `FilaPabellon`, `FilaCancha`,
  `FormularioCancha`) y la #126 (rama
  `techdebt/126-test-horarios-planificados`) cubrió los horarios
  planificados en vista plana y la importación CSV (`SelectoresHorario`,
  `FormularioHorario`, `FilaHorario`, `PaginaImportarHorarios`) — ver
  `docs/ARCHITECTURE.md`, sección "Tests".
  Queda 1 sub-historia ya creada como sub-issue de la #68 (issue #127,
  columna "Ready" del proyecto "Voleibol App" en GitHub): entrenadores,
  incidencias y botones de cierre de sesión (6 Client Components:
  `FilaEntrenador`, `FormularioEntrenador`, `FilaIncidencia`,
  `BotonBorrarPuntual`, `BotonCerrarSesionAdmin`, `BotonCerrarSesion`).
  Impacto bajo/medio: ningún bug conocido sin cubrir hoy en esos 6
  componentes — el valor es reducir la dependencia de la verificación
  manual en navegador para la próxima vez que se toque uno de ellos.

- **Unificar `SelectoresHorario` con los selects equivalentes de
  `FormularioHorarioEquipo`/`FilaHorarioEquipo`.**
  Descripción: detectado al escribir los tests de la techdebt #126.
  `app/admin/horarios/SelectoresHorario.tsx` (vista plana de horarios) y los
  selects inline de `FormularioHorarioEquipo`/`FilaHorarioEquipo` (ficha de
  equipo) resuelven el mismo problema — auto-seleccionar la cancha única de
  un pabellón, ocultar el select de cancha si solo hay una — con dos
  implementaciones independientes, sin compartir código.
  Archivos afectados: `app/admin/horarios/SelectoresHorario.tsx`,
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.
  Dificultad: 2/5. Impacto: bajo (duplicación de código, sin ningún bug
  conocido derivado de ella).
