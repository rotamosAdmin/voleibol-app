import { ErrorDeNegocio } from '@/lib/actions/erroresBD'
import type { CampoConfiguracionOrganizador, ContextoOrganizador } from './CompetitionProvider'

/**
 * Valor de un campo de `camposConfiguracion` en el contexto con el que se
 * construyó el adaptador (feature #751), o un error para el administrador
 * que dice qué falta y en qué temporada — sin variables de entorno ni
 * detalles técnicos. Lo usan FMVBAdapter y RFEVBAdapter.
 */
export function datoClubOrganizador(
  contexto: ContextoOrganizador | undefined,
  campo: CampoConfiguracionOrganizador,
  organizador: string
): string | string[] {
  if (!contexto) throw new ErrorDeNegocio(`Falta la temporada de la que leer los datos del club en ${organizador}.`)
  const { temporada, proveedorNombre, configuracion } = contexto
  if (!configuracion) {
    throw new ErrorDeNegocio(
      `${proveedorNombre} no está habilitado como organizador de la temporada ${temporada.nombre}: habilítalo en Temporadas › Organizadores.`
    )
  }
  const valor = configuracion[campo.clave]
  const vacio = Array.isArray(valor) ? valor.length === 0 : !valor?.trim()
  if (vacio) {
    throw new ErrorDeNegocio(`Configura «${campo.etiqueta}» para la temporada ${temporada.nombre} en Temporadas › Organizadores.`)
  }
  return valor
}
