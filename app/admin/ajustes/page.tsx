import { redirect } from 'next/navigation'
import { hrefPestanaAjustes } from './pestanas'

/** `/admin/ajustes` abre la primera pestaña (feature #670). */
export default function PaginaAjustes() {
  redirect(hrefPestanaAjustes('identidad'))
}
