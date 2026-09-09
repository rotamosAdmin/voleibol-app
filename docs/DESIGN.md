# DESIGN.md
## Club Voleibol Collado Villalba · Sistema de diseño oficial

> Este documento define la identidad visual de toda la aplicación.
> Cualquier pantalla nueva debe parecer parte del mismo producto, no de un SaaS genérico.
>
> Fuente: épica #72. Implementado por primera vez en la issue #96
> (`lib/design/`, `components/ui/`, `layout/AppLayout`, ruta `/design-system`).

---

# 1. Principios de diseño

La aplicación debe transmitir cinco valores del club:

- Institucional
- Deportiva
- Clara
- Cercana
- Competitiva

La jerarquía visual se consigue mediante tipografía, espacio y líneas.
Nunca mediante exceso de tarjetas, sombras o colores.

---

# 2. Dirección visual

Inspiración:

- Federación deportiva
- The Athletic
- Nike Training
- Cartelería editorial

La interfaz debe sentirse como una herramienta oficial del club.

Características:

- Mucho espacio en blanco
- Bordes visibles
- Cabeceras potentes
- Tipografía condensada en títulos
- Color usado con intención

---

# 3. Paleta cromática

## Colores principales

Verde Club
#0F5A2A

Verde Lima
#8CC63F

Amarillo Competición
#F2C230

Negro Editorial
#111111

Marfil
#F5F5F0

## Neutros

Texto secundario
#555555

Línea
#D8D5CF

Superficie
#FFFFFF

## Estados

Éxito
#2E7D32

Advertencia
#F2C230

Error
#D64545

Información
#2563EB

Fuente única de verdad: `lib/design/colors.ts`. Los mismos valores están
declarados en `@theme` (`app/globals.css`) para generar las utilidades de
Tailwind (`bg-club`, `text-club`, `bg-marfil`, etc.). Si cambia un valor,
cambia en ambos sitios.

---

# 4. Tipografía

## Títulos

Anton u Oswald

Peso:
700–800

Siempre en mayúsculas.

Ejemplo:

CUADRANTE

EQUIPOS

ENTRENAMIENTO

**Decisión de implementación (issue #96):** se usa **Oswald**, ya integrada
en el proyecto (`--font-oswald`, `app/layout.tsx`). La migración a Anton se
evalúa por separado en la tech debt #201 — hasta que se resuelva, todo el
sistema de diseño usa Oswald.

## Texto

Inter

Pesos:

400 Regular

500 Medium

600 Semibold

Escala:

H1 42

H2 32

H3 24

Body 16

Small 13

Caption 11

Nunca utilizar tres tipografías distintas.

---

# 5. Espaciado

Sistema de 8 px.

4
8
12
16
24
32
40
48
64

No usar valores arbitrarios. Coincide con la escala por defecto de Tailwind
(múltiplos de 4px) — no hace falta redefinirla en `@theme`.

---

# 6. Bordes y radios

Radio base:
8 px (`rounded-lg` en Tailwind v4)

Radio pequeño:
4 px (`rounded`)

Nunca usar 16, 20 o 24 px.

Bordes:

1 px sólido #D8D5CF

Las sombras están desactivadas por defecto.

Solo pueden existir en:

- diálogos modales
- menús flotantes
- popovers

Y siempre muy sutiles.

---

# 7. Layout

Fondo global:
#F5F5F0

Las pantallas se estructuran en tres zonas:

1. Cabecera verde institucional
2. Navegación horizontal
3. Contenido blanco o marfil

Evitar tarjetas flotando sobre fondos grises.

Componente: `layout/AppLayout`.

---

# 8. Cabecera

Altura aproximada: 72 px

Incluye:

- Escudo
- Nombre del club
- Usuario
- Notificaciones

Fondo verde oscuro.

Nunca usar degradados.

Componente: `components/ui/AppHeader`. El icono de notificaciones solo se
muestra si el llamador pasa un manejador real — no existe todavía ninguna
funcionalidad de notificaciones en la aplicación (ver `docs/CURRENT_STATE.md`).

---

# 9. Navegación

Horizontal bajo la cabecera.

Tabs con:

- texto negro
- indicador inferior verde

Sin píldoras.

Correcto:

CUADRANTE | ENTRENAMIENTOS | EQUIPOS

Incorrecto:

[ Cuadrante ]

Componente: `components/ui/TopTabs`. Solo se usa en las pantallas de
Entrenador — el panel de Administrador mantiene su navegación lateral
(sidebar), ya existente antes de esta épica y confirmada como parte del
alcance del rediseño (ver la épica #72).

---

# 10. Tarjetas de entrenamiento

Una tarjeta representa un entrenamiento.

Estructura:

Hora (muy grande)

Equipo

Pabellón y pista

Entrenador

Material

Estado

El color identifica la categoría mediante una línea lateral de 4 px.

Nunca colorear toda la tarjeta.

Componente `TrainingCard`: se construye en la Fase 4.2 de la épica #72
(issue #203), no en esta issue.

---

# 11. Cuadrante semanal

Debe parecer una agenda deportiva.

Reglas:

- cuadrícula visible
- líneas finas
- categorías por color suave
- fines de semana diferenciados con trama ligera

No usar bloques muy saturados.

Componente `GridCalendar`: se construye en la Fase 4.2 de la épica #72
(issue #203), no en esta issue. Es el único CSS específico permitido fuera
de `components/ui`.

---

# 12. Tablas administrativas

Las tablas son el componente principal del administrador.

Cabecera:

Fondo marfil

Texto 12 px semibold

Filas:

44–52 px

Hover muy suave

Acciones alineadas a la derecha.

No convertir tablas en tarjetas.

Componente `DataTable`: se construye en la Fase 4.5 de la épica #72
(issue #206), no en esta issue.

---

# 13. Formularios

Label encima del campo.

Espaciado:

8 px

Estados:

Normal → borde gris

Focus → borde verde

Error → borde rojo

Helper → gris

Nunca usar sombras interiores.

Componente: `components/ui/FormField`.

---

# 14. Botones

## Primario

Fondo verde

Texto blanco

Altura 44 px

Radio 8

## Acción

Fondo amarillo

Texto negro

Para:

Crear entrenamiento

Nuevo equipo

Guardar

## Secundario

Blanco

Borde gris

Texto negro

## Texto

Sin borde.

Color verde.

Componentes: `components/ui/PrimaryButton` (con `tono="club"` para el
primario y `tono="accion"` para el amarillo) y
`components/ui/SecondaryButton`. El botón "Texto" no se ha construido
todavía — ninguna pantalla lo necesita aún; se añade cuando haga falta
(no crear variantes sin uso real).

---

# 15. Badges

Pequeños y funcionales.

Federado → Azul

Pendiente → Amarillo

Cancelado → Rojo claro

Planificado → Gris

Nunca usar badges decorativos.

Componente: `components/ui/StatusBadge`, con `tono` explícito — no traduce
el texto del estado de negocio al color por su cuenta, para no acoplarlo a
ningún vocabulario de dominio.

---

# 16. Iconografía

Lucide únicamente (`lucide-react`).

Tamaño habitual:

18–20 px

Los iconos acompañan acciones.

Nunca repetir un icono delante de todos los títulos.

---

# 17. Imágenes

Fotografía real del club.

Uso exclusivo en:

- Login
- Portada
- Vacíos de contenido

Aplicar overlay verde oscuro al 65–75%.

Nunca usar ilustraciones de IA.

**Implementado en la Fase 4.1 (issue #202):** `layout/AuthLayout.tsx` usa
`public/login-hero.png` (foto real de jugadoras/jugadores del club, aportada
como adjunto en la issue #202) como fondo del panel foto de login,
recuperación, restablecimiento y aceptación de invitación, con overlay
`bg-club/70`. Si ese archivo no existe en `public/`, el panel cae a
`bg-club` sólido (sin icono de imagen rota) — no depende de una imagen
genérica ni generada por IA.

---

# 18. Lo que NO debemos hacer

❌ rounded-2xl

❌ shadow-xl

❌ bg-green-50

❌ tarjetas dentro de tarjetas

❌ degradados

❌ glassmorphism

❌ iconos decorativos

❌ píldoras de navegación

❌ saturar con verde

---

# 19. Regla de oro

La información importante destaca por:

1. Tamaño tipográfico
2. Peso
3. Espacio
4. Líneas
5. Color

Nunca por añadir otra tarjeta.
