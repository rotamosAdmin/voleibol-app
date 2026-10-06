'use client'

import { useState } from 'react'
import Link from 'next/link'
import PageHeader from '@/components/ui/PageHeader'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import ResultadoImportacionCSV, { type ResultadoImportacion } from '@/components/ui/ResultadoImportacionCSV'
import { descargarCSV } from '@/lib/csv'

export default function PaginaImportarHorarios() {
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

    const respuesta = await fetch('/api/importar-horarios', {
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

  function descargarPlantillaEjemplo() {
    const cabecera = 'equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador'
    const ejemplo1 = 'Infantil A ADS;Martes;17:00;18:30;Pabellón Norte;Pista 1;Ana Ruiz'
    const ejemplo2 = 'Cadete Masculino;Jueves;18:00;19:30;Pabellón Sur;Pista única;Marcos Díaz'
    descargarCSV('plantilla_horarios_ejemplo.csv', [cabecera, ejemplo1, ejemplo2])
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/cuadrante" className="text-xs font-body text-text-secondary hover:underline">
          ← Volver al cuadrante
        </Link>
        <div className="mt-2">
          <PageHeader
            titulo="Importar horarios"
            subtitulo="Sube un CSV con la plantilla semanal. Los equipos, pabellones/canchas y entrenadores deben existir ya en la app — si algún nombre no coincide exactamente, esa fila fallará."
          />
        </div>
      </div>

      <div className="rounded-lg border border-line bg-surface p-4">
        <p className="text-sm font-medium font-body text-ink mb-2">
          Columnas que debe tener el CSV (en este orden, con esos nombres exactos):
        </p>
        <code className="block overflow-x-auto rounded bg-marfil px-3 py-2 text-xs font-body text-ink">
          equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador
        </code>
        <p className="mt-2 text-xs font-body text-text-secondary">
          Ejemplo de fila: <code>Infantil A ADS;Martes;17:00;18:30;Pabellón Norte;Pista 1;Ana Ruiz</code>
        </p>
        <p className="mt-1 text-xs font-body text-text-secondary">
          Usa punto y coma (;) como separador — es el formato que reconoce Excel en español.
        </p>
        <SecondaryButton type="button" onClick={descargarPlantillaEjemplo} className="mt-3 h-9 px-3 text-xs">
          Descargar plantilla de ejemplo (con 2 filas de muestra)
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
