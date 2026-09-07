# Base de datos y CI

## Sincronización con Producción

Cuando una tarea modifica SQL:

1. npm run db:sync
2. Desarrollar sobre Supabase local
3. Ejecutar tests
4. Aplicar el SQL en Producción
5. Actualizar docs/schema.sql

---

## CLI de Supabase

La versión utilizada por GitHub Actions debe coincidir con la dependencia del proyecto.

Al actualizar:

package.json

actualizar también:

.github/workflows/tests.yml

campo:

version:

---

## Motivo

Evitar divergencias entre:

- Producción
- Supabase local
- GitHub Actions