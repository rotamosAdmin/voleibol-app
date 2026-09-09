'use client'

import { useState } from 'react'
import Link from 'next/link'

type Resultado = { fila: number; estado: 'ok' | 'aviso' | 'error'; mensaje: string }

export default function PaginaImportarHorarios() {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ total: number; ok: number; avisos: number; errores: number; resultados: Resultado[] } | null>(null)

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
    const contenido = '\uFEFF' + [cabecera, ejemplo1, ejemplo2].join('\r\n')

    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const enlace = document.createElement('a')
    enlace.href = url
    enlace.download = 'plantilla_horarios_ejemplo.csv'
    enlace.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div>
      <Link href="/admin/cuadrante" className="text-xs text-gray-500 hover:underline">← Volver al cuadrante</Link>

      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-1 mt-2">
        Importar horarios planificados
      </h2>
      <p className="text-sm text-gray-500 mb-6">
        Sube un CSV con la plantilla semanal. Los equipos, pabellones/canchas y entrenadores
        deben existir ya en la app — si algún nombre no coincide exactamente, esa fila fallará.
      </p>

      <div className="bg-white border border-[#DCEAD1] rounded-xl p-4 mb-6">
        <p className="text-sm font-medium mb-2">Columnas que debe tener el CSV (en este orden, con esos nombres exactos):</p>
        <code className="text-xs bg-gray-50 rounded-md px-3 py-2 block overflow-x-auto">
          equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador
        </code>
        <p className="text-xs text-gray-500 mt-2">
          Ejemplo de fila: <code>Infantil A ADS;Martes;17:00;18:30;Pabellón Norte;Pista 1;Ana Ruiz</code>
        </p>
        <p className="text-xs text-gray-400 mt-1">
          Usa punto y coma (;) como separador — es el formato que reconoce Excel en español.
        </p>
        <button
          type="button"
          onClick={descargarPlantillaEjemplo}
          className="inline-block mt-3 text-xs text-[var(--verde-oscuro)] border border-[var(--verde)] rounded-full px-3 py-1.5 hover:bg-[var(--verde-claro)] transition-colors"
        >
          Descargar plantilla de ejemplo (con 2 filas de muestra)
        </button>
      </div>

      <form onSubmit={importar} className="bg-white border border-[#DCEAD1] rounded-xl p-4 mb-6">
        <label className="block w-full text-center text-sm border border-dashed border-gray-300 rounded-lg px-3 py-4 mb-3 cursor-pointer hover:bg-[var(--verde-claro)] hover:border-[var(--verde)] text-gray-600 transition-colors">
          <span aria-hidden="true">📎</span>{' '}
          {archivo ? (
            <span className="font-medium text-[var(--verde-oscuro)]">{archivo.name}</span>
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
        {error && <p className="text-sm text-[var(--rojo)] mb-3">{error}</p>}
        <button
          type="submit"
          disabled={procesando || !archivo}
          className="bg-[var(--verde-oscuro)] text-white rounded-md px-4 py-2 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
        >
          {procesando ? 'Procesando…' : 'Importar'}
        </button>
      </form>

      {resultado && (
        <div>
          <div className="flex gap-3 mb-4">
            <div className="bg-white border border-[#DCEAD1] rounded-xl px-4 py-3">
              <p className="text-xs text-gray-500">Total de filas</p>
              <p className="font-display text-2xl font-semibold">{resultado.total}</p>
            </div>
            <div className="bg-white border border-[#DCEAD1] rounded-xl px-4 py-3">
              <p className="text-xs text-gray-500">Creadas correctamente</p>
              <p className="font-display text-2xl font-semibold text-[var(--verde-oscuro)]">{resultado.ok}</p>
            </div>
            <div className="bg-white border border-[#DCEAD1] rounded-xl px-4 py-3">
              <p className="text-xs text-gray-500">Creadas con aviso</p>
              <p className={`font-display text-2xl font-semibold ${resultado.avisos > 0 ? 'text-amber-600' : ''}`}>
                {resultado.avisos}
              </p>
            </div>
            <div className="bg-white border border-[#DCEAD1] rounded-xl px-4 py-3">
              <p className="text-xs text-gray-500">Con errores</p>
              <p className={`font-display text-2xl font-semibold ${resultado.errores > 0 ? 'text-[var(--rojo)]' : ''}`}>
                {resultado.errores}
              </p>
            </div>
          </div>

          <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y">
            {resultado.resultados.map((r) => (
              <div key={r.fila} className="p-3 flex gap-3 text-sm">
                <span className="w-16 shrink-0 text-gray-400">Fila {r.fila}</span>
                <span
                  className={`w-14 shrink-0 font-medium ${
                    r.estado === 'ok' ? 'text-[var(--verde-oscuro)]' : r.estado === 'aviso' ? 'text-amber-600' : 'text-[var(--rojo)]'
                  }`}
                >
                  {r.estado === 'ok' ? 'OK' : r.estado === 'aviso' ? 'Aviso' : 'Error'}
                </span>
                <span className="text-gray-600">{r.mensaje}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
