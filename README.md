# Gestión de balones · Club de Voleibol Collado Villalba

Aplicación web para el **Club de Voleibol Collado Villalba**: gestiona el
material (balones) compartido entre los equipos del club, que entrenan
repartidos en varios pabellones municipales, y da visibilidad a los
entrenadores y al gestor de material sobre cuántos balones hay en cada
cancha, cuáles se pierden, y qué incidencias (redes rotas, postes, material)
se reportan en las instalaciones.

- **Entrenadores**: registran balones recibidos/perdidos en cada
  entrenamiento (recurrente o puntual) y reportan incidencias, desde el
  móvil.
- **Administrador / gestor de material**: configura equipos, pabellones,
  canchas, horarios y entrenadores; revisa estadísticas, incidencias y el
  cuadrante completo de entrenamientos.

Construida con Next.js y Supabase (Postgres + Auth + RLS), usando
exclusivamente recursos gratuitos.

## Documentación

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — estructura del código,
  rutas, componentes y decisiones técnicas.
- [`docs/DATABASE.md`](docs/DATABASE.md) — esquema de base de datos, RLS,
  triggers y funciones.
- [`docs/PROJECT_HISTORY.md`](docs/PROJECT_HISTORY.md) — historia del
  proyecto: visión, usuarios objetivo y alcance del MVP.
- [`docs/CURRENT_STATE.md`](docs/CURRENT_STATE.md) — estado actual del
  desarrollo.
- [`docs/TODO.md`](docs/TODO.md) — backlog pendiente.

## Desarrollo local

```bash
npm install
npm run dev
```

Abre [http://localhost:3000](http://localhost:3000). Requiere un archivo
`.env.local` con las credenciales del proyecto de Supabase (ver
`docs/ARCHITECTURE.md` para las variables necesarias).
