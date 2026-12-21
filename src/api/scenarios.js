// Scénarios d'erreur : chacun rejoue un appel réel et renvoie l'échange (requête et réponse brute).
import { tomorrowWindow, weekRange } from './dates.js'

// Volontairement modeste : le plafond de simultanéité par agence dépend du produit, et s'il est plus bas le 429
// vient de la simultanéité, ce que l'explication du 429 distingue déjà.
export const BURST_CONCURRENCY = 4
// Au-dessus de la limite de 4 Mio (4 194 304 octets).
export const OVERSIZED_BODY_CHARS = 4_700_000
const UNKNOWN_ID = 2147483647

export async function unauthorized(api) {
  return { exchange: await api.get('/me', undefined, { keyLevel: 'none' }) }
}

// Écriture avec la clé lecture. Si cette clé a des droits d’écriture, on s’arrête
// avant d'écrire quoi que ce soit.
export async function forbidden(api) {
  const me = await api.get('/me', undefined, { keyLevel: 'read' })
  if (me.response?.body?.apiKey?.accessLevel !== 'read') {
    return {
      exchange: me,
      note: 'La clé lecture configurée a des droits d’écriture : scénario annulé, rien n’a été écrit.',
    }
  }
  const exchange = await api.post(
    '/customers',
    { name: 'Démo - refus attendu' },
    { keyLevel: 'read' },
  )
  return { exchange }
}

export async function notFound(api) {
  return { exchange: await api.get(`/services/${UNKNOWN_ID}`, undefined, { keyLevel: 'read' }) }
}

// 400 : `published` n'accepte que true ou false.
export async function invalidPublished(api, { now = new Date() } = {}) {
  const query = { ...weekRange(now), published: 'oui' }
  return { exchange: await api.get('/services', query, { keyLevel: 'read' }) }
}

export async function businessRule(api, { siteId }) {
  const exchange = await api.post(
    '/services',
    {
      siteId,
      activityType: 'intervention',
      title: 'Démo - dates incohérentes',
      startAt: '2030-01-02T10:00:00',
      endAt: '2030-01-02T08:00:00',
    },
    { keyLevel: 'write' },
  )
  return { exchange }
}

/**
 * 422 : chevauchement. Crée une vacation puis la même une seconde fois. Selon le réglage de
 * l'agence de démo : `planning_conflict`, `confirmation_required` ou aucun conflit (201).
 */
export async function overlap(api, { siteId, agentId, now = new Date() }) {
  const { startAt, endAt } = tomorrowWindow(now)
  const body = {
    siteId,
    agentId,
    activityType: 'intervention',
    title: 'Démo - chevauchement',
    published: false,
    startAt,
    endAt,
  }
  const first = await api.post('/services', body, { keyLevel: 'write' })
  const second = await api.post('/services', body, { keyLevel: 'write' })
  return { exchange: second, previous: first, retryBody: body }
}

/**
 * 429 déterministe, avec la clé lecture (le quota de lecture est partagé par toutes les clés de
 * l'agence : la rafale bloque aussi les lectures de ses autres intégrations ; le quota d'écriture, indépendant,
 * n'est pas touché). Une première requête lit X-RateLimit-Limit et X-RateLimit-Remaining,
 * puis on envoie Remaining + 1 requêtes (Limit + 1 au plus) par paquets parallèles, en s'arrêtant
 * au premier 429. Sans en-têtes numériques, le scénario est annulé ; sans 429 à la borne, la démo
 * l'indique au lieu de boucler.
 */
export async function rateLimit(api, { concurrency = BURST_CONCURRENCY } = {}) {
  const probe = await api.get('/me', undefined, { keyLevel: 'read' })
  if (probe.response?.status === 429) return { exchange: probe, note: 'Limite déjà atteinte.' }
  const limit = Number.parseInt(probe.response?.headers?.['x-ratelimit-limit'], 10)
  const remaining = Number.parseInt(probe.response?.headers?.['x-ratelimit-remaining'], 10)
  if (!Number.isFinite(limit) || !Number.isFinite(remaining)) {
    return {
      exchange: probe,
      note: 'En-têtes X-RateLimit-Limit et X-RateLimit-Remaining absents : scénario annulé, aucune rafale envoyée.',
    }
  }
  const target = Math.min(remaining + 1, limit + 1)
  let sent = 1
  let last = probe
  while (sent <= target) {
    const size = Math.min(concurrency, target - sent + 1)
    const batch = await Promise.all(
      Array.from({ length: size }, () => api.get('/me', undefined, { keyLevel: 'read' })),
    )
    sent += size
    last = batch.at(-1)
    const limited = batch.find((e) => e.response?.status === 429)
    if (limited) return { exchange: limited, note: `Limite atteinte après ${sent} requêtes.` }
  }
  return { exchange: last, note: `Limite non atteinte après ${sent} requêtes.` }
}

export async function payloadTooLarge(api) {
  const body = JSON.stringify({ title: 'a'.repeat(OVERSIZED_BODY_CHARS) })
  return { exchange: await api.post('/services', body, { keyLevel: 'write' }) }
}
