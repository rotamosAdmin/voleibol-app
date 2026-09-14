# Estrategia de pruebas

## Durante el desarrollo

### Componentes React

Ejecutar únicamente:

npm run test:ui

Incluye:

- tests/components

---

### SQL o rutas API

Ejecutar:

npm run test:db

Incluye:

- tests/rpc
- tests/api

---

### Alcance mixto

Ejecutar:

npm run test

---

## Antes de hacer commit

Siempre ejecutar la suite completa:

npm run test

Nunca sustituir esta comprobación por test:db o test:ui.

Además verificar:

- Criterios de aceptación
- CURRENT_STATE.md
- ARCHITECTURE.md
- DATABASE.md
- TODO.md

Si hubo cambios SQL, comprobar también docs/schema.sql.

---

## Timeouts intermitentes (bugfix #264)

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