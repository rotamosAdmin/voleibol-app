#!/usr/bin/env bash
# Solo para GitHub Actions (.github/workflows/tests.yml, techdebt #912): arranca
# la imagen supabase/postgres en el contenedor `postgres`, puerto 54322.
#
# La misma imagen está en tres registros y se prueban por turnos, con
# reintentos: los runners de GitHub comparten IPs y cualquiera de ellos puede
# rechazar la descarga ("toomanyrequests" de ghcr.io, "Data limit exceeded" de
# public.ecr.aws para descargas anónimas). ghcr.io va primero porque el job se
# autentica en él con el GITHUB_TOKEN.
#
# Uso: arrancarPostgres.sh <versión>   (p. ej. 17.6.1.166)
set -u

version="$1"
registros=(ghcr.io/supabase/postgres docker.io/supabase/postgres public.ecr.aws/supabase/postgres)

for intento in 1 2 3; do
  for registro in "${registros[@]}"; do
    imagen="$registro:$version"
    echo "Intento $intento: $imagen"
    if docker pull -q "$imagen"; then
      exec docker run -d --name postgres -e POSTGRES_PASSWORD=postgres -p 54322:5432 "$imagen"
    fi
  done
  sleep $((intento * 20))
done

echo "No se pudo descargar $version de ningún registro." >&2
exit 1
