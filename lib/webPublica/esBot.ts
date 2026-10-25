const PATRON_BOT =
  /bot|crawl|spider|slurp|scrape|fetch|headless|preview|externalhit|monitor|uptime|lighthouse|curl|wget|python|axios|java\/|go-http|okhttp|libwww|httpclient/i

/**
 * ¿El user agent es el de un rastreador o una herramienta conocidos? Un
 * navegador siempre manda uno, así que el vacío también se descarta. Solo se
 * mira: nunca se guarda (feature #774).
 */
export function esBot(userAgent: string | null | undefined): boolean {
  const agente = userAgent?.trim()
  return !agente || PATRON_BOT.test(agente)
}
