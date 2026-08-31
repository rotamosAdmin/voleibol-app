# Backlog

> Generado por auditoría del código y `docs/schema.sql` el 2026-08-31.
> Solo incluye tareas pendientes — nada que ya esté implementado aparece aquí.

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
  Descripción: no se encuentra `vercel.json`, workflow de CI/CD, ni ninguna
  referencia de despliegue en el repositorio. No se puede verificar desde
  aquí si la app está publicada. Si no lo está, es el único paso que falta
  para que sea usable fuera de desarrollo local.
  Archivos afectados: ninguno en el repo — configuración externa (variables
  de entorno en el proveedor de hosting, apuntando al mismo proyecto de
  Supabase que `.env.local`).
  Dificultad: 2/5. Impacto: alto.

## Prioridad media

- **Restringir el UPDATE de `sesiones` a las columnas que corresponde editar
  a cada rol.**
  Descripción: la policy actual permite a quien lleva la sesión modificar
  cualquier columna (no solo balones), saltándose potencialmente el flujo de
  `reasignar_sesion()`. Ver `docs/DATABASE.md`, sección de riesgos.
  Archivos afectados: `docs/schema.sql` (nueva policy o columnas
  restringidas), sin cambios de UI necesarios (la app ya usa los caminos
  correctos).
  Dificultad: 3/5. Impacto: medio (refuerzo defensivo, no hay explotación
  conocida desde la UI actual).

- **Fijar `search_path` en `es_admin()`.**
  Descripción: es la única función `SECURITY DEFINER` del esquema sin
  `SET "search_path" TO 'public'`, a pesar de ser la base de 15 políticas
  RLS. Añadir la cláusula, igual que en el resto de funciones.
  Archivos afectados: `docs/schema.sql` (`CREATE OR REPLACE FUNCTION
  es_admin`).
  Dificultad: 1/5. Impacto: medio (endurecimiento de seguridad de bajo
  esfuerzo).

- **Confirmar y documentar el trigger de alta de perfil en `auth.users`.**
  Descripción: `gestionar_nuevo_usuario()` existe pero el `CREATE TRIGGER`
  que la conecta a `auth.users` no aparece en `docs/schema.sql`. Verificar en
  Supabase Studio si existe y, si es así, incluirlo en el próximo volcado del
  esquema para que quede documentado.
  Archivos afectados: `docs/schema.sql`.
  Dificultad: 1/5. Impacto: medio (afecta a la fiabilidad de la
  documentación de base de datos, no a una funcionalidad rota conocida).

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

## Deuda técnica

- **Eliminar el `page.tsx` duplicado en la raíz del repositorio.** Es
  idéntico a `app/page.tsx` y, al estar fuera de `app/`, Next.js no lo sirve
  — es código muerto que puede confundir a quien navegue el repo.
  Archivos afectados: `page.tsx` (raíz). Dificultad: 1/5. Impacto: bajo.

- **Limpiar `app/globals.css`.** Conserva las variables `--background` /
  `--foreground` del scaffold de `create-next-app` (sin uso real, sobrescritas
  por la paleta del club) y un comentario residual de copiar/pegar
  (`AÑADE ESTO AL FINAL DE TU app/globals.css EXISTENTE`).
  Archivos afectados: `app/globals.css`. Dificultad: 1/5. Impacto: bajo.

- **Retirar las versiones antiguas (overloads) de las funciones SQL.**
  `crear_entrenamiento_puntual` (3 versiones), `balones_disponibles_cancha`
  (2) y `comprobar_conflicto_horario` (2) coexisten en el esquema aunque el
  código de aplicación solo llama a la versión más completa de cada una.
  Archivos afectados: `docs/schema.sql` (requiere `DROP FUNCTION` explícito
  de las firmas antiguas, siguiendo el propio patrón ya usado en el
  proyecto para este tipo de cambios — ver Fase 8 de
  `docs/PROJECT_HISTORY.md`). Dificultad: 2/5. Impacto: bajo (orden, no
  correctitud).

- **Actualizar `README.md`.** Sigue siendo el scaffold por defecto de
  `create-next-app`, sin ninguna referencia al dominio real de la aplicación.
  Archivos afectados: `README.md`. Dificultad: 1/5. Impacto: bajo.

- **Comprobación de rol en `app/entrenador/layout.tsx`.** A diferencia de
  `admin/layout.tsx`, la sección de entrenador no vuelve a comprobar el rol
  del usuario (confía solo en el middleware de autenticación). Un usuario
  `admin` puede navegar a `/entrenador/*` sin ser redirigido.
  Archivos afectados: `app/entrenador/layout.tsx`. Dificultad: 1/5.
  Impacto: bajo (riesgo de confusión, no de seguridad — un admin ya tiene
  acceso a todo).

## Bugs

- No se han encontrado bugs funcionales confirmables por inspección estática
  del código (sin ejecutar la aplicación contra datos reales). Los puntos
  marcados como "riesgo" en `docs/DATABASE.md` son huecos de RLS, no errores
  de comportamiento observados.
