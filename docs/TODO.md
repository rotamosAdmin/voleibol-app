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
marcador, acta y dorsal de juego. La issue #467 (épica #430) adelantó una
porción mínima de "resultado, marcador" — `partidos.sets_favor`/
`sets_contra`, solo el marcador en sets, sincronizado desde `FMVBAdapter` —
decisión explícita del usuario, sin tocar el resto (puntos por set, acta,
dorsal de juego). Issue #281 (épica #24, F-005.5) sigue pendiente para
cuando se construya el acta del partido: el dorsal de juego, distinto del
`equipo_deportistas.dorsal_camiseta` fijo (docs/DATABASE.md), puede variar
por partido (p. ej. una cinta adhesiva
que convierte visualmente el 7 en 17) aunque muchas veces coincida con el
de camiseta. Necesitará su propia tabla (algo como `partido_dorsales` con
`partido_id` + `equipo_deportista_id` + `dorsal`), que no existe todavía.

**Archivos afectados**

- Ver #345, #346, #347, #348.

**Impacto**

Completa el único módulo funcional del MVP que todavía no tiene interfaz.

---

### Desplegar la aplicación en producción

**Prioridad:** Alta

**Objetivo**

Verificar la publicación de la aplicación y configurar el despliegue si todavía no existe. Incluye reactivar el cron de cierre automático de sesiones (issue #32) y el de actualización masiva de competiciones (issue #491), activar el de la actualización automática del resultado de cada partido (feature #601, cada 10 minutos en las horas con partidos: el `schedule` propuesto está comentado en el propio workflow; si los minutos de GitHub Actions no alcanzan o su retraso es excesivo, sustituirlo por un cron HTTP externo gratuito, sin tocar la app) y el de la purga de datos vencidos (feature #585, una vez al día basta): añadir el trigger `schedule` en `.github/workflows/cerrar-sesiones-vencidas.yml`, `.github/workflows/actualizar-competiciones.yml` y `.github/workflows/purgar-datos-vencidos.yml` (retirados o sin activar porque, sin despliegue, dispararían contra una URL inexistente) y configurar la variable de repo `APP_URL` (URL pública de Producción) y el secret `CRON_SECRET` en GitHub Actions, con ese mismo valor de `CRON_SECRET` también como variable de entorno en el proveedor de hosting. Desde la issue #502, también hay que añadir `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` de Producción (credenciales propias, con el dominio real en "Orígenes de JavaScript autorizados"/"URI de redirección" de Google Cloud Console — las de desarrollo solo cubren `localhost`) como variables de entorno del proveedor de hosting. Desde la techdebt #586, también `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM` (Brevo) en el hosting, aceptar el DPA de Vercel al crear el proyecto y comprobar que las funciones quedan en `dub1` (`vercel.json`); los DPA pendientes están en `compliance/05-proveedores-subencargados.md`. Desde la feature #583, también `DATABASE_URL_APP` (rol `app_voleibol` por el pooler, con su contraseña fijada antes con `ALTER ROLE`) y desactivar la Data API de Supabase — pasos en docs/CI.md, "Rol de la aplicación". Desde la feature #672, revisar el bloque "Versión de la aplicación" de Ajustes › Identidad: la versión sale de `version` en `package.json` (hoy 1.0.0, a subir en cada versión publicada), la fecha de compilación se fija en el build de Vercel y el entorno pasa de "Local" al de `VERCEL_ENV` — comprobar que se ven bien tras el primer despliegue.

**Archivos afectados**

- Configuración del proveedor de hosting
- Variables de entorno
- .github/workflows/cerrar-sesiones-vencidas.yml
- .github/workflows/actualizar-competiciones.yml
- .github/workflows/actualizar-partidos-jugados.yml
- .github/workflows/purgar-datos-vencidos.yml
- package.json (`version`), lib/versionAplicacion.ts

**Impacto**

Permite utilizar la aplicación fuera del entorno de desarrollo local, y que el cierre automático de sesiones (issue #32), la actualización masiva de competiciones (issue #491) y la purga de los plazos de conservación (feature #585, `compliance/09`) empiecen a ejecutarse solos, sin depender de disparos manuales (`workflow_dispatch`).

## Prioridad media

### Varios entrenadores por partido: "Me encargo yo" y confirmar quién lo hizo (issue #597)

**Prioridad:** Media

**Objetivo**

Desgajada de la feature #587, que deja un único responsable por partido
(`partidos.entrenador_id` + `entrenador_real_id`). Permitir varios
entrenadores en un mismo partido, la acción "Me encargo yo de asistir al
partido" en `/entrenador/partido/[id]` (análoga a "¿Asistirás?" de
Deportista) y que, tras el partido o el entrenamiento, se pueda confirmar
quién lo hizo finalmente. Pendiente de refinar (`pte refinar`): cómo convive
con la reasignación 1→1 ya implementada.

**Archivos afectados**

- Por determinar al refinar: modelo de datos nuevo, `app/entrenador/partido/[id]`,
  detección de solapes de la #587.

**Impacto**

Sin esto, cuando acuden varios entrenadores a un partido solo consta uno.

---

### Publicar la app de Google en modo Producción (Google Cloud)

**Prioridad:** Media

**Objetivo**

La issue #502 (login con Google) deja el proyecto OAuth de Google Cloud en
modo "Prueba": solo los emails añadidos explícitamente como probadores
pueden completar el login con Google. Pasar a modo "Producción" en la
pantalla de consentimiento OAuth (Google Cloud Console) para que cualquier
usuario del club pueda usarlo sin añadirlo antes a mano — puede requerir
verificación de Google según el scope usado.

**Archivos afectados**

- Ninguno (configuración externa en Google Cloud Console)

**Impacto**

Sin esto, el botón "Entrar con Google" solo funciona para un puñado de
cuentas de prueba predefinidas, no para el conjunto real de usuarios del
club.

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

Enviar desde un dominio propio del club (verificado en Brevo con SPF/DKIM)
en vez de una dirección genérica. Desde la techdebt #586 el proveedor ya es
Brevo y el remitente sale de `SMTP_FROM`: el cambio es de configuración
(dominio + DNS + `SMTP_FROM`), no de código.

**Archivos afectados**

- Variables de entorno (`SMTP_FROM`)

**Impacto**

Mejora la imagen institucional y la entregabilidad del correo.

### Completar los datos de protección de datos del club piloto

**Prioridad:** Media

**Objetivo**

La migración de la feature #575 dejó `clubes.email_proteccion_datos` con
un Gmail personal provisional y `clubes.dpd_contacto` vacío. Sustituir el
email por uno del club (en línea con la #586) y confirmar si el club tiene
DPD. Desde la #879 el email se cambia en Ajustes › Administración (publica
solo la versión nueva de la política); el DPD (`dpd_contacto`) sigue sin
pantalla y se cambia con una migración de datos (`UPDATE clubes ...`), para
que local y Producción no diverjan.

Desde la #577, la política publicada no lee `clubes` al pintarse: lleva
los datos dentro de su versión inmutable de `textos_legales`. La misma
migración tiene que publicar también una **versión nueva** de la política
(texto completo con el email nuevo, `version` siguiente). Si no, la página
seguirá mostrando el Gmail. Puede hacerse a la vez que la versión de la
tarea siguiente.

**Archivos afectados**

- Migración nueva (`UPDATE clubes` + `INSERT` en `textos_legales`)

**Impacto**

La política de privacidad mostrará un contacto de protección de datos
institucional en vez de uno personal.

### Publicar una versión de la política sin excepciones

**Prioridad:** Alta (antes de introducir datos reales)

**Objetivo**

La versión 1 (#577) se publicó con la plantilla de
`compliance/03-plantilla-politica-privacidad.md` tal cual, por decisión de
la usuaria, aunque afirma tres medidas que todavía no existen:

- §4: los menores de 14 no tienen cuenta (#579) y el tutor responde por
  ellos (#580) — ambos ya implementados;
- §9: acceso limitado a lo que necesita cada función (#581) — ya
  implementado (matriz de permisos, rol secretaria, DNI enmascarado);
- §5: DPA de Supabase, Vercel y Brevo aceptados (pendiente manual, #586).

La versión 2 (feature #675, que solo añade al §3 la confirmación de un
cambio de email) se publicó con #579, #580 y #581 ya hechas, pero mantiene
la excepción del §5: los DPA siguen sin aceptar.

Cuando lo estén, revisar el texto contra el código y publicar la
versión siguiente con una migración (`INSERT` en `textos_legales`, nunca
`UPDATE`). Si alguna no llega antes de usar datos reales, publicar en su
lugar una versión que no la afirme. Con la #578 ya hecha, la versión nueva
vuelve a pedir el acuse automáticamente (`consultarAcusePendiente()`).

**Archivos afectados**

- Migración nueva (solo datos)
- `compliance/03-plantilla-politica-privacidad.md`

**Impacto**

Que la política no informe de medidas que no existen (art. 5.1.a y 13
RGPD).

### Decidir si se anonimiza la asistencia antigua de las personas en activo

**Prioridad:** Media

**Objetivo**

`compliance/09` dice que la asistencia (A1), pasada la temporada en curso y
la siguiente, "se anonimiza y se borra `motivo`". La purga de la feature
#585 borra `motivo` (y el resto de historiales pierden a sus personas),
pero la fila de `asistencias_evento` sigue ligada a `deportista_id`: la
persona solo se anonimiza cuando se suprime. Desligarla de verdad exige
hacer `deportista_id` nullable y deja sin datos las estadísticas por
deportista de temporadas antiguas. Decidir con un profesional si basta lo
actual (ajustando el texto de `compliance/09`) o hay que desligar la
asistencia, y aplicar lo que se decida.

**Archivos afectados**

- `compliance/09-politica-conservacion.md`
- Migración nueva (si se desliga): `asistencias_evento.deportista_id`, `purgar_datos_vencidos()`
- Lecturas de asistencias por deportista

**Impacto**

Que la política de conservación describa exactamente lo que hace la app
(art. 5.1.a y 5.1.e RGPD).

## Prioridad baja

### Incluir los patrocinadores en «Exportar/Importar configuración»

**Prioridad:** Baja

**Objetivo**

«Exportar configuración» (feature #677) e «Importar configuración» (issue #725) solo llevan Identidad, Apariencia y General. Los patrocinadores de Ajustes › Patrocinadores (feature #812) no viajan: en otra instalación hay que darlos de alta a mano. Añadirlos al JSON portable (datos, orden, activo y logotipo como `data:` URI, igual que el escudo), junto con «Orden aleatorio» (`clubes.patrocinadores_orden_aleatorio`, feature #819).

**Archivos afectados**

- lib/configuracionPortable.ts, lib/importarConfiguracion.ts
- app/admin/ajustes/identidad/actions.ts, app/api/club/importar-configuracion/route.ts

**Impacto**

Ahorra volver a cargar los patrocinadores al montar otra instalación. Riesgo: el tamaño del fichero con varios logotipos.

---

### Incluir las ligas del club en «Exportar/Importar configuración» y en la web pública

**Prioridad:** Baja

**Objetivo**

Las ligas de Torneos y Ligas (feature #828: `proveedores_competicion` con `tipo = 'liga'`, su logotipo y `liga_ediciones`) no viajan en «Exportar/Importar configuración» (solo Identidad, Apariencia y General) ni se publican en la web pública. En otra instalación hay que darlas de alta a mano. Decidir qué parte es configuración portable (la liga y su logotipo) y qué es de temporada (las ediciones).

**Archivos afectados**

- lib/configuracionPortable.ts, lib/importarConfiguracion.ts
- lib/ligas/ligasDeClub.ts

**Impacto**

Ahorra volver a crear las ligas al montar otra instalación.

---

### Avisar por email al director técnico y al responsable de material de las operaciones de su área

**Prioridad:** Baja

**Objetivo**

Desde la feature #603 el director técnico gestiona en la bandeja las operaciones de "Dirección Técnica", las asignadas a un director técnico y las que abrió uno; desde la #604, el responsable de material, las de "Material" y las incidencias de subtipo material. Pero los avisos por email de incidencias (`notificarIncidencia`) solo llegan a los admins. Decidir si deben llegarles también los de su ámbito (sobre todo las incidencias de material).

**Archivos afectados**

- lib/notificarIncidencia.ts
- lib/operaciones/visibilidad.ts

**Impacto**

El director técnico y el responsable de material se enteran de lo suyo sin tener que abrir la bandeja.

---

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

### Hacer configurable la zona horaria del club (issue #720)

**Prioridad:** Baja

**Objetivo**

Que la zona horaria de Ajustes › General (hoy de solo lectura, feature #674) sea editable de verdad: columna `clubes.zona_horaria`, una función SQL que sustituya los 29 literales `'Europe/Madrid'` de las funciones y `lib/zonaHoraria.ts` + los ~74 usos directos en TypeScript leyendo la zona del club. Decidir qué pasa con los horarios planificados (hora de pared) al cambiarla, sin mover en silencio los eventos ya materializados.

**Archivos afectados**

- lib/zonaHoraria.ts y usos de `'Europe/Madrid'` en app/, components/ y lib/
- Funciones SQL de docs/schema.sql (migración nueva)
- app/admin/ajustes/general/

**Impacto**

Permite instalaciones fuera de la zona peninsular. Riesgo alto: toca la lógica de fechas de casi toda la app (ver bugfix #394 y #700).

---

### Analizar el soporte de varios idiomas (issue #721)

**Prioridad:** Baja

**Objetivo**

Desglosar lo necesario para ofrecer más idiomas que el español (hoy el selector de Ajustes › General, feature #674, solo tiene "Español" y está deshabilitado): librería de i18n (`next-intl`), extracción de textos, fechas según idioma, emails, mensajes generados en funciones SQL y textos legales por idioma.

**Archivos afectados**

- app/layout.tsx y app/admin/ajustes/general/
- Componentes con texto, lib/formatoFecha.ts, lib/email/, lib/notificarIncidencia.ts
- Funciones SQL que redactan mensajes y `textos_legales`

**Impacto**

Permite clubes de habla no española. Alto volumen de cambios mecánicos; riesgo en los textos de SQL y los legales.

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
botón "Dividir" en la ficha de equipo) — lo que falta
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

### Completar la paridad local del bucket de Storage "incidencias"

**Prioridad:** Deuda técnica

**Objetivo**

La issue #308 (avisos Supabase) ya creó el registro de `storage.buckets` que faltaba en Supabase local para `incidencias` (migración `1789579454309_corregir-listado-publico-buckets-storage`, idempotente en Producción) y retiró la policy de SELECT que permitía listar el bucket entero; la policy de INSERT venía con la baseline congelada de `supabase/migrations/`. Aun así, la subida de foto de incidencia no tiene un test de integración real (issue #181 tuvo que mockear `crearClienteSupabaseAdmin()` en `tests/lib/incidenciasActions.test.ts`). Antes de escribirlo, revisar si esa policy de INSERT debe seguir exigiendo `auth.role() = 'authenticated'` — ya inalcanzable para cualquier cliente de la app desde la subida server-side de la 120.5. (El bucket `personas` ya no forma parte de este punto: la techdebt #574 retiró la foto de persona.)

**Archivos afectados**

- Posible migración (`node-pg-migrate`) si se revisa la policy de INSERT de `incidencias`
- tests/lib/incidenciasActions.test.ts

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

### Extender el RLS real al resto de tablas

**Prioridad:** Deuda técnica

**Objetivo**

La feature #583 dio políticas reales por club y rol solo a las tablas de datos personales (`personas`, `usuarios`, `persona_roles`, `datos_federativos_persona`, `familias`, `familia_tutores`, `familiares_deportista`, `aceptaciones_textos_legales`). El resto tiene la política permisiva `"Acceso de la aplicación (RLS real pendiente)"`, y su única barrera sigue siendo el código. Sustituirla tabla a tabla por políticas reales, empezando por las que guardan datos de personas o credenciales: `asistencias_evento` (motivos de ausencia, posibles datos de salud), `sesiones_autenticacion` y `tokens_credencial` (solo camino de sistema), `mensajes_equipo*`, `incidencias`/`operaciones` (descripciones libres) e `historial_intentos_acceso_bloqueado`. Para aislar por club hará falta `club_id` en las tablas que hoy no lo tienen (o derivarlo de `equipos`).

**Archivos afectados**

- Migraciones nuevas
- tests/rpc/rlsReal.test.ts
- docs/DATABASE.md

**Impacto**

Completa la defensa en profundidad de la #583: un fallo en una comprobación de código dejaría de exponer también estos datos a otro rol u otro club.

### Sembrar los datos de los tests sin PostgREST

**Prioridad:** Deuda técnica

**Objetivo**

La feature #583 desactiva la Data API (PostgREST) en Producción, pero no en local: los tests siembran y comprueban datos con el cliente `service_role` (`admin.from(...)`, ~1.100 usos). Pasarlos a SQL con `tests/setup/conTransaccionPropietario.ts` permitiría desactivarla también en local (`[api] enabled = false` en `supabase/config.toml`) y que local y Producción coincidan.

**Archivos afectados**

- tests/**/*.test.ts
- tests/setup/seedUsuarios.ts
- supabase/config.toml

**Impacto**

Paridad local/Producción y una dependencia menos de los servicios de Supabase en los tests.

### Volver a activar la caché en disco de Turbopack en desarrollo

**Prioridad:** Deuda técnica

**Objetivo**

Durante la feature #579 se desactivó `experimental.turbopackFileSystemCacheForDev` en `next.config.ts`. Con la caché de `.next/dev` reutilizada entre arranques de `npm run dev` (comportamiento por defecto de Next.js 16), las rutas `/admin/temporadas/[id]` y `/admin/temporadas/[id]/equipos/[equipoId]` devolvían "Página no encontrada" con datos válidos. Con la caché recién creada funcionaban, y el fallo volvía al reiniciar. Al actualizar Next.js, probar a quitar la opción: arrancar dos veces seguidas y abrir un equipo desde una temporada. Si ya no falla, volver a activarla.

**Archivos afectados**

- next.config.ts

**Impacto**

Hoy cada arranque de `npm run dev` compila de cero (la primera visita a cada página tarda más). No afecta a `next build` ni a Producción.
