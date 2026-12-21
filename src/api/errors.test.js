import { describe, expect, it } from 'vitest'
import { explainError, formatError, retryAfterSeconds } from './errors.js'

const res = (status, body, headers = {}) => ({ status, body, headers })

describe('formatError', () => {
  it('résume un 422 avec reason, violations et avertissements', () => {
    const out = formatError(
      res(422, {
        code: 422,
        message: 'Corps invalide',
        reason: 'validation_failed',
        violations: [{ field: 'siteId', message: 'Champ obligatoire.' }],
        warnings: [],
      }),
    )
    expect(out).toMatchObject({
      status: 422,
      reason: 'validation_failed',
      message: 'Corps invalide',
    })
    expect(out.violations).toEqual([{ field: 'siteId', message: 'Champ obligatoire.' }])
  })

  it('lit Retry-After en secondes, null si absent ou invalide', () => {
    expect(retryAfterSeconds({ 'retry-after': '30' })).toBe(30)
    expect(retryAfterSeconds({})).toBeNull()
    expect(retryAfterSeconds({ 'retry-after': 'soon' })).toBeNull()
  })

  it('tolère un corps non JSON', () => {
    expect(formatError(res(502, '<html>'))).toMatchObject({ status: 502, message: null })
  })
})

describe('explainError', () => {
  it('ne dit rien pour un succès', () => {
    expect(explainError(res(200, {}))).toBeNull()
  })

  it.each([
    [401, /Clé absente ou invalide/],
    [403, /Niveau de clé insuffisant/],
    [404, /autre agence/],
    [413, /4 Mio/],
    [422, /Écriture refusée/],
    [429, /Limite de débit/],
  ])('explique le %i en français', (status, pattern) => {
    const out = explainError(res(status, { reason: 'business_rule' }))
    expect(`${out.title} ${out.text}`).toMatch(pattern)
    expect(out.text.length).toBeGreaterThan(20)
  })

  it('cite le délai Retry-After pour un 429', () => {
    const out = explainError(res(429, {}, { 'retry-after': '17' }))
    expect(out.text).toContain('17 s')
  })

  // Valeur factice : le texte reprend l'en-tête, pas une constante.
  const limit = 7
  const limitHeaders = { 'x-ratelimit-limit': String(limit), 'retry-after': '5' }

  it('429 lecture : nombre lu dans X-RateLimit-Limit', () => {
    const { text } = explainError(res(429, { message: 'Quota de lecture atteint.' }, limitHeaders))
    expect(text).toContain(`${limit} lectures GET par minute`)
    expect(text).toContain('5 s')
  })

  it('429 écriture : nombre lu dans X-RateLimit-Limit, aucun nombre sans en-tête', () => {
    const body = { message: "Quota d'écriture atteint." }
    expect(explainError(res(429, body, limitHeaders)).text).toContain(
      `${limit} écritures POST, PATCH ou DELETE par minute`,
    )
    expect(explainError(res(429, body)).text).not.toMatch(/\d+ écritures/)
  })

  it('429 simultanées : plafond nommé sans chiffre', () => {
    const body = { message: 'Trop de requêtes simultanées pour cette agence.' }
    const { text } = explainError(res(429, body, limitHeaders))
    expect(text).toMatch(/requêtes simultanées/)
    expect(text).not.toContain(String(limit))
  })

  it('reste générique pour un 429 sans message reconnu, sans chiffre unique', () => {
    const { text } = explainError(res(429, {}))
    expect(text).toMatch(/quota de lecture.*quota d'écriture.*simultanées/)
  })

  it('détaille la règle pour un 422 business_rule et confirmation_required', () => {
    expect(explainError(res(422, { reason: 'business_rule' })).text).toMatch(/règle métier/)
    expect(explainError(res(422, { reason: 'confirmation_required' })).text).toContain(
      'acknowledgedWarnings',
    )
  })
  it('explique le 400 published et le acknowledgedWarnings en paramètre d’URL du DELETE', () => {
    expect(explainError(res(400, {})).text).toContain('published')
    const text = explainError(res(422, { reason: 'confirmation_required' })).text
    expect(text).toContain('DELETE')
    expect(text).toContain("paramètre d'URL")
  })
  it.each([400, 405, 415, 503, 502])(
    'explique aussi le %i, ou donne un titre générique',
    (status) => {
      const out = explainError(res(status, {}))
      expect(out.title).toMatch(new RegExp(`^${status} - `))
      expect(out.text.length).toBeGreaterThan(20)
    },
  )

  it('distingue le 403 local de la démo (écritures désactivées) du 403 de l’API', () => {
    expect(explainError(res(403, { reason: 'demo_writes_disabled' })).title).toMatch(
      /désactivées par la démo/,
    )
    expect(explainError(res(403, {})).title).toMatch(/Niveau de clé insuffisant/)
  })

  it('403 sensitive_unavailability_type : motif sensible, option et période', () => {
    const { title, text } = explainError(res(403, { reason: 'sensitive_unavailability_type' }))
    expect(title).toContain('sensible')
    expect(text).toContain("motifs d'absence sensibles")
    expect(text).toContain('période')
    expect(text).toContain('sans type')
  })

  it('403 access_level_insufficient : archiver exige read_write_delete', () => {
    const body = { reason: 'access_level_insufficient', requiredAccessLevel: 'read_write_delete' }
    const { title, text } = explainError(res(403, body))
    expect(title).toBe('403 - Clé suppression exigée')
    expect(text).toContain('Supprimer (DELETE)')
    expect(text).toContain('read_write_delete')
    expect(text).toContain('`PATCH` avec `status` à `archived`')
    expect(text).not.toContain('archiver (DELETE)')
  })

  it('403 demo_read_key_not_read_only : garde locale de la démo', () => {
    const { title } = explainError(res(403, { reason: 'demo_read_key_not_read_only' }))
    expect(title).toContain('démo')
    expect(title).not.toContain('Niveau de clé insuffisant')
  })

  it('409 conflictingUnavailability : cite l’indisponibilité en conflit', () => {
    const conflictingUnavailability = {
      id: 12,
      startAt: '2026-01-05T00:00:00+01:00',
      endAt: '2026-01-06T00:00:00+01:00',
    }
    expect(explainError(res(409, { conflictingUnavailability })).text).toContain('12')
  })

  it('409 concurrent_modification : invite à relire', () => {
    expect(explainError(res(409, { reason: 'concurrent_modification' })).text).toContain('relire')
  })

  it('409 avec Retry-After sans reason : idempotence en cours', () => {
    expect(explainError(res(409, {}, { 'retry-after': '2' })).text).toContain('idempotence')
  })

  it('409 sans reason ni Retry-After : écritures simultanées de même nom, réessayer', () => {
    const { text } = explainError(res(409, {}))
    expect(text).toContain('de même nom')
    expect(text).toContain('réessayer')
  })

  it('422 business_rule : client ou site archivé, collaborateur hors périmètre', () => {
    const { text } = explainError(res(422, { reason: 'business_rule' }))
    expect(text).toContain('archivé')
    expect(text).toContain('périmètre')
  })

  it('400 : cite la limite d’imbrication du corps', () => {
    expect(explainError(res(400, {})).text).toContain('imbrication')
  })

  it('503 maintenance: true : titre maintenance', () => {
    expect(explainError(res(503, { maintenance: true })).title).toContain('maintenance')
  })

  it('503 sans maintenance : saturation non décomptée du quota', () => {
    const { title, text } = explainError(res(503, {}))
    expect(title).toContain('saturée')
    expect(text).toContain('pas décomptée')
  })

  it('ne dit rien sans réponse ; texte générique pour un 422 inconnu ; code = statut sans body.code', () => {
    expect(explainError(null)).toBeNull()
    expect(explainError(res(422, { reason: 'mystere' })).text).toMatch(
      /règle de validation ou une règle métier/,
    )
    expect(formatError(res(502, {})).code).toBe(502)
  })
})
