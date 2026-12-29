# Prompt para los mockups de la Fase 9 (análisis #344)

Uso recomendado: pega primero el bloque «CONTEXTO COMÚN» y adjunta 2-3 mockups
existentes como referencia de estilo (p. ej. `docs/mockups/Player/VistaJugador_Desktop.png`,
`docs/mockups/Staff/VentanaEntrenador_Desktop.png`,
`docs/mockups/users/responsive/F056_Admin_Mobile_More.png` y
`docs/mockups/components/mensajeEntrenador.png`). Después pide **una pantalla
cada vez** (bloques M1…M12), siempre en versión desktop (1440 px) y móvil
(390 px). Así el estilo no deriva entre pantallas.

Los mockups resultantes se guardan en esta misma carpeta
(`docs/mockups/notificaciones/`), con el número de pantalla en el nombre
(p. ej. `M1_PanelAvisos_Desktop.png`, `M1_PanelAvisos_Mobile.png`).

---

## CONTEXTO COMÚN (pegar siempre primero)

```
Vas a diseñar mockups de alta fidelidad para «Rotamos», una aplicación web
(instalable en el móvil) de gestión de un club de voleibol: Club Voleibol
Collado Villalba. Te adjunto pantallas ya existentes: el estilo debe ser
IDÉNTICO a ellas. No es un dashboard SaaS: es una aplicación deportiva
editorial e institucional.

Sistema de diseño obligatorio:
- Fondo general marfil #F5F5F0. Tarjetas y paneles blancos #FFFFFF.
- Cabecera superior verde institucional #0F5A2A con: escudo y nombre del
  club a la izquierda; a la derecha, icono de notificaciones (campana),
  «Patrocinadores» y el perfil (círculo blanco con iniciales en verde,
  nombre y rol debajo, flecha hacia abajo). En móvil, solo iconos y el
  círculo de iniciales.
- Títulos y cabeceras de módulo en Oswald, SIEMPRE EN MAYÚSCULAS. Texto,
  formularios, tablas, etiquetas y metadatos en Inter.
- Colores con significado, nunca decorativos: verde #0F5A2A identifica
  (club, enlaces, activo); amarillo #F2C230 solo para competición (partidos)
  y estados pendientes; rojo #D64545 cancelaciones y errores; verde
  #2E7D32 estados positivos; azul #2563EB informativo. Texto principal
  #111111, secundario #555555, líneas #D8D5CF.
- Radio máximo 8 px (4 px en general). Solo son redondos los avatares,
  los iconos dentro de un círculo y las insignias de estado tipo píldora.
- Bordes visibles de 1 px #D8D5CF. SIN sombras, salvo modales y menús
  desplegables (popovers).
- Iconos solo de la librería Lucide, en contorno (sin relleno), trazo fino
  (1.75), 16-20 px.
- Mucho espacio en blanco; la jerarquía la da la tipografía, no las cajas.
  No añadas tarjetas, rejillas, degradados, ilustraciones ni adornos que no
  aporten información.
- Botón primario: fondo verde #0F5A2A, texto blanco. Secundario: borde
  verde de 1 px, texto verde, fondo blanco.
- Campos de formulario: rótulo encima (Inter 14 px) y campo de 44 px de
  alto con borde de 1 px. Nada de controles flotantes en forma de píldora.
- Estado vacío: icono Lucide en círculo, título, una línea de descripción
  y, opcional, un botón.

Navegación según el rol:
- Administración y Entrenador, en desktop: barra lateral clara a la
  izquierda (iconos + texto, el activo resaltado en verde). En móvil:
  barra inferior de 4 iconos (Inicio, …, Más) y una pantalla «Más» con el
  resto de opciones.
- Deportista y Familia: pestañas horizontales bajo la cabecera, fondo
  blanco, la activa con una línea verde inferior. En móvil, las mismas
  pestañas con desplazamiento horizontal.

Roles de la app: Administrador, Secretaría, Director técnico, Responsable
de material, Entrenador, Deportista (14 años o más) y Familia (tutor de uno
o varios deportistas; los menores de 14 años no tienen cuenta).

Textos en español de España. Usa datos realistas de voleibol (equipos como
«Cadete Femenino A», «Juvenil Masculino», pabellones como «Pabellón
Kike Blas – Pista 2», fechas en formato «sáb 21 nov · 10:30»).

Entrega cada pantalla en dos imágenes: desktop (1440 px de ancho) y móvil
(390 px de ancho).
```

---

## Funcionalidades que deben cubrir los mockups

Contexto (no hace falta pegarlo): son las decisiones del análisis, en
`docs/DECISIONES.md` §«Comunicación y notificaciones».

- **Canales:** centro de avisos dentro de la app (siempre), push en el móvil
  y email. El email es de respaldo: solo a quien no tiene el push activo o lo
  pide; lo no urgente va en un resumen diario por persona y lo urgente (p. ej.
  una cancelación de hoy) sale al momento.
- **Avisos automáticos:** entrenamientos (cancelación, cambio de pista u hora,
  entrenamiento puntual nuevo), partidos (cambio de fecha, hora o pabellón,
  aplazamiento, convocatoria y desconvocatoria), mensaje nuevo (del entrenador,
  del club, en un evento, respuesta en una conversación) y operaciones e
  incidencias (para admin, director técnico y responsable de material, cada
  uno en lo suyo).
- **Preferencias:** cada persona elige, por tipo de aviso, push y/o email.
- **Comunicación:** comunicados del club, mensajes de equipo con histórico,
  mensajes en un entrenamiento o partido concreto y respuestas privadas
  (hilo solo entre quien responde y quien publicó).
- **Historial de envíos** para el administrador.
- **Dashboards «¿qué necesita mi atención ahora?»** para todos los roles.
- **Conservación:** avisos 90 días; mensajes, comunicados y respuestas hasta
  que se cierra la temporada siguiente.

---

## M1 · Campana y panel de avisos

```
Diseña el panel de avisos que se abre al pulsar la campana de la cabecera.

Desktop: un popover blanco (con sombra suave, es la única excepción)
anclado bajo la campana, de unos 400 px de ancho. Móvil: pantalla completa
con flecha de volver.

Contenido:
- La campana lleva un contador rojo pequeño con el número de avisos sin
  leer (p. ej. «3»). Con 0 no hay contador.
- Cabecera del panel: «AVISOS» (Oswald) y a la derecha el enlace «Marcar
  todo como leído».
- Lista de avisos, el más reciente arriba, agrupados por «Hoy», «Ayer» y
  «Anteriores». Cada fila: icono Lucide en círculo según el tipo
  (entrenamiento cancelado → Trash2 en rojo; cambio de pista → MapPin;
  partido → Swords en amarillo; convocatoria → ClipboardCheck; mensaje →
  MessageSquare; incidencia → TriangleAlert; entrenamiento puntual → Zap),
  título en negrita de una línea («Entrenamiento cancelado»), una línea de
  detalle («Cadete Femenino A · hoy 18:00 · Pabellón Kike Blas»), hora
  relativa a la derecha («hace 12 min») y un punto verde a la izquierda si
  no está leído (las leídas, en texto secundario y sin punto).
- Pulsar una fila lleva a lo que avisa (el entrenamiento, el partido, el
  mensaje).
- Pie: enlace «Ver todos los avisos» y, a la derecha, un icono de ajustes
  que lleva a las preferencias.
- Haz una segunda variante con el estado vacío: icono Bell en círculo,
  «Sin avisos», «Aquí verás los cambios de tus entrenamientos y partidos y
  los mensajes nuevos».

Muéstralo en el área de Deportista (pestañas) en desktop y móvil.
```

## M2 · Página «Avisos» (histórico completo)

```
Diseña la página completa de avisos (a la que lleva «Ver todos los avisos»).

- Encabezado de página: «AVISOS» (Oswald) y a la derecha el botón
  secundario «Marcar todo como leído».
- Filtro con rótulo «Tipo» y un desplegable de 44 px (Todos,
  Entrenamientos, Partidos, Mensajes, Operaciones e incidencias) y un
  interruptor «Solo sin leer».
- La misma lista que el panel M1 (icono en círculo, título, detalle, fecha
  y hora, punto de no leído), agrupada por día, con más espacio. Sin
  tarjetas por aviso: filas separadas por una línea de 1 px.
- Una nota discreta al final: «Los avisos se conservan 90 días».

Muéstrala en el área de Entrenador (barra lateral en desktop; barra
inferior en móvil, donde se llega desde la campana).
```

## M3 · Preferencias de notificaciones (en «Mi cuenta»)

```
Diseña la sección «NOTIFICACIONES» dentro de la página «Mi cuenta».

Bloque 1 — «Este dispositivo»:
- Estado del push en el dispositivo actual, con estas variantes (haz
  todas):
  a) Activado: icono BellRing verde, «Recibes avisos en este dispositivo»,
     botón secundario «Desactivar».
  b) Sin activar: icono BellOff, «Activa los avisos para enterarte al
     momento de cancelaciones y cambios», botón primario «Activar avisos».
  c) iPhone sin la app instalada: icono Smartphone, «Para recibir avisos
     en el iPhone, instala la app: Compartir › Añadir a pantalla de
     inicio», sin botón.
  d) Permiso bloqueado en el navegador: icono TriangleAlert, explicación
     de cómo desbloquearlo en los ajustes del navegador.

Bloque 2 — «Qué quieres recibir»:
- Una tabla sencilla: filas = tipos de aviso; columnas = «Push» y «Email»,
  con un interruptor (o casilla) en cada celda. Debajo de la tabla, una
  nota: «En la app siempre verás todos tus avisos en la campana».
- Filas para Deportista/Familia: Cancelaciones y cambios de
  entrenamiento · Cambios de partido y aplazamientos · Convocatorias ·
  Mensajes del entrenador · Comunicados del club · Respuestas a tus
  mensajes.
- Filas adicionales para Entrenador: Cambios en tus sesiones (reasignación,
  hueco libre) · Incidencias de tus equipos.
- Filas para Administración / Director técnico / Material: Nuevas
  operaciones e incidencias de tu ámbito · Conflictos de horario.
- Bajo la columna Email, una opción: «Recibir lo no urgente en un resumen
  diario» (interruptor), con la hora del resumen como texto secundario.

Botones al pie: «Descartar» (secundario) y «Guardar cambios» (primario).
Muéstralo en desktop y móvil (en móvil la tabla pasa a una lista: cada
tipo de aviso con sus dos interruptores debajo).
```

## M4 · Invitación a activar el push

```
Diseña la invitación previa a pedir el permiso del navegador para enviar
notificaciones (se muestra una vez tras iniciar sesión, en el móvil).

- Un aviso en la parte superior del contenido (no un modal a pantalla
  completa), fondo blanco, borde de 1 px, icono Bell en círculo verde,
  título «¿Te avisamos de los cambios?», texto «Cancelaciones, cambios de
  pista y convocatorias, al momento», botón primario «Activar» y enlace
  «Ahora no».
- Muéstralo sobre la pantalla de inicio de Familia en móvil.
```

## M5 · Comunicados del club (crear y gestionar)

```
Diseña la gestión de comunicados del club en el área de Administración.

Pantalla «COMUNICADOS» (entrada propia en la barra lateral, icono
Megaphone):
- Encabezado con el botón primario «Nuevo comunicado».
- Tabla: Título · Destinatarios (p. ej. «Todo el club», «Familias ·
  3 equipos») · Publicado (fecha) · Leído («42 de 118» con una barra fina
  de progreso) · Respuestas (número, si las admite) · menú ⋮ (Editar,
  Ver lecturas, Borrar).
- En móvil, la tabla pasa a filas apiladas.

Modal «NUEVO COMUNICADO» (con sombra, es modal):
- Campos: «Título», «Mensaje» (área de texto amplia), «Destinatarios» con
  tres opciones (Todo el club · Por rol: casillas Entrenadores, Familias,
  Deportistas · Por equipo: selector múltiple de equipos), interruptor
  «Permitir respuestas privadas» y una línea informativa «Se avisará a 118
  personas: 96 por push y 22 por email».
- Botones «Cancelar» y «Publicar».
```

## M6 · Mensajes de equipo con histórico (Entrenador)

```
Diseña la pantalla «MENSAJES AL EQUIPO» del Entrenador (icono
MessageSquare en la barra lateral). Hoy solo existe un mensaje vigente por
equipo; ahora se guardan todos.

- Selector de equipo arriba (rótulo «Equipo» + desplegable de 44 px) si
  entrena a varios.
- Botón primario «Nuevo mensaje».
- Lista de mensajes publicados, el más reciente arriba: fecha, texto (dos
  líneas, recortado), «Leído por 11 de 14» y número de respuestas
  privadas con un icono MessageCircle. El mensaje más reciente se marca
  como «Vigente» con una insignia verde.
- Pulsar un mensaje abre su detalle: texto completo, lista de quién lo ha
  leído y quién no (nombre del deportista; si es menor de 14, «Familia de
  …»), y acceso a las respuestas (ver M8).
- Modal «NUEVO MENSAJE»: área de texto, interruptor «Permitir respuestas
  privadas», «Publicar».
```

## M7 · Mensajes en la vista de Deportista / Familia

```
Diseña cómo ve los mensajes una familia con dos hijos en equipos
distintos.

1) En el inicio (dashboard): un bloque «MENSAJES» con el último mensaje
   sin leer de cada equipo y del club (autor, equipo, fecha, dos líneas de
   texto) y el enlace «Ver todos». Un comunicado del club lleva la
   etiqueta «Club» y uno del entrenador, el nombre del equipo.
2) Pestaña «Mensajes»: lista cronológica de comunicados del club,
   mensajes de equipo y mensajes de eventos, con filtro «De» (Todos, Club,
   y cada equipo/hijo). Los no leídos con punto verde. Al abrir uno: texto
   completo y, si admite respuestas, el botón secundario «Responder en
   privado».
```

## M8 · Conversación privada (respuestas)

```
Diseña el hilo privado entre una familia y el entrenador que publicó un
mensaje.

- Encima, el mensaje original (citado, fondo marfil, borde de 1 px) con
  su autor y fecha.
- Debajo, las respuestas en orden cronológico como filas sencillas
  (autor en negrita, fecha y hora en texto secundario, texto), sin
  «burbujas» de chat de colores. Las del usuario actual se alinean igual
  que las demás, solo cambia el nombre («Tú»).
- Campo de respuesta al pie (área de texto de 44 px que crece) y botón
  primario «Enviar».
- Texto de privacidad bajo el campo: «Solo lo verá Laura Gómez
  (entrenadora)».

Vista del entrenador: bandeja «RESPUESTAS» con la lista de hilos (nombre
de la familia o deportista, mensaje al que responde, último texto, fecha,
punto de no leído) y el hilo abierto a la derecha en desktop (dos
columnas) o en pantalla propia en móvil.
```

## M9 · Mensaje en un entrenamiento o partido

```
Diseña el bloque de mensaje dentro del detalle de un entrenamiento y del
detalle de un partido.

- Entrenador, en el detalle: bloque «MENSAJE PARA ESTE PARTIDO» con el
  texto vigente (p. ej. «Traed la equipación blanca y estad a las 9:45»)
  y un enlace «Editar»; si no hay, botón secundario «Añadir mensaje».
- Deportista/Familia, en el detalle del partido: el mismo bloque solo de
  lectura, con un icono MessageSquare, autor y hora de publicación.
- Muestra también cómo se marca en la tarjeta del partido de la lista
  (un pequeño icono MessageSquare junto a la hora) que hay un mensaje.
```

## M10 · Historial de envíos (Administración)

```
Diseña la pantalla «HISTORIAL DE AVISOS» de Administración (dentro de
Ajustes).

- Arriba, tres indicadores sobrios (número grande en Oswald + rótulo):
  «Emails hoy: 184 de 300» con una barra fina (amarilla a partir del 80 %,
  roja al llegar al tope), «Push enviados hoy: 612» y «Envíos fallidos
  (7 días): 3».
- Filtros (rótulo + campo de 44 px): Desde / Hasta (fechas), Tipo de
  aviso, Canal (Push, Email, Resumen diario), Estado (Enviado, Fallido,
  Sin enviar por tope).
- Tabla: Fecha y hora · Tipo · Asunto (p. ej. «Entrenamiento cancelado ·
  Cadete Femenino A») · Destinatarios (número, que despliega la lista) ·
  Canal · Estado (insignia: Enviado verde, Fallido rojo, Sin enviar por
  tope amarillo).
- Estado vacío con el componente de siempre.
- En móvil, la tabla pasa a filas apiladas y los filtros a un panel
  desplegable.
```

## M11 · Dashboards «¿qué necesita mi atención ahora?»

```
Diseña la evolución del inicio de cada rol con un bloque principal,
arriba del todo: «REQUIERE TU ATENCIÓN», una lista corta y priorizada de
lo que hay que hacer ahora (máximo 5 elementos y «Ver todo»). Cada
elemento: icono en círculo con el color de su significado, una frase de
acción («Confirma la asistencia al partido del sábado»), contexto en
texto secundario (equipo, fecha) y ChevronRight para ir a resolverlo.
Cuando no hay nada: «Todo al día» con un icono CircleCheck verde, sin
tarjeta llamativa. Debajo, el resto del inicio actual (próximo
entrenamiento, próximo partido, clasificación…) se mantiene.

Haz una versión por rol (desktop y móvil):
a) Administración (Resumen): incidencias y operaciones sin resolver,
   conflictos de horario, entrenamientos de esta semana sin entrenador,
   partidos sin pabellón, envíos fallidos de avisos, tope de emails cerca.
b) Entrenador (Hoy): asistencia de hoy sin registrar, convocatoria del
   próximo partido sin hacer, respuestas privadas sin leer, deportistas
   que no han respondido a la asistencia.
c) Deportista / Familia: responder asistencia pendiente, convocatoria
   nueva, cambios recientes (cancelación o cambio de pista de esta
   semana), mensajes y comunicados sin leer. En Familia con varios hijos,
   cada elemento lleva el nombre del hijo.
d) Director técnico y Responsable de material: operaciones e incidencias
   de su ámbito pendientes, ordenadas por antigüedad.
```

## M12 (opcional) · Emails de aviso y resumen diario

```
Diseña dos emails HTML de 600 px de ancho con el mismo estilo (cabecera
verde con el escudo y el nombre del club, títulos en mayúsculas, fondo
blanco, sin imágenes decorativas):
1) Aviso urgente: «ENTRENAMIENTO CANCELADO», datos en filas
   (Equipo, Fecha, Hora, Pabellón, Motivo) y botón «Ver en la app».
2) Resumen diario: «TU RESUMEN DEL DÍA», avisos agrupados por tipo
   (Partidos, Mensajes, Entrenamientos), cada uno en una línea con su
   enlace, y al pie «Cambia qué recibes en Mi cuenta › Notificaciones».
```
