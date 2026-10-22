import { Camera, ChevronRight, ClipboardList, FileText, Globe, Mail, MapPin, Pencil, Phone, Share2, SquarePlay, ThumbsUp, AtSign } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { PREFIJO_RED, urlPerfilRed, webVisible, type DatosIdentidadClub, type RedSocial } from '@/lib/identidadClub'

const REDES: { red: RedSocial; nombre: string; Icono: typeof Camera }[] = [
  { red: 'redInstagram', nombre: 'Instagram', Icono: Camera },
  { red: 'redX', nombre: 'X', Icono: AtSign },
  { red: 'redFacebook', nombre: 'Facebook', Icono: ThumbsUp },
  { red: 'redYoutube', nombre: 'YouTube', Icono: SquarePlay },
]

function formatearFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

function Apartado({ Icono, titulo, children }: { Icono: typeof FileText; titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wide text-ink">
        <Icono size={18} strokeWidth={1.75} className="text-club" aria-hidden="true" />
        {titulo}
      </h3>
      {children}
    </div>
  )
}

/** Datos del club en solo lectura (columna central de Identidad), con «Editar». */
export default function DatosClubSoloLectura({ datos, onEditar }: { datos: DatosIdentidadClub; onEditar: () => void }) {
  const contacto = [
    datos.ciudad && { Icono: MapPin, texto: datos.ciudad },
    datos.web && { Icono: Globe, texto: webVisible(datos.web), href: datos.web },
    datos.emailContacto && { Icono: Mail, texto: datos.emailContacto, href: `mailto:${datos.emailContacto}` },
    datos.telefono && { Icono: Phone, texto: datos.telefono, href: `tel:${datos.telefono.replace(/[^\d+]/g, '')}` },
  ].filter(Boolean) as { Icono: typeof MapPin; texto: string; href?: string }[]

  const redes = REDES.filter(({ red }) => datos[red])

  return (
    <div className="flex flex-col gap-6 lg:border-l lg:border-line lg:pl-8">
      <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
        <div className="min-w-0">
          <h2 className="font-display text-2xl font-bold uppercase tracking-wide text-club">{datos.nombre}</h2>
          {datos.subtitulo && <p className="mt-1 text-sm font-body text-text-secondary">{datos.subtitulo}</p>}
        </div>
        <PrimaryButton type="button" onClick={onEditar} className="inline-flex shrink-0 items-center gap-2 text-sm">
          <Pencil size={16} aria-hidden="true" />
          Editar
        </PrimaryButton>
      </div>
      {contacto.length > 0 ? (
        <ul className="flex flex-col gap-3">
          {contacto.map(({ Icono, texto, href }) => (
            <li key={texto} className="flex items-center gap-3 text-sm font-body text-ink">
              <Icono size={18} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
              {href ? (
                <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="break-all hover:underline">
                  {texto}
                </a>
              ) : (
                <span>{texto}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm font-body text-text-secondary">Sin datos de contacto.</p>
      )}

      <Apartado Icono={FileText} titulo="Descripción">
        {datos.descripcion ? (
          <p className="whitespace-pre-line text-sm font-body text-text-secondary">{datos.descripcion}</p>
        ) : (
          <p className="text-sm font-body text-text-secondary">Sin descripción.</p>
        )}
      </Apartado>

      <Apartado Icono={ClipboardList} titulo="Datos de registro">
        <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2 text-sm font-body">
          <dt className="text-text-secondary">CIF</dt>
          <dd className="text-ink">{datos.cif ?? '—'}</dd>
          <dt className="text-text-secondary">Nº de registro</dt>
          <dd className="text-ink">{datos.numeroRegistro ?? '—'}</dd>
          <dt className="text-text-secondary">Fecha de constitución</dt>
          <dd className="text-ink">{datos.fechaConstitucion ? formatearFecha(datos.fechaConstitucion) : '—'}</dd>
        </dl>
      </Apartado>

      <Apartado Icono={Share2} titulo="Redes sociales">
        {redes.length > 0 ? (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {redes.map(({ red, nombre, Icono }) => (
              <li key={red}>
                <a
                  href={urlPerfilRed(red, datos[red]!)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${nombre}: ${PREFIJO_RED[red]}${datos[red]}`}
                  className="flex items-center gap-3 px-3 py-2 text-sm font-body text-ink hover:bg-marfil"
                >
                  <Icono size={16} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
                  <span className="w-20 shrink-0 text-text-secondary">{nombre}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {PREFIJO_RED[red]}
                    {datos[red]}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-text-secondary" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm font-body text-text-secondary">Sin redes sociales.</p>
        )}
      </Apartado>
    </div>
  )
}
