# Historia del proyecto — Gestión Club, Club de Voleibol Collado Villalba

> Documento de cierre de conocimiento de producto. Reconstruido a partir del
> historial completo de la conversación de desarrollo. No es un resumen de
> chat: es la referencia permanente para continuar el proyecto desde cero en
> conversaciones nuevas.

Este documento no debe consultarse durante tareas rutinarias. Solo debe leerse cuando sea necesario comprender decisiones de diseño, bugs históricos o la evolución arquitectónica del proyecto.

---

## 1. Visión del proyecto

El **Club de Voleibol Collado Villalba** gestiona el material (balones)
compartido entre sus equipos, que entrenan repartidos en varios pabellones
municipales cedidos por el ayuntamiento en franjas horarias amplias. Sin una
herramienta digital, el seguimiento de cuántos balones tiene cada pista, cuáles
se pierden, y qué incidencias ocurren en las instalaciones, dependía de la
memoria y la buena voluntad de los entrenadores.

**Problema que resuelve la aplicación:** dar visibilidad y trazabilidad al
material del club — cuántos balones hay en cada cancha, quién los recibe en
cada entrenamiento, cuántos se pierden, y qué incidencias (redes rotas,
postes, material) se reportan — sin añadir carga de trabajo significativa al
entrenador, que solo necesita tocar un par de contadores al llegar y al irse.

**Usuarios objetivo:**
- **Entrenadores**: registran balones recibidos/perdidos en cada
  entrenamiento o entrenamiento puntual, y reportan incidencias. Uso
  mayoritariamente desde el móvil.
- **Administrador / gestor de material**: configura equipos, pabellones,
  canchas, horarios y entrenadores; revisa estadísticas, incidencias, y el
  cuadrante completo de entrenamientos. Uso mayoritariamente desde escritorio.

**Objetivos principales:**
- Minimizar la fricción del entrenador (un par de toques, nada más).
- Dar al gestor de material una fotografía fiable de dónde están los
  balones y qué incidencias hay abiertas.
- Sostener el crecimiento previsto del club (~25 equipos, 5 pabellones) sin
  fricción de rendimiento ni de coste (recursos gratuitos).

**Alcance previsto (MVP):** entrenamientos recurrentes y puntuales, gestión de
balones por cancha, incidencias con foto, notificaciones al gestor de
material, cuadrante semanal, estadísticas de cumplimiento y reasignaciones, y
gestión completa de equipos/pabellones/entrenadores desde un panel de admin.
Los **partidos** (con su propia gestión de balones) están contemplados en el
modelo de datos pero su interfaz **no se ha construido todavía** — es el
principal pendiente estructural del MVP.

---

## 2. Cronología del desarrollo

> Nota: no existen fechas registradas en la conversación. Las fases se
> numeran por orden de aparición, no por tiempo transcurrido.

### Fase 1 — Especificación y modelo de datos
**Objetivo:** pasar de la idea a un modelo de datos completo antes de escribir
código de aplicación.
**Trabajo realizado:** especificación funcional, ERD, mockups de pantallas,
esquema SQL inicial (`schema_voleibol.sql`) con las tablas base: `perfiles`,
`equipos`, `pabellones`, `canchas`, `horarios_recurrentes`, `sesiones`,
`partidos`, `incidencias`, `historial_balones`.
**Decisiones relevantes:** Next.js (App Router) + TypeScript + Tailwind en el
frontend; Supabase (Postgres + Auth + Storage) en el backend; Vercel como
destino de despliegue; RLS activo desde el primer momento en todas las tablas.
**Resultado:** base de datos y arquitectura listas para empezar a construir
pantallas.

### Fase 2 — MVP funcional: autenticación, sesiones y balones
**Objetivo:** que un entrenador pudiera registrar balones de un entrenamiento
de principio a fin.
**Funcionalidades desarrolladas:** login, recuperación de contraseña,
generación automática de sesiones diarias a partir de los horarios
recurrentes de cada entrenador, pantalla de sesión con contadores de balones
recibidos/perdidos, cálculo de balones disponibles por cancha
(`balones_disponibles_cancha`), auditoría de cambios de balón
(`historial_balones`, con distinción manual/automático).
**Decisiones relevantes:** usar `<img>` en vez del componente `Image` de
Next.js porque el paquete `sharp` no está instalado en el entorno — el
optimizador de imágenes de Next devuelve error 400 sin él. Uso de RPCs
`security definer` como patrón estándar para operaciones que necesitan más
permisos de los que la política RLS del usuario concede directamente.
**Resultado:** flujo mínimo viable de entrenador funcionando de principio a
fin.

### Fase 3 — Panel de administración base y clasificación de equipos
**Objetivo:** dar al gestor de material control sobre la configuración del
club.
**Funcionalidades desarrolladas:** CRUD de equipos, pabellones y canchas;
clasificación de equipos por tipo de liga (Federado/ADS), categoría y género;
gestión de entrenadores con invitación por email (Supabase Auth + SMTP de
Gmail); pantalla de incidencias del admin con filtros y visor de fotos.
**Decisiones relevantes:** SMTP de Gmail (cuenta personal + contraseña de
aplicación) configurado directamente en Supabase para los correos de
autenticación (invitación, recuperación de contraseña).
**Resultado:** el admin puede dar de alta el club completo sin tocar SQL.

### Fase 4 — Reglas de negocio avanzadas
**Objetivo:** cubrir casuísticas reales de un club con muchos entrenadores
compartiendo equipos y pistas.
**Funcionalidades desarrolladas:** segundo entrenador por equipo (con
visibilidad y generación de sesiones propia); reasignación de sesiones entre
entrenadores; cancelación de entrenamientos y nota de hora real; entrenamiento
puntual (fuera del horario recurrente); detección de conflictos de horario
en la misma cancha; historial de reasignaciones (`historial_reasignaciones`)
para poder sacar estadísticas de qué entrenadores ceden sesiones con más
frecuencia; pantalla de estadísticas del admin (balones perdidos,
cumplimiento de registro, ranking de reasignaciones, comparativa por tipo de
liga).
**Decisiones relevantes:** el histórico de reasignaciones se registra como
una tabla de eventos independiente, no se infiere del estado actual de
`sesiones` — porque el estado actual solo refleja el último cambio, y una
sesión puede pasar por varias personas en un mismo día.
**Resultado:** el sistema soporta la operativa real de un club con
sustituciones y bajas frecuentes.

### Fase 5 — Cuadrante semanal
**Objetivo:** dar una vista de calendario completa, no solo del día en curso.
**Funcionalidades desarrolladas:** cuadrante semanal (lunes-domingo) para
admin, con navegación entre semanas, filtros por pabellón y por cancha, y
mezcla de entrenamientos recurrentes y puntuales agrupados por
pabellón/cancha. Versión de solo lectura del mismo cuadrante para
entrenadores (vía función `security definer`
`cuadrante_entrenamientos_puntuales`, que expone solo los campos no sensibles
de las sesiones puntuales de todo el club).
**Decisiones relevantes:** en vez de ampliar la política RLS de `sesiones`
para que cualquier entrenador viera todas las sesiones puntuales del club, se
optó por una función de solo lectura que expone exclusivamente los campos
necesarios para el cuadrante — evita abrir de más una tabla que contiene datos
más sensibles (balones, incidencias).
**Resultado:** admin y entrenadores comparten la misma vista de calendario,
con permisos distintos.

### Fase 6 — Identidad de marca y rediseño visual
**Objetivo:** sustituir la interfaz genérica por una con identidad propia del
club, con fondos claros, y resolver el problema de que en pantallas grandes
la app se veía "desperdigada".
**Trabajo realizado:** sistema de diseño extraído del escudo real del club
(verde oscuro, verde, verde muy claro de fondo, dorado, rojo, tinta),
tipografías Oswald (condensada, para cabeceras y números) + Inter (cuerpo),
patrón sutil de red de voleibol como elemento de marca en las cabeceras.
Aplicado progresivamente a: login, recuperación de contraseña, cabecera y
lista de entrenamientos del entrenador, pantalla de sesión, incidencias, y
finalmente — en una segunda pasada, tras confirmación explícita — a las 20
pantallas del panel de administración.
**Decisiones relevantes:** las variables de color se definieron como
propiedades CSS (`:root`) y se consumieron con la sintaxis de valor
arbitrario de Tailwind (`bg-[var(--verde-oscuro)]`), en vez de tocar
`tailwind.config.js` — evita depender de si el proyecto usa Tailwind v3 o v4,
que no se pudo confirmar con certeza. El escudo se integró como imagen real
(`public/escudo.png`), no como logo inventado.
**Resultado:** identidad visual coherente end-to-end. El repaso completo del
panel de administración se hizo aplicando transformaciones de estilo de forma
sistemática (sustituciones de clases) sobre las últimas versiones funcionales
de cada archivo, en vez de reescribir cada uno a mano — una decisión
explícita para garantizar consistencia dado el volumen (20 archivos).

### Fase 7 — Notificaciones y operativa de horarios
**Objetivo:** que el gestor de material se entere de las incidencias sin tener
que entrar a mirar, y que la gestión de horarios sea más precisa y más rápida
de introducir.
**Funcionalidades desarrolladas:** aviso por email (HTML, con la foto de la
incidencia incrustada) al crear una incidencia, vía `nodemailer` + el mismo
SMTP de Gmail, a través de una ruta API propia (no las plantillas de
Supabase Auth); campo de **duración** en los horarios recurrentes,
sustituyendo la heurística anterior de "conflicto si hay menos de 90 minutos
de diferencia" por una comprobación de solapamiento real basada en hora de
inicio + duración; interfaz simplificada a **hora de inicio + hora de fin**
(sincronizadas entre sí), sin pedir los minutos directamente; el mismo
tratamiento se extendió después a los entrenamientos puntuales.
**Decisiones relevantes:** el margen fijo de conflicto era una aproximación
reconocida como incorrecta desde el principio (no hay un dato de duración
real detrás), y se sustituyó en cuanto se detectó el problema en un caso de
uso real del propio usuario. Se decidió explícitamente **no** modelar
intervalos de pista predefinidos por cancha (alternativa planteada por el
usuario) porque el ayuntamiento cede el pabellón entero por franja horaria
amplia, no en bloques fijos — la flexibilidad total encaja mejor con la
realidad del club.
**Resultado:** la detección de conflictos de horario es ahora precisa, no
aproximada.

### Fase 8 — Carga masiva e integridad de datos
**Objetivo:** permitir dar de alta la plantilla semanal completa de golpe
(pensando en el arranque de temporada, ~25 equipos), en vez de horario a
horario.
**Funcionalidades desarrolladas:** exportación de la plantilla semanal
recurrente completa a CSV (formato español, separador `;`, con BOM UTF-8 para
Excel); importación masiva desde CSV con validación fila a fila (equipo,
pabellón, cancha y entrenador deben existir por nombre exacto), sin guardar
histórico de cargas, con resultado detallado en pantalla; plantilla de
ejemplo descargable con filas de muestra; restricción de **unicidad** de
nombre en `equipos` y `perfiles` a nivel de base de datos, requisito previo
para poder usar el nombre como identificador fiable en el CSV.
**Decisiones relevantes:** la coincidencia de nombres en la importación es
insensible a mayúsculas/minúsculas y a espacios, pero exige el resto del
nombre exacto. El CSV importado no incluye rango de vigencia (usa siempre
"desde hoy, sin fin"), para no complicar la plantilla en esta primera
versión. Se corrigió un fallo de sintaxis SQL (`cannot change return type of
existing function`) con un patrón `DROP FUNCTION` explícito antes de recrear
funciones que devuelven tabla, y luego con una versión robusta que localiza
las restricciones existentes en `pg_constraint` en vez de asumir su nombre.
**Resultado:** alta masiva de horarios operativa, con protección de
integridad de datos reforzada de camino.

### Fase 9 — Filtros de búsqueda y nuevas categorías de equipo
**Objetivo:** facilitar la verificación visual de cargas masivas y ampliar la
clasificación deportiva de los equipos.
**Funcionalidades desarrolladas:** filtro por pabellón y/o cancha en ambos
cuadrantes (admin y entrenador); filtro por tipo de liga, categoría y género
en la lista de equipos del admin; dos tipos de liga nuevos (**Nacional**,
**Adultos**) y un género nuevo (**Mixto**); color propio por tipo de liga en
vez del azul/ámbar binario anterior.
**Resultado:** clasificación de equipos más completa, y cuadrante más fácil
de auditar tras una carga masiva.

### Fase 10 — Dos tipos de balón (V4000 / V5000)
**Objetivo:** modelar que los equipos de liga Nacional usan un balón distinto
(V5000) del resto del club (V4000), cada uno con su propio inventario por
cancha.
**Trabajo realizado (tras una ronda de preguntas de diseño explícitas antes
de construir):** cada cancha pasa a tener dos cajones de balones
independientes (`balones_v4000`, `balones_v5000`); el tipo de balón de cada
sesión se determina automáticamente por el tipo de liga del equipo y se
**graba en el momento de crear la sesión** (no se recalcula si el equipo
cambia de liga más adelante); `balones_disponibles_cancha` pasa a calcular
por tipo de balón; la pantalla del entrenador no cambia de comportamiento,
solo añade una etiqueta informativa "V4000"/"V5000"; en el panel de admin, el
cajón V5000 se oculta en las canchas donde nunca se ha usado, para no
ensuciar la vista.
**Decisiones relevantes:** se dejó explícitamente preparada la tabla
`partidos` con el mismo campo `tipo_balon`, aunque su interfaz no existe
todavía, por petición expresa del usuario de cara al futuro.
**Resultado:** el modelo de balones refleja la realidad de dos tipos de
material independientes.

### Fase 11 (en curso) — Refinamiento de usabilidad
**Objetivo:** pulir puntos de fricción detectados por el propio usuario en
producción.
**Trabajo realizado:** rediseño de la edición de cancha en el panel de
pabellones — de una fila de campos sin etiquetar donde no era evidente que
hubiera que pulsar sobre el número para editar, a una tarjeta con etiquetas
explícitas por campo y un botón "Editar" visible.
**Resultado:** en curso al cierre de este documento.

### Hitos transversales: durante las fases anteriores se produjeron varias correcciones y decisiones arquitectónicas que modificaron el comportamiento del sistema y forman parte del conocimiento permanente del proyecto.

### Hito — Issue #8 · Bloqueo de perfiles inactivos

**Objetivo:** impedir que un entrenador desactivado pudiera seguir accediendo a la aplicación o utilizar los flujos de recuperación de contraseña.

**Cambios realizados:**
- Los perfiles con `activo = false` pasan a comportarse exactamente igual que un usuario inexistente desde el punto de vista externo.
- El login devuelve el mismo mensaje para credenciales incorrectas y perfiles desactivados.
- La recuperación de contraseña mantiene el mensaje de éxito aunque no envía ningún correo al perfil inactivo.
- Si un administrador desactiva a un entrenador con la aplicación abierta, `proxy.ts` invalida su sesión en la siguiente petición protegida.
- Se añadió la tabla `historial_intentos_acceso_bloqueado` para auditar estos intentos.

**Resultado:** se elimina la posibilidad de enumerar usuarios activos y queda trazabilidad completa de los accesos bloqueados.

### Hito — Issue #10 · Entrenamientos que cruzan medianoche

**Problema detectado:** el sistema rechazaba entrenamientos cuya hora de fin era numéricamente menor que la de inicio (por ejemplo, 23:30 → 00:30).

**Decisión adoptada:**
- Interpretar automáticamente la hora de fin como perteneciente al día siguiente.
- Calcular la duración real del entrenamiento en minutos.
- Mantener un límite máximo de 3 horas para los entrenamientos.

**Resultado:** la planificación nocturna funciona correctamente sin modificar la experiencia del usuario.

### Hito — Issue #80 · Nuevo sistema de cancelaciones

**Objetivo:** convertir la cancelación de entrenamientos en una operación reversible y accesible desde cualquier punto de la aplicación.

**Evolución:**
- Inicialmente solo podía cancelarse desde la pantalla de sesión.
- Se añadió la cancelación desde la lista de entrenamientos del día.
- Finalmente se incorporó al cuadrante semanal, tanto para sesiones materializadas como para ocurrencias futuras.

**Decisión relevante:** la historia original proponía ocultar las cancelaciones en el cuadrante del entrenador. Tras las pruebas se descartó porque impedía deshacer una cancelación realizada por error. Se decidió mostrar siempre la ocurrencia con el estado **Cancelado** y permitir el deshacer mientras el hueco permanezca libre.

**Resultado:** la cancelación pasa a formar parte de la operativa habitual del club sin pérdida de trazabilidad.

### Hito — Issue #99 · Emails de huecos libres y ocupados

**Objetivo:** informar automáticamente al resto de entrenadores cuando un entrenamiento libera o vuelve a ocupar una pista.

**Cambios realizados:**
- Se añadieron los correos "Hueco libre" y "Hueco ocupado".
- Los mensajes muestran día de la semana, fecha, rango horario y duración real del entrenamiento.
- La duración se calcula sobre la sesión concreta cuando existe, preservando la realidad histórica frente al horario habitual.

**Resultado:** cualquier entrenador conoce inmediatamente la disponibilidad de una pista sin necesidad de consultar el cuadrante.

### Hito — Épica #119 · Migración progresiva al driver PostgreSQL

**Objetivo:** desacoplar progresivamente la aplicación del SDK de Supabase y utilizar un driver PostgreSQL estándar (`pg`) para toda la lógica de servidor.

**Motivación:** reducir la dependencia de PostgREST, mejorar el control de las transacciones y preparar el proyecto para una arquitectura desacoplada del mecanismo `auth.uid()` propio de Supabase.

**Desarrollo de la épica:**

- **Techdebt #149:** incorporación de la infraestructura base (`pg`, pool de conexiones y transacciones).
- **Techdebt #150:** creación del mecanismo `app_current_user_id()` para desacoplar la lógica de negocio del contexto de autenticación de Supabase.
- **Techdebt #151:** migración del módulo de autenticación y gestión de entrenadores al driver PostgreSQL.
- **Techdebt #152:** migración de equipos y horarios.
- **Techdebt #153:** migración de pabellones y canchas.
- **Techdebt #154:** migración de la gestión de horarios planificados y de la importación/exportación CSV.
- **Techdebt #155:** migración completa del módulo del cuadrante semanal.

**Hallazgos relevantes durante la migración:**

- Las conexiones realizadas como propietario de la base de datos no aplican automáticamente las políticas RLS, por lo que fue necesario trasladar las comprobaciones de permisos al propio código servidor.
- El driver `pg` devuelve las columnas `date` y `timestamptz` como objetos `Date`, a diferencia de PostgREST, que las serializa como texto. Esto obligó a adaptar las comparaciones de fechas en los módulos migrados.
- Se adoptó un modelo de migración incremental por módulos, permitiendo convivir temporalmente el SDK de Supabase y el driver PostgreSQL sin interrumpir el desarrollo funcional.

**Resultado:** la mayor parte de la lógica de servidor utiliza ya PostgreSQL directo, mientras los módulos restantes continúan funcionando sobre Supabase hasta completar la transición.

### Hito — Techdebt #129 · Reestructuración de la documentación

**Problema detectado:** los documentos de proyecto mezclaban estado actual, historia y decisiones técnicas, dificultando tanto la lectura como el consumo de contexto por Claude Code.

**Decisión adoptada:**
- `CURRENT_STATE.md` pasa a describir únicamente el comportamiento vigente.
- La narrativa histórica se centraliza en `PROJECT_HISTORY.md`.
- La documentación técnica permanece en `ARCHITECTURE.md` y `DATABASE.md`.

**Resultado:** la documentación queda separada por responsabilidades, reduciendo el contexto permanente necesario para trabajar en nuevas conversaciones.

---

## 3. Decisiones arquitectónicas

### Stack tecnológico
- **Contexto:** elegir un stack productivo para un solo desarrollador, con
  coste cero y buen soporte de autenticación/almacenamiento.
- **Decisión:** Next.js (App Router) + TypeScript + Tailwind CSS en el
  frontend; Supabase (PostgreSQL + Auth + Storage) en el backend; Vercel para
  el despliegue (pendiente); Gmail SMTP + `nodemailer` para email.
- **Motivo:** Supabase da base de datos relacional, autenticación y
  almacenamiento de archivos en un único servicio gratuito, con RLS nativo de
  Postgres para seguridad a nivel de fila. Next.js App Router permite
  Server Components para evitar exponer lógica sensible al cliente.
- **Consecuencias:** toda la lógica de negocio compleja vive en funciones SQL
  `security definer`, no en el cliente — patrón repetido en todo el proyecto
  (balones, reasignaciones, conflictos de horario, cuadrante de entrenador).

### Row Level Security (RLS) en todas las tablas
- **Contexto:** distintos roles (admin, entrenador, segundo entrenador) con
  distinto acceso a los mismos datos.
- **Decisión:** RLS activo desde el esquema inicial en todas las tablas, sin
  excepción.
- **Motivo:** evitar que un entrenador pueda leer o modificar datos de
  sesiones ajenas directamente vía el cliente de Supabase.
- **Consecuencias:** cualquier operación que necesite ver "más" de lo que el
  RLS del usuario permite (por ejemplo, el cuadrante completo del club para
  un entrenador) requiere una función `security definer` diseñada
  explícitamente para exponer solo los campos necesarios — nunca se amplía la
  política de la tabla entera para resolver un caso puntual.

### `<img>` en vez de `next/image`
- **Contexto:** el optimizador de imágenes de Next.js devolvía error 400 al
  intentar mostrar el escudo del club.
- **Decisión:** usar la etiqueta `<img>` nativa para el escudo y cualquier
  imagen ya optimizada manualmente, en vez del componente `Image` de Next.
- **Motivo:** el paquete `sharp`, necesario para que el optimizador de
  imágenes de Next funcione, no está instalado en el proyecto.
- **Consecuencias:** se pierde la optimización automática (tamaños
  responsivos, carga diferida) para esas imágenes concretas — asumible porque
  son pocas y pequeñas. Queda documentado como solución de fondo alternativa
  instalar `sharp` si en el futuro se necesita el componente `Image`.

### Variables de color como CSS puro, no en `tailwind.config`
- **Contexto:** no se pudo confirmar con certeza si el proyecto usa
  Tailwind v3 (con `tailwind.config.js`) o v4 (sin archivo de configuración).
- **Decisión:** definir la paleta de marca como propiedades CSS en
  `:root` dentro de `globals.css`, y consumirlas en componentes con la
  sintaxis de valor arbitrario de Tailwind (`bg-[var(--verde-oscuro)]`).
- **Motivo:** este enfoque funciona igual en ambas versiones de Tailwind, sin
  arriesgarse a modificar un archivo de configuración que podría no existir
  o tener una sintaxis distinta.
- **Consecuencias:** los nombres de color no aparecen como utilidades cortas
  de Tailwind (`bg-verde-oscuro`), sino siempre como valor arbitrario — es
  intencional, no un descuido.

### Snapshot en el momento de creación, no recálculo retroactivo
- **Contexto:** varios datos (balones disponibles al crear una sesión, tipo
  de balón según la liga del equipo, duración de un entrenamiento) podrían
  cambiar después de que una sesión ya se haya creado.
- **Decisión:** todos estos valores se "fotografían" en el momento de crear
  el registro, y no se recalculan automáticamente si cambian sus datos de
  origen más adelante (salvo el recálculo explícito de balones disponibles
  mientras la sesión sigue sin confirmar, que es una excepción deliberada y
  acotada).
- **Motivo:** preserva la fidelidad histórica — por ejemplo, si un equipo
  cambia de tipo de liga a mitad de temporada, las estadísticas de balones
  perdidos de sus sesiones pasadas no deben reescribirse con efecto
  retroactivo.
- **Consecuencias:** cada tabla que necesita este comportamiento acumula sus
  propios campos "congelados" (`duracion_minutos`, `tipo_balon`,
  `balones_recibidos`), en vez de calcularlos siempre al vuelo por *join*.

### Funciones SQL robustas frente a nombres de restricción no verificables
- **Contexto:** dos migraciones fallaron porque asumían un nombre de función
  o de restricción que no coincidía con el real en la base de datos del
  usuario.
- **Decisión:** a partir de esos fallos, las migraciones que tocan
  restricciones existentes localizan el nombre real vía `pg_constraint` /
  `pg_get_constraintdef` en vez de asumirlo, y las funciones que cambian su
  tipo de retorno (tablas) se borran explícitamente con `DROP FUNCTION` antes
  de recrearse, en el mismo script.
- **Motivo:** evitar una segunda ronda de fallos y depuración cuando el
  entorno real difiere de lo asumido.
- **Consecuencias:** las migraciones posteriores a este punto son más
  defensivas y menos frágiles ante el estado real de la base de datos.

### Recursos gratuitos como restricción de diseño
- **Contexto:** proyecto de un club, sin presupuesto de infraestructura.
- **Decisión:** Supabase (plan gratuito), Vercel (plan gratuito), Gmail SMTP
  personal (gratuito) para todo el envío de correo.
- **Motivo:** mantener el coste operativo en cero mientras el volumen del
  club (~25 equipos) lo permita.
- **Consecuencias:** el remitente de los correos es una cuenta de Gmail
  personal, no un dominio propio del club — aceptado como limitación
  temporal, con "emails con remitente propio (dominio del club + Resend)"
  anotado en el backlog para cuando el club tenga dominio.

---

## 4. Requisitos funcionales

### Implementadas
- Autenticación (login, recuperación de contraseña, invitación de
  entrenadores por email).
- Generación automática de sesiones diarias a partir de horarios
  recurrentes.
- Registro de balones recibidos/perdidos por sesión, con historial de
  cambios (manual vs. automático).
- Entrenamiento puntual (fuera de horario recurrente), con comprobación de
  conflicto de cancha/horario.
- Cancelación de entrenamientos y nota de hora real distinta a la habitual.
- Segundo entrenador por equipo, con generación y visibilidad de sesiones
  propia.
- Reasignación de sesiones entre entrenadores, con histórico completo de
  eventos (`historial_reasignaciones`) y ranking de quién cede más.
- Incidencias con foto (Red, Poste, Material, Otra), asociadas a sesión,
  partido, o de forma independiente por pabellón/cancha.
- Notificación por email (HTML, foto incrustada) al gestor de material al
  crearse una incidencia.
- Panel de administración: gestión de equipos, pabellones, canchas,
  horarios recurrentes, entrenadores.
- Clasificación de equipos: tipo de liga (Federado, ADS, Nacional, Adultos),
  categoría, género (Masculino, Femenino, Mixto).
- Cuadrante semanal (admin y entrenador, este último de solo lectura), con
  navegación entre semanas y filtro por pabellón/cancha.
- Estadísticas de admin: balones perdidos, cumplimiento de registro,
  reasignaciones, comparativa por tipo de liga.
- Exportación/importación masiva de la plantilla semanal recurrente vía CSV
  (formato español), con validación fila a fila.
- Unicidad de nombre garantizada para equipos y perfiles.
- Duración real de cada entrenamiento (hora inicio + hora fin), con
  detección de conflicto de horario basada en solapamiento real.
- Dos tipos de balón (V4000/V5000) con inventario independiente por cancha,
  determinados automáticamente por el tipo de liga del equipo.
- Identidad visual de marca completa (colores del escudo, tipografía,
  escudo real) en toda la aplicación — vista de entrenador y panel de admin.
- Botón de cerrar sesión (entrenador y admin).
- Favicon con el escudo del club.

### Parcialmente implementadas
- **Partidos**: el modelo de datos existe (tabla `partidos`, incluyendo ya
  el campo `tipo_balon`), pero no hay ninguna pantalla para crear partidos,
  registrar balones entregados/devueltos, ni reportar incidencias asociadas
  a un partido salvo lo que ya reutiliza el formulario de incidencias
  genérico.
- **Notificaciones al gestor de material**: implementado por email; la vía
  más directa por Telegram está diseñada en la conversación pero no
  construida.

### Pendientes
- Interfaz completa de partidos (volcado de partidos en casa, balones
  entregados/devueltos).
- Notificación por Telegram.
- Exclusión de entrenamientos cancelados del cálculo de "sesión esperada sin
  registrar" en estadísticas.
- Aviso proactivo (email periódico) de sesiones no registradas.
- Separación de roles "gestor de material" / "gestor de entrenamientos".
- Remitente de email propio del club (dominio + Resend), en vez de Gmail
  personal.
- Despliegue en Vercel.
- Franja horaria total cedida por pabellón, con aviso si un horario
  recurrente se sale de ella.

---

## 5. Backlog heredado

### Prioridad alta
- **Despliegue en Vercel.** Motivo: es el único paso que falta para que la
  aplicación sea usable fuera del entorno de desarrollo local. Dependencias:
  configurar en Vercel las mismas variables de entorno que en `.env.local`
  (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY`, `SMTP_USER`, `SMTP_PASSWORD`), apuntando al
  mismo proyecto de Supabase ya en uso.
- **Interfaz de partidos.** Motivo: es la única funcionalidad del alcance
  original del MVP que queda completamente sin construir. Dependencias:
  reutiliza gran parte de la lógica ya construida para entrenamientos
  (balones, incidencias), incluyendo el campo `tipo_balon` ya preparado en
  la tabla `partidos`.

### Prioridad media
- **Separar "gestor de material" de "gestor de entrenamientos".** Motivo: hoy
  el rol `admin` concentra todo el control; si estas responsabilidades las
  acaba llevando gente distinta, hará falta un segundo rol con permisos más
  acotados (probablemente sin acceso a equipos/horarios). Dependencias:
  ninguna funcionalidad bloquea esto, pero afecta a la estructura de RLS de
  varias tablas.
- **Notificación por Telegram al gestor de material.** Motivo: aviso más
  directo e inmediato que el email (push al móvil), gratis y sin la
  complejidad de la API de WhatsApp Business. Dependencias: crear el bot con
  BotFather, obtener el `chat_id` del gestor de material, y enviar el
  mensaje desde la misma ruta API que ya envía el email de incidencias.
- **Estadísticas y entrenamientos cancelados.** Motivo: cancelar un
  entrenamiento con antelación se sigue contando como "sesión esperada sin
  registrar", como si el entrenador se hubiera olvidado. Dependencias:
  ajustar la consulta de estadísticas para excluir `estado = 'cancelada'`.
- **Aviso proactivo de sesiones no registradas** (email diario o semanal).
  Motivo: evita depender de que el gestor de material entre a mirar el panel
  por iniciativa propia.
- **Emails con remitente propio del club** (dominio + Resend). Motivo: los
  correos salen actualmente desde una cuenta de Gmail personal, no desde un
  remitente profesional del club. Dependencia: que el club consiga un
  dominio propio.

### Prioridad baja
- **Franja horaria total cedida por pabellón**, con aviso si un horario
  recurrente se sale de ella (por ejemplo, un entrenamiento programado
  después de que cierre el pabellón). Motivo: mejora de validación, no
  bloqueante — el sistema actual de duración libre + detección de
  solapamientos ya cubre lo esencial.

---

## 6. Ideas descartadas

- **Intervalos de tiempo fijos predefinidos por pabellón/cancha**, elegidos
  desde un catálogo al crear un horario recurrente, en vez de duración libre.
  *Por qué se descartó:* el usuario confirmó que el ayuntamiento cede cada
  pabellón entero por una franja horaria amplia (por ejemplo, "las tardes
  completas"), y es el propio club quien reparte ese tiempo entre pistas y
  equipos con libertad — no hay bloques externos fijos a los que ajustarse,
  así que un catálogo de intervalos habría añadido rigidez y un paso de
  configuración extra sin ningún beneficio real.
- **Margen fijo de 90 minutos para detectar conflictos de horario**
  (heurística original, antes de que existiera el campo de duración). *Por
  qué se descartó:* no se basaba en ningún dato real de duración, y producía
  falsos positivos (bloqueaba horarios que en la práctica no se solapaban).
  Sustituido por comparación de solapamiento real en cuanto se introdujo el
  campo de duración.
- **WhatsApp Business API** para las notificaciones de incidencias. *Por qué
  se descartó (de momento):* requiere verificación de cuenta de empresa,
  plantillas de mensaje pre-aprobadas por Meta, y tiene coste por mensaje
  superado un nivel gratuito limitado — mucho más complejo que el email ya
  implementado. Se dejó la puerta abierta a reconsiderarlo si el club decide
  asumir esa complejidad.
- **ntfy.sh** como alternativa de notificación push más simple que Telegram.
  *Por qué se descartó:* aunque es más ligero de integrar, Telegram se
  consideró más robusto y más conocido/fácil de instalar para el usuario
  final, así que se eligió Telegram como la vía a construir en el futuro.
- **Ampliar la política RLS de `sesiones`** para que cualquier entrenador
  pudiera leer todas las sesiones puntuales del club (necesario para el
  cuadrante). *Por qué se descartó:* habría expuesto campos sensibles
  (balones, incidencias) de sesiones ajenas. Sustituido por una función
  `security definer` que expone solo los campos estrictamente necesarios
  para el cuadrante.

---

## 7. Restricciones permanentes

- **Coste operativo cero**: Supabase, Vercel y Gmail SMTP en sus niveles
  gratuitos. Cualquier propuesta que implique coste recurrente (por ejemplo,
  WhatsApp Business API, Resend de pago) se plantea como decisión explícita
  al usuario, nunca se asume.
- **Idioma español** en toda la interfaz y en el propio código (nombres de
  funciones, variables, columnas de base de datos).
- **Fondos claros** como criterio de diseño explícito del usuario — la
  paleta de marca usa un verde muy claro como fondo general, nunca fondos
  oscuros.
- **Identidad visual basada en el escudo real del club**, no en un logo
  genérico o inventado.
- **RLS obligatorio en toda tabla nueva**; cualquier necesidad de acceso más
  amplio se resuelve con una función `security definer` acotada, nunca
  ampliando la política de la tabla completa.
- **Snapshot histórico**: los datos que dependen de una clasificación que
  puede cambiar con el tiempo (tipo de balón, duración, balones recibidos) se
  fijan en el momento de creación del registro y no se recalculan
  retroactivamente.
- **`<img>` nativo para imágenes ya optimizadas manualmente**, mientras
  `sharp` no esté instalado en el proyecto.
- **Sin tocar `tailwind.config`** para la paleta de marca; todo vía
  variables CSS y sintaxis de valor arbitrario, por la incertidumbre sobre
  la versión de Tailwind del proyecto.
- **Responsive estricto en toda la vista de entrenador (`app/entrenador/*`)**:
  ningún elemento visual (cabecera, texto, botón, badge) puede solaparse,
  ocultarse ni volverse ilegible en ancho de móvil — es el uso mayoritario
  real de esta sección. Cualquier cambio ahí debe probarse en anchos de
  móvil reales (320–414px), no solo en escritorio. Este criterio era
  históricamente menos crítico en el panel de administración
  (`app/admin/*`), de uso mayoritariamente en escritorio — pero desde la
  épica #377/issue #399, el Resumen de Administración (`/admin`) también se
  verifica explícitamente en anchos de móvil reales, con `BottomNav` propio
  (issue #321): no asumir que el resto de pantallas de Admin recibe el mismo
  nivel de cuidado móvil salvo que su propia issue lo confirme.

---

## 8. Glosario

| Término | Significado |
|---|---|
| **Cuadrante** | Vista de calendario (semanal, lunes-domingo) que mezcla entrenamientos recurrentes y puntuales, agrupados por pabellón y cancha. |
| **Horario recurrente** | Plantilla semanal sin fecha concreta ("los martes a las 17:00") que genera sesiones automáticamente cada semana mientras esté vigente. |
| **Entrenamiento puntual** | Sesión suelta, con fecha concreta, que no proviene de ningún horario recurrente. |
| **Sesión** | Registro de un entrenamiento concreto (recurrente generado o puntual), con sus balones, estado, y entrenador. |
| **Entrenador principal / secundario** | Cada equipo puede tener un entrenador principal (dueño habitual del horario) y uno secundario (ayuda o sustituye, visibilidad propia). |
| **Reasignar** | Ceder una sesión concreta a otro entrenador; queda registrado como evento en `historial_reasignaciones`. |
| **Tipo de liga** | Clasificación del equipo: Federado, ADS, Nacional, Adultos. Determina también qué tipo de balón usa (Nacional → V5000, resto → V4000). |
| **Balones V4000 / V5000** | Los dos tipos de balón del club. V5000 es exclusivo de los equipos de liga Nacional. Cada cancha lleva un inventario independiente de cada tipo. |
| **Balones disponibles** | Balones asignados a una cancha (de un tipo concreto) menos los perdidos en sesiones/partidos de ese mismo tipo. |
| **Incidencia** | Reporte de un problema (red, poste, material, u otra) en una instalación, opcionalmente con foto, asociado a una sesión, un partido, o de forma independiente. |
| **`foto_error`** | Campo que registra que un entrenador quiso adjuntar una foto a una incidencia pero no llegó a subirse correctamente — para no perder esa información aunque falle la subida. |
| **Gestor de material** | Rol administrativo (hoy fusionado con "admin") responsable de balones, incidencias y estadísticas. |
| **RLS (Row Level Security)** | Mecanismo de Postgres/Supabase que restringe qué filas puede ver o modificar cada usuario, según su rol e identidad. |
| **`security definer`** | Tipo de función SQL que se ejecuta con los permisos de quien la creó, no de quien la llama — usado para exponer justo la información necesaria sin ampliar el acceso general a una tabla. |
| **Snapshot** | Patrón de guardar un valor calculado en el momento de creación de un registro (duración, tipo de balón, balones recibidos), en vez de recalcularlo cada vez a partir de sus datos de origen. |

---

## 9. Inconsistencias detectadas

- **El `README.md` del proyecto sigue siendo el scaffold por defecto de
  `create-next-app`**, sin ninguna referencia al dominio real de la
  aplicación (gestión de balones, club de voleibol). No se ha podido
  contrastar contra él ningún nombre de pantalla, ruta o funcionalidad.
- **`CLAUDE.md` solo contiene una referencia a `AGENTS.md`**, y este a su vez
  es contenido autogenerado por Next.js (reglas del propio framework, no del
  proyecto) — ninguno de los dos documenta el dominio de negocio.
- **El código fuente real de la aplicación no está disponible en el Project**
  de esta conversación — todo el código (componentes `.tsx`, funciones SQL,
  rutas API) se ha ido entregando como archivos descargables a lo largo de la
  conversación, no se ha verificado contra un repositorio real. Este
  documento se basa en lo que se **entregó y se confirmó como correcto o
  instalado** por el usuario en el propio historial de la conversación, no en
  una inspección del código actualmente desplegado.
- **No hay garantía de que absolutamente todos los archivos entregados se
  hayan aplicado** al proyecto real del usuario — en la mayoría de los pasos
  el usuario confirmó explícitamente que un cambio funcionaba antes de
  continuar, pero no en todos (por ejemplo, tras la última entrega de
  `FilaCancha.tsx` no consta confirmación de instalación dentro de esta
  conversación).
- **El archivo `backlog_futuro.md`** mencionado repetidamente como registro
  vivo del backlog es, igual que el resto del código, un archivo de salida
  entregado al usuario — su contenido actual fuera de esta conversación no se
  puede verificar; la sección 5 de este documento reconstruye su último
  estado conocido dentro del historial.

---

## 10. Historia de la suite de tests

Relatos de incidentes de la suite, movidos desde `docs/TESTING.md` (techdebt #916) para que allí queden solo las reglas vigentes. Algunas cifras y valores son los de entonces: por ejemplo, la integración pasó después de `maxWorkers: 3` a `maxWorkers: 1`.

### Timeouts intermitentes (bugfix #264)

`npm run test` sufría timeouts intermitentes en 4 tests sin relación
aparente entre sí (login, restablecer contraseña, pantalla de sesión,
`generarSesiones`). La primera hipótesis (coste "en frío" del primer await
de cada archivo) quedó descartada al reproducirse el mismo timeout en
`generarSesiones.test.ts` corriendo la suite completa, incluso con el
margen de timeout ya ampliado a 25000ms.

**Causa raíz confirmada: contención real de paralelismo, no un coste
puntual.** Con `isolate: true` (default de Vitest), cada archivo de test
crea su propio registro de módulos — y los archivos que importan
`lib/db/pool.ts` (directa o indirectamente vía `conTransaccion`) creaban
así, cada uno, su propio `Pool` de `pg` sin límite de conexiones. Con hasta
8 hilos en paralelo (uno por CPU) ejecutando esos archivos a la vez contra
el Postgres local (sin pooler en local, a diferencia de Producción), las
conexiones se multiplicaban hasta acercarse al límite de `max_connections`
del servidor — confirmado con una consulta de diagnóstico: ya había 42
conexiones abiertas en reposo (servicios propios de Supabase local) antes
de arrancar ningún test. Esa misma saturación de las 8 CPUs por el proyecto
`integracion` dejaba sin CPU al proyecto `componentes` (que no toca red,
pero sí necesita CPU para el render de React/jsdom), explicando por qué los
3 tests de componentes también eran intermitentes sin tocar la BD.

**Solución adoptada:**

- `lib/db/pool.ts`: `max: 5` en el `Pool` — corrección pensada sobre todo
  para Producción (cada instancia serverless de Vercel es un proceso con
  su propio `Pool`; sin techo, se multiplican con el número de instancias
  concurrentes), que de paso reduce el techo de conexiones en los tests.
- `vitest.config.mts`: `maxWorkers: 3` en el proyecto `integracion` —
  limita cuántos archivos que hablan con la BD real corren a la vez.
  Vitest 5 exige `sequence.groupOrder` distinto entre proyectos con
  `maxWorkers` distinto, así que además `integracion` y `componentes` ya
  no corren a la vez (antes competían por las 8 CPUs; ahora uno después
  del otro), lo que también corrige la intermitencia de los 3 tests de
  componentes.
- El margen de timeout ampliado (`componentes`: 5000 → 10000ms;
  `integracion`: 15000 → 20000ms) se mantiene como colchón adicional.

**Resultado real, no solo teórico:** estas dos mejoras son correctas y
reducen la contención de verdad, pero **no eliminan el fallo del todo** en
esta máquina de desarrollo — se repitió `npm run test` varias veces tras
aplicarlas y `generarSesiones.test.ts` volvió a agotar el timeout una vez
más, justo al límite. Comprobado con `docker stats` y la carga de CPU de
Windows: el problema de fondo es que **Docker Desktop, sosteniendo los 11
contenedores del stack local de Supabase, ya consume una parte notable de
CPU en reposo** (varios contenedores al 20-30% cada uno sin ningún test
corriendo) en una máquina que además ya estaba al 78% de CPU global — algo
que ninguna configuración de Vitest puede corregir por sí sola.

**Mitigación pragmática final:** `retry: 1` en ese test concreto
(`tests/lib/generarSesiones.test.ts`), documentado en el propio test como
lo que es — un colchón ante contención de la máquina, no una corrección de
un bug de lógica.

Si estos timeouts intermitentes vuelven a aparecer con más frecuencia de
la que el `retry` puede absorber, no asumir que esto ya está resuelto —
hay que repasar el diagnóstico desde cero, probablemente mirando la carga
general de la máquina de desarrollo en ese momento, no solo el código.

---

### Coste de recrear jsdom por archivo (techdebt #270)

El proyecto `componentes` de `vitest.config.mts` recreaba jsdom una vez por
cada archivo de test (`isolate: true`, default de Vitest) — con 62 archivos
en `tests/components/**/*.test.tsx`, esa recreación era el 44% del tiempo
total de ese proyecto (120s de duración total, según el propio aviso de
Vitest).

**Solución adoptada:** `pool: 'vmThreads'` en el proyecto `componentes` —
crea jsdom una vez por *worker* en vez de una vez por archivo, manteniendo
el aislamiento por archivo (a diferencia de `isolate: false`, que además
comparte el registro de módulos entre archivos de un mismo worker). Se
descartó `isolate: false` por el riesgo de contaminación de estado entre
archivos que señalaba la propia issue — `tests/components/setup/setupTests.ts`
no guarda nada a nivel de módulo (solo hooks `beforeEach`/`afterEach`), así
que ese riesgo concreto no aplica aquí, pero `vmThreads` ya da la mayor
parte de la ganancia sin asumirlo.

No se tocó `pool` en el proyecto `integracion`: ese proyecto habla con
Supabase local por red (`environment: 'node'`, sin jsdom) y ya tiene su
propia historia de contención de conexiones (ver la sección de arriba,
bugfix #264) — mezclar un cambio de pool ahí habría sido una variable sin
evaluar, sin relación con el problema que resuelve esta issue.

**Resultado medido** (misma máquina, sin cambios en los tests): 120s → ~35s
en el proyecto `componentes` solo. Verificado sin contaminación entre
archivos con varias ejecuciones, incluida `--sequence.shuffle` con
distintas semillas — los 375 tests de `componentes` (893 de la suite
completa) pasan igual en cualquier orden.

### Acumulación de datos de prueba (techdebt #296, #368, #727 y feature #637)

- Al escribir o revisar un test que escriba en la base de datos, comprobar
  que no deja nada: contar las filas de las tablas afectadas antes y
  después de ejecutar ese fichero (feature #637 — así se encontraron miles
  de `personas`, `familias` y filas de auditoría acumuladas por 13
  ficheros que no las borraban, y 7 filas de auditoría por fichero que
  dejaba `crearUsuariosDePrueba()` al reescribir sin necesidad el hash de
  las contraseñas de los usuarios base).

Para limpiar lo que ya se acumuló en local antes de la feature #637:
`scripts/limpieza-datos-prueba-637.sql` (personas, familias, auditoría) y
`scripts/limpieza-datos-prueba-637-b.sql` (sesiones, intentos de acceso,
cancelaciones, equipos/temporadas/proveedores de prueba, historial de
sincronización, mensajes y alertas). Para los usuarios de prueba que dejaba
la limpieza cortada por el timeout antes de la techdebt #727:
`scripts/limpieza-datos-prueba-727.sql`. Los ejecuta la persona usuaria a
mano, nunca Claude Code — ver `CLAUDE.md`.

Desde la techdebt #727, `limpiar()` borra cada tipo **en lote** (un
`delete ... where id = any($1)` por tabla, en una transacción por tipo) en
vez de fila a fila, y solo llama a GoTrue (`admin.auth.admin.deleteUser`)
para los usuarios que siguen en `auth.users`. Antes, en serie, un fichero
con ~70 usuarios tardaba ~5 s solo en borrarlos; en la suite completa el
`afterAll` se pasaba del `hookTimeout` por defecto (10 s), el fichero salía
como fallido con todos sus tests en verde y los usuarios restantes quedaban
huérfanos. Ahora la limpieza del fichero más cargado tarda ~0,3 s, así que
no se sube el `hookTimeout`. Al añadir un tipo nuevo a `registroDeLimpieza()`,
borrarlo también en lote. `borrarUsuariosDePrueba()` nunca borra a los
usuarios base de `USUARIOS_PRUEBA`, aunque se le pasen.

Desde la #296, los tests de `tests/lib`, `tests/rpc` y `tests/api` borran al
terminar (`afterAll`) los `equipos`/`pabellones`/`incidencias` que crean —
antes se acumulaban para siempre en la base local, hasta hacerla ilegible
(más de 6000 equipos, más de 5000 pabellones, casi 1000 incidencias). Ver
`tests/setup/limpiezaDatosPrueba.ts` (`borrarEquipoDePrueba`,
`borrarPabellonDePrueba`, `registroDeLimpieza`).

Desde la feature #584, cada alta y baja de una persona (o de sus datos
personales) deja filas en `auditoria_datos_personales`.
`borrarUsuarioDePrueba` y `limpieza.persona()` las borran también, por
`persona_id`, con `borrarAuditoriaDePrueba()` (`tests/setup/seedUsuarios.ts`).
Un fichero que borre personas por su cuenta (sin esos helpers) debe llamar
a ese helper, o borrar la auditoría de su club de prueba (ver
`tests/rpc/rlsReal.test.ts`).

#### Por qué se registra la limpieza antes de cualquier `expect()` (techdebt #368)

Un dato de prueba (`crearPerfilDePrueba`, `crearEquipoDePrueba`,
`crearPabellonDePrueba`, `crearOperacionDePrueba`, ...) debe quedar marcado
para su borrado **en el mismo momento en que se crea**, nunca como última
línea del `it`. Si la limpieza se escribe al final del cuerpo del test y
CUALQUIER `expect()` intermedio falla, esa línea de limpieza no llega a
ejecutarse nunca y la fila queda huérfana en la base local para siempre —
exactamente así se acumularon, sin que ningún fichero incumpliera a
propósito la regla de la #296: 248 `operaciones`, 186 `equipos`, 164
`pabellones` y 30 `personas`/`usuarios` de prueba (issue #368).

Ese borrado, ahora real, expone una carrera que antes era imposible: varios
ficheros crean `horarios_planificados` con `entrenador_habitual_id =
principal@test.local` (el entrenador de pruebas compartido) y `dia_semana`
igual al día real de hoy — `asegurarSesionesDeHoy()`
(`lib/generarSesiones.ts`), que se apoya en `entrenador_habitual_id` sin
acotar por equipo, puede leer el horario de OTRO fichero en su `SELECT` y
fallar al `INSERT` la sesión si ese fichero borra su propia cancha/equipo
justo en medio (`maxWorkers: 3` del proyecto `integracion`, arriba). En
producción esto no puede ocurrir: `ON DELETE RESTRICT` bloquea borrar una
cancha/equipo mientras tenga un horario vigente — solo la limpieza de test
lo hace, a propósito, saltándose ese RESTRICT en su propio orden de borrado.

Por eso la corrección vive en el lado de test, no en `generarSesiones.ts`:
`borrarEquipoDePrueba`/`borrarPabellonDePrueba` reintentan ante un 23503
(foreign_key_violation), y `tests/lib/generarSesiones.test.ts` — el fichero
que de verdad ejercita el barrido, llamando a `asegurarSesionesDeHoy()`
directamente — usa un entrenador de usar-y-tirar propio
(`crearPerfilDePrueba`/`borrarUsuarioDePrueba` de `seedUsuarios.ts`, mismo
patrón que ya usaba `politicasLecturaAutenticados.test.ts`) en vez de
`principal@test.local`, así que ningún otro fichero puede crearle horarios
que ese barrido recoja: la carrera queda eliminada de raíz para ese
fichero, no solo mitigada.

`tests/lib/paginaEntrenadorHome.test.ts` sigue expuesta en un test
concreto ("las dos sesiones de hoy de un par fusionado"): necesita cargar
`PaginaEntrenador` autenticada como `entrenadorPrincipal` de verdad
(`accionComo`, que solo soporta los 4 usuarios fijos de
`USUARIOS_PRUEBA`), así que no puede aislarse con un entrenador propio sin
tocar también `accionComo`/`clienteComo` — fuera de alcance de la #296. Ese
`it` lleva `{ retry: 1 }` con el mismo criterio pragmático que el bugfix
#264. Si vuelve a fallar con más frecuencia de la que el retry absorbe, la
solución de fondo es la misma: dejar de compartir `principal@test.local`
como `entrenador_habitual_id` entre ficheros no relacionados.

### Fallos que parecían intermitentes y eran un error real (bugfix #394)

El 2026-09-23, `tests/lib/paginaEntrenadorHome.test.ts` fallaba de forma determinista entre la medianoche y las 2:00 de Madrid. La causa eran consultas de rango de fecha con límites sin desfase horario, interpretados por Postgres como UTC. De ahí la regla de `CLAUDE.md` §«Rangos de fecha en consultas SQL» y el aviso de `docs/TESTING.md` de mirar la hora antes de llamar intermitente a un fallo.
