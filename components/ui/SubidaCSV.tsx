'use client'

import { useState } from 'react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import ResultadoImportacionCSV, { type ResultadoImportacion } from '@/components/ui/ResultadoImportacionCSV'

/**
 * Subida de un CSV a una ruta de importación y resultado fila a fila: el
 * selector de archivo, el botón «Importar» y `ResultadoImportacionCSV`. Lo
 * usan las importaciones de horarios y de deportistas (techdebt #908); cada
 * pantalla pone encima sus columnas y su plantilla. Se coloca dentro de un
 * contenedor con `gap`: devuelve dos bloques hermanos.
 */
export default function SubidaCSV({ url }: { url: string }) {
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

    const respuesta = await fetch(url, {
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
    <>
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
    </>
  )
}
