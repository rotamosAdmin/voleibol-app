#!/usr/bin/env bash
# Solo para GitHub Actions (.github/workflows/tests.yml, techdebt #898): comprueba
# que docs/schema.sql coincide con lo que dejan las migraciones.
#
# Vuelca el esquema `public` de la base recién migrada con el mismo comando
# que docs/CI.md (paso 6), normaliza los dos lados (normalizarEsquema.mjs) y
# los compara. Si difieren, falla con el diff.
#
# `supabase db dump` hace el `pg_dump` en un contenedor que descarga el CLI:
# esa descarga sufre los mismos límites de los registros que la imagen de
# Postgres (ver arrancarPostgres.sh), así que se reintenta.
#
# Uso: comprobarEsquema.sh   (requiere DATABASE_URL)
set -u

directorio="$(mktemp -d)"
volcado="$directorio/volcado.sql"

for intento in 1 2 3; do
  echo "Intento $intento: supabase db dump"
  if npx supabase db dump --schema public --db-url "$DATABASE_URL" -f "$volcado"; then
    break
  fi
  rm -f "$volcado"
  [ "$intento" -lt 3 ] && sleep $((intento * 20))
done

if [ ! -s "$volcado" ]; then
  echo "::error::No se pudo volcar el esquema con supabase db dump."
  exit 1
fi

aqui="$(dirname "$0")"
node "$aqui/normalizarEsquema.mjs" "$volcado" "$directorio/generado.sql"
node "$aqui/normalizarEsquema.mjs" docs/schema.sql "$directorio/versionado.sql"

if ! diff -u "$directorio/versionado.sql" "$directorio/generado.sql"; then
  echo "::error file=docs/schema.sql::docs/schema.sql no coincide con las migraciones: regenera docs/schema.sql (docs/CI.md, paso 6)."
  exit 1
fi
echo "docs/schema.sql coincide con las migraciones."
