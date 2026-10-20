# Rotamos

Aplicación web para gestionar clubes de voleibol. El primer club que la usa
es el **Club Voleibol Collado Villalba**; cada club tiene su propia
instalación (su proyecto de Supabase y su despliegue).

## Qué hace

- **Administración** (administrador, secretaría, director técnico,
  responsable de material): temporadas, equipos y plantillas; horarios y
  cuadrante de entrenamientos; partidos y competiciones sincronizadas con
  las federaciones (FMVB, RFEVB); ligas organizadas por el club; personas
  y familias; pabellones, canchas e inventario de balones; operaciones
  (incidencias, tareas, alertas, solicitudes); estadísticas y ajustes del
  club (identidad, colores, patrocinadores).
- **Entrenadores**: su día y su semana, entrenamientos (balones, cancelación,
  reasignación, checklist de cierre del pabellón), partidos y convocatorias,
  mensajes al equipo, asistencia y clasificación.
- **Deportistas y familias**: próximos entrenamientos y partidos, confirmar
  asistencia, su equipo y la clasificación.
- **Árbitros**: llevar los partidos de las ligas del club y su acta.
- **Web pública** estática con los partidos y la clasificación del club.

## Tecnología

Next.js (App Router) + React + TypeScript; PostgreSQL en Supabase (acceso
directo con `pg`, RLS con un rol propio, Storage para imágenes); identidad
propia (sin Supabase Auth); email por SMTP. Solo recursos gratuitos. Más
detalle en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) y las decisiones
en [`docs/DECISIONES.md`](docs/DECISIONES.md).

## Desarrollo local

Cada club tiene su fichero de entorno, `.env.local.<club>`, creado a partir
de [`.env.club.example`](.env.club.example). Para el desarrollo se usa un
club local (por ejemplo `.env.local.desa`, apuntando al Supabase local).

```bash
npm install
npm run dev:club -- desa
```

Abre [http://localhost:3000](http://localhost:3000).

**No uses `npm run dev` a secas:** lee `.env.local`, que puede apuntar a
Producción. `dev:club` comprueba que las URLs del fichero son del mismo
proyecto antes de arrancar. Las migraciones, la instalación de un club nuevo
y la CI están en [`docs/CI.md`](docs/CI.md) y
[`docs/INSTALACION_CLUB.md`](docs/INSTALACION_CLUB.md).

Tests: `npm run test:cambios` (los afectados por tus cambios) o `npm run test`
(la suite completa; necesita el Supabase local). Ver
[`docs/TESTING.md`](docs/TESTING.md).

## Documentación

Mapa completo en [`docs/README.md`](docs/README.md). Para trabajar en el
proyecto (ramas, issues, PR): [`docs/WORKFLOW.md`](docs/WORKFLOW.md).
