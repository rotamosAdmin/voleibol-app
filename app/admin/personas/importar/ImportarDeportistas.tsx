'use client'

import { useState } from 'react'
import Link from 'next/link'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import ResultadoImportacionCSV, { type ResultadoImportacion } from '@/components/ui/ResultadoImportacionCSV'
import { descargarCSV } from '@/lib/csv'
import { COLUMNAS_IMPORTAR_DEPORTISTAS, PLANTILLA_IMPORTAR_DEPORTISTAS } from '@/lib/deportista/importarDeportistas'
import { POSICIONES } from '@/lib/posicionesDeportista'
import { EDAD_MINIMA_CUENTA_PROPIA } from '@/lib/fechaNacimiento'

/**
 * Alta masiva de deportistas por CSV (feature #637) — misma composición que
 * la importación de horarios (`/admin/cuadrante/importar`): columnas y
 * plantilla, subida del archivo y resultado fila a fila.
 */
export default function ImportarDeportistas() {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<ResultadoImportacion | null>(null)

  async function importar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!archivo) {
      setError('Elige un archivo CSV.')
      return
    }

    setError(null)
    setResultado(null)
    setProcesando(true)

    const contenidoCSV = await archivo.text()

    const respuesta = await fetch('/api/importar-deportistas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contenidoCSV }),
    })

    const datos = await respuesta.json()
    setProcesando(false)

    if (!respuesta.ok) {
      setError(datos.error ?? 'No se ha podido procesar el archivo.')
      return
    }

    setResultado(datos)
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/personas" className="text-xs font-body text-text-secondary hover:underline">
          ← Volver a Personas
        </Link>
        <div className="mt-2">
          <PageHeader
            titulo="Importar deportistas"
            subtitulo="Sube un CSV con un deportista por fila. Los equipos deben existir ya en la app — si algún nombre no coincide exactamente, esa fila fallará."
          />
        </div>
      </div>

      <div className="rounded-lg border border-line bg-surface p-4">
        <p className="text-sm font-medium font-body text-ink mb-2">
          Columnas que debe tener el CSV (con esos nombres exactos):
        </p>
        <code className="block overflow-x-auto rounded bg-marfil px-3 py-2 text-xs font-body text-ink">
          {COLUMNAS_IMPORTAR_DEPORTISTAS.join(';')}
        </code>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5 text-xs font-body text-text-secondary">
          <li>
            Solo <code>nombre</code> y <code>apellido1</code> son obligatorios; el resto de columnas se pueden dejar
            vacías.
          </li>
          <li>
            <code>fecha_nacimiento</code>: año (<code>2012</code>) o fecha completa (<code>01/07/2012</code>). Sin fecha,
            pon <code>sí</code> en <code>mayor_de_14</code> si ya ha cumplido {EDAD_MINIMA_CUENTA_PROPIA} años.
          </li>
          <li>
            <code>email</code> o <code>sí</code> en <code>crear_cuenta</code> crean la cuenta de acceso. El nombre de
            usuario lo genera la app (nombre.apellidos, p. ej. <code>maria.pergom</code>) y aparece en el resultado. Con
            email se envía la invitación; sin email, su contraseña temporal aparece una sola vez en el resultado. Un
            menor de {EDAD_MINIMA_CUENTA_PROPIA} años no puede tener cuenta.
          </li>
          <li>
            <code>dorsal</code>, <code>posicion_principal</code> y <code>otras_posiciones</code> (separadas por comas)
            solo con <code>equipo</code>. Posiciones: {POSICIONES.map((p) => p.etiqueta).join(', ')}.
          </li>
          <li>
            <code>capitania</code> (opcional, también solo con <code>equipo</code>): <code>capitán</code>/<code>capitana</code>{' '}
            (o <code>C</code>) o <code>subcapitán</code>/<code>subcapitana</code> (o <code>SC</code>). Un equipo tiene como mucho
            un capitán y un subcapitán: si el cargo ya está ocupado, la fila da error.
          </li>
          <li>
            Si ya existe una persona con el nombre y apellidos iguales o casi iguales (p. ej. una entrenadora que también
            juega, aunque haya una errata), o se repite dentro del archivo, la fila da error: dala de alta a mano desde &quot;Nuevo deportista&quot;, que deja
            añadirle el rol de deportista o crearla igualmente si es otra persona.
          </li>
        </ul>
        <p className="mt-2 text-xs font-body text-text-secondary">
          Usa punto y coma (;) como separador — es el formato que reconoce Excel en español.
        </p>
        <SecondaryButton
          type="button"
          onClick={() => descargarCSV('plantilla_deportistas_ejemplo.csv', PLANTILLA_IMPORTAR_DEPORTISTAS)}
          className="mt-3 h-9 px-3 text-xs"
        >
          Descargar plantilla de ejemplo (con {PLANTILLA_IMPORTAR_DEPORTISTAS.length - 1} filas de muestra)
        </SecondaryButton>
      </div>

      <form onSubmit={importar} className="rounded-lg border border-line bg-surface p-4">
        <label className="mb-3 block w-full cursor-pointer rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm font-body text-text-secondary hover:border-club hover:bg-marfil">
          {archivo ? (
            <span className="font-medium text-club">{archivo.name}</span>
          ) : (
            'Haz clic aquí para elegir el archivo CSV'
          )}
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
            className="hidden"
          />
        </label>
        {error && <p className="mb-3 text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="submit" disabled={procesando || !archivo} className="h-9 px-4 text-sm">
          {procesando ? 'Procesando…' : 'Importar'}
        </PrimaryButton>
      </form>

      {resultado && <ResultadoImportacionCSV resultado={resultado} />}
    </div>
  )
}
