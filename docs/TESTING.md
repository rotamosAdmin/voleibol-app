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