# API pública de liga: ejemplos de respuesta

Ejemplos de las tres rutas de la API pública de liga (feature #834; acta,
escudos, estado de la jornada, calendario e incomparecencia desde la feature
#966) para quien las consume. La referencia técnica está en `docs/ARCHITECTURE.md` §«API
pública de liga». Los nombres, ids y marcadores de este documento son
ficticios.

## Rutas

```
GET https://<dominio-del-club>/api/ligas/<liga>/<edicion>/jornadas
GET https://<dominio-del-club>/api/ligas/<liga>/<edicion>/resultados
GET https://<dominio-del-club>/api/ligas/<liga>/<edicion>/clasificacion
```

- Solo **dos** ids en la ruta: `<liga>` (id de la liga) y `<edicion>` (id de la
  temporada). Con un segmento de más o de menos, la ruta no existe y la
  respuesta es la página 404 en HTML, no JSON.
- Los dos ids salen de la URL del panel: `/admin/ligas/<liga>/<edicion>`.
- Pública, de solo lectura y sin autenticación. No tiene CORS: se llama desde
  un servidor, un script o un workflow, no desde el navegador de otra web.
- `Cache-Control: public, s-maxage=60, stale-while-revalidate=300`: un cambio
  puede tardar hasta un minuto en verse.
- `404` con `{ "error": "Liga o edición no encontrada" }` (JSON) si la liga o la
  edición no existen o los ids no son uuid. `200` con listas vacías si la
  edición aún no tiene datos.
- Ejemplo: `curl https://<dominio-del-club>/api/ligas/<liga>/<edicion>/clasificacion`.
- Los cambios del contrato son solo **aditivos**: un campo existente no cambia
  de nombre, tipo ni valor. Un consumidor debe ignorar los campos que no
  conozca.

## Acta y escudos (feature #966)

- **Acta:** cada partido de `/resultados` lleva `acta`, la URL absoluta de su
  página pública: `https://<dominio-del-club>/liga/acta/<id del partido>`.
  - Es HTML (`Content-Type: text/html; charset=utf-8`), se abre en cualquier
    navegador sin sesión, token ni cabeceras.
  - Es permanente: depende solo del `id` del partido. Si el acta se corrige,
    la misma URL muestra la versión al día.
  - Contiene los equipos, la hora de inicio y fin, los sets con los puntos uno
    a uno, los tiempos muertos de cada equipo y quién no se presentó. Ningún
    dato de personas (ni árbitros).
  - Solo existe con el partido `finalizado`: con otro estado (por ejemplo, si
    se reabre para corregirlo) la página responde 404 hasta que vuelva a
    finalizarse. Los partidos sin finalizar no salen en `/resultados`, así
    que ahí `acta` siempre trae URL.
- **Escudos:** cada equipo, en las tres rutas, lleva `escudo`: la URL absoluta
  del PNG del escudo de su club (`Content-Type: image/png`), o `null` si no
  tiene.
  - Pública, sin firma ni caducidad, con caché de un año.
  - Cada escudo nuevo es un fichero nuevo: **si el escudo cambia, cambia la
    URL**. Basta comparar la URL para saber si hay que refrescarlo.

## Valores de `estado`

Texto con exactamente estos cuatro valores (restricción
`liga_partidos_estado_check`):

| Valor | Significado | En `/jornadas` | En `/resultados` |
|-------|-------------|:---:|:---:|
| `pendiente` | Aún no ha empezado | sí | no |
| `en_curso` | Empezado; el árbitro anota los sets (marcador provisional) | sí | no |
| `finalizado` | Terminado, con marcador | sí | sí (el único) |
| `no_jugado` | Anulado: no puntúa y su cruce y su franja quedan libres | sí | no |

- Orden habitual: `pendiente` → `en_curso` → `finalizado`.
- Un `finalizado` puede volver a `en_curso` si se corrige el resultado, y un
  `no_jugado` puede reabrirse: el consumidor no debe dar por definitivo un
  `finalizado`.
- Un equipo que no se presenta deja el partido en `no_jugado` (anulado) o
  `finalizado` con sets 25-0, 25-0 («0-2 al ausente»). En ese segundo caso,
  `/resultados` lo indica en `incomparecencia.ausente` (id del equipo que
  faltó); en un partido jugado, `incomparecencia` es `null`.
- Tratar un valor desconocido como un caso por defecto, por si se añadieran más
  estados.

## Cabecera común

Las tres respuestas empiezan igual:

```json
{
  "liga": { "id": "11111111-1111-4111-8111-111111111111", "nombre": "Liga de Ejemplo" },
  "temporada": { "id": "22222222-2222-4222-8222-222222222222", "nombre": "2026/2027" },
  "reglas": {
    "setsPartido": 3,
    "puntosSet": 25,
    "puntosSetDecisivo": 15,
    "diferenciaMinima": 2,
    "duracionPartidoMin": 60
  }
}
```

## `/jornadas`

Los partidos llevan el estado, pero **no el marcador** (para eso, `/resultados`).
`partidos` puede venir vacío.

- `estado` de cada jornada: `programada` (ningún partido ha empezado),
  `en_juego` (alguno en curso, o unos jugados y otros pendientes) o
  `finalizada` (todos finalizados o anulados).
- `calendario`: la liga es solo ida, así que con N equipos tiene
  `crucesTotales` = N·(N−1)/2 enfrentamientos; `crucesProgramados` son los que
  ya están en alguna jornada (un partido anulado libera su cruce). Las
  jornadas se crean una a una: la API no conoce un número total de jornadas.

```json
{
  "liga": { "id": "11111111-1111-4111-8111-111111111111", "nombre": "Liga de Ejemplo" },
  "temporada": { "id": "22222222-2222-4222-8222-222222222222", "nombre": "2026/2027" },
  "reglas": { "setsPartido": 3, "puntosSet": 25, "puntosSetDecisivo": 15, "diferenciaMinima": 2, "duracionPartidoMin": 60 },
  "calendario": { "crucesTotales": 6, "crucesProgramados": 4 },
  "jornadas": [
    {
      "numero": 1,
      "fecha": "2026-10-25",
      "estado": "en_juego",
      "pabellon": { "nombre": "Pabellón Norte", "direccion": "Calle Mayor 1, 28000 Ciudad" },
      "partidos": [
        {
          "id": "aaaaaaaa-0000-4000-8000-000000000001",
          "hora": "10:00",
          "cancha": "Pista 1",
          "local":     { "id": "bbbbbbbb-0000-4000-8000-000000000001", "nombre": "Equipo A", "club": "Club A", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-0f3c…png" },
          "visitante": { "id": "bbbbbbbb-0000-4000-8000-000000000002", "nombre": "Equipo B", "club": "Club B", "escudo": null },
          "estado": "pendiente"
        },
        {
          "id": "aaaaaaaa-0000-4000-8000-000000000002",
          "hora": "10:00",
          "cancha": "Pista 2",
          "local":     { "id": "bbbbbbbb-0000-4000-8000-000000000003", "nombre": "Equipo C", "club": "Club C", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-7a21…png" },
          "visitante": { "id": "bbbbbbbb-0000-4000-8000-000000000004", "nombre": "Equipo D", "club": "Club D", "escudo": null },
          "estado": "finalizado"
        },
        {
          "id": "aaaaaaaa-0000-4000-8000-000000000003",
          "hora": "11:00",
          "cancha": "Pista 1",
          "local":     { "id": "bbbbbbbb-0000-4000-8000-000000000001", "nombre": "Equipo A", "club": "Club A", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-0f3c…png" },
          "visitante": { "id": "bbbbbbbb-0000-4000-8000-000000000003", "nombre": "Equipo C", "club": "Club C", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-7a21…png" },
          "estado": "en_curso"
        },
        {
          "id": "aaaaaaaa-0000-4000-8000-000000000004",
          "hora": "11:00",
          "cancha": "Pista 2",
          "local":     { "id": "bbbbbbbb-0000-4000-8000-000000000002", "nombre": "Equipo B", "club": "Club B", "escudo": null },
          "visitante": { "id": "bbbbbbbb-0000-4000-8000-000000000004", "nombre": "Equipo D", "club": "Club D", "escudo": null },
          "estado": "no_jugado"
        }
      ]
    }
  ]
}
```

## `/resultados`

Solo los partidos `finalizado`. Una jornada sin resultados sale con
`"resultados": []`. `sets` tiene los puntos de cada set jugado (2 o 3 con las
reglas del ejemplo) y `setsLocal`/`setsVisitante` los sets ganados. `acta` es
la URL de su acta pública e `incomparecencia`, quién no se presentó (el
segundo resultado del ejemplo).

```json
{
  "liga": { "id": "11111111-1111-4111-8111-111111111111", "nombre": "Liga de Ejemplo" },
  "temporada": { "id": "22222222-2222-4222-8222-222222222222", "nombre": "2026/2027" },
  "reglas": { "setsPartido": 3, "puntosSet": 25, "puntosSetDecisivo": 15, "diferenciaMinima": 2, "duracionPartidoMin": 60 },
  "jornadas": [
    {
      "numero": 1,
      "fecha": "2026-10-25",
      "resultados": [
        {
          "id": "aaaaaaaa-0000-4000-8000-000000000002",
          "local":     { "id": "bbbbbbbb-0000-4000-8000-000000000003", "nombre": "Equipo C", "club": "Club C", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-7a21…png" },
          "visitante": { "id": "bbbbbbbb-0000-4000-8000-000000000004", "nombre": "Equipo D", "club": "Club D", "escudo": null },
          "setsLocal": 2,
          "setsVisitante": 1,
          "sets": [
            { "local": 25, "visitante": 20 },
            { "local": 22, "visitante": 25 },
            { "local": 15, "visitante": 11 }
          ],
          "acta": "https://<dominio-del-club>/liga/acta/aaaaaaaa-0000-4000-8000-000000000002",
          "incomparecencia": null
        },
        {
          "id": "aaaaaaaa-0000-4000-8000-000000000005",
          "local":     { "id": "bbbbbbbb-0000-4000-8000-000000000001", "nombre": "Equipo A", "club": "Club A", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-0f3c…png" },
          "visitante": { "id": "bbbbbbbb-0000-4000-8000-000000000002", "nombre": "Equipo B", "club": "Club B", "escudo": null },
          "setsLocal": 2,
          "setsVisitante": 0,
          "sets": [
            { "local": 25, "visitante": 0 },
            { "local": 25, "visitante": 0 }
          ],
          "acta": "https://<dominio-del-club>/liga/acta/aaaaaaaa-0000-4000-8000-000000000005",
          "incomparecencia": { "ausente": "bbbbbbbb-0000-4000-8000-000000000002" }
        }
      ]
    }
  ]
}
```

## `/clasificacion`

Puntuación: 3 por ganar 2-0, 2 por ganar 2-1, 1 por perder 1-2 y 0 por perder
0-2 (`ganados3`, `ganados2`, `perdidos1`, `perdidos0`). Los equipos empatados
comparten posición y la siguiente salta tantas como empatados (1, 1, 3). Una
edición sin partidos jugados devuelve todos los equipos con ceros y la
posición 1.

```json
{
  "liga": { "id": "11111111-1111-4111-8111-111111111111", "nombre": "Liga de Ejemplo" },
  "temporada": { "id": "22222222-2222-4222-8222-222222222222", "nombre": "2026/2027" },
  "reglas": { "setsPartido": 3, "puntosSet": 25, "puntosSetDecisivo": 15, "diferenciaMinima": 2, "duracionPartidoMin": 60 },
  "clasificacion": [
    {
      "posicion": 1,
      "equipo": { "id": "bbbbbbbb-0000-4000-8000-000000000003", "nombre": "Equipo C", "club": "Club C", "escudo": "https://<proyecto>.supabase.co/storage/v1/object/public/club/escudo-7a21…png" },
      "puntos": 2, "jugados": 1, "ganados": 1, "perdidos": 0,
      "ganados3": 0, "ganados2": 1, "perdidos1": 0, "perdidos0": 0,
      "setsFavor": 2, "setsContra": 1, "puntosFavor": 62, "puntosContra": 56
    },
    {
      "posicion": 2,
      "equipo": { "id": "bbbbbbbb-0000-4000-8000-000000000004", "nombre": "Equipo D", "club": "Club D", "escudo": null },
      "puntos": 1, "jugados": 1, "ganados": 0, "perdidos": 1,
      "ganados3": 0, "ganados2": 0, "perdidos1": 1, "perdidos0": 0,
      "setsFavor": 1, "setsContra": 2, "puntosFavor": 56, "puntosContra": 62
    }
  ]
}
```

## Cruzar las tres respuestas

- El `id` de cada equipo es el del participante en la edición: es estable
  dentro de ella y sirve para unir `/jornadas`, `/resultados` y
  `/clasificacion`.
- No hay una lista de equipos aparte: se obtiene de los partidos o de la
  clasificación.
- El `id` de un partido es el mismo en `/jornadas`, en `/resultados` y en la
  URL de su acta.
