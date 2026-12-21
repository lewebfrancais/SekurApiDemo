import { describe, expect, it, vi } from 'vitest'
import {
  OVERSIZED_BODY_CHARS,
  businessRule,
  forbidden,
  invalidPublished,
  notFound,
  overlap,
  payloadTooLarge,
  rateLimit,
  unauthorized,
} from './scenarios.js'

const ex = (status) => ({ response: { status }, request: {} })

describe('scénarios pédagogiques', () => {
  it('401 : appel sans clé (niveau none)', async () => {
    const api = { get: vi.fn(async () => ex(401)) }
    await unauthorized(api)
    expect(api.get).toHaveBeenCalledWith('/me', undefined, { keyLevel: 'none' })
  })

  const meWith = (accessLevel) => ({
    response: { status: 200, body: { apiKey: { accessLevel } } },
    request: {},
  })

  it('400 : filtre published invalide', async () => {
    const api = { get: vi.fn(async () => ex(400)) }
    const out = await invalidPublished(api, { now: new Date(2030, 0, 9) })
    expect(api.get).toHaveBeenCalledWith(
      '/services',
      { from: '2030-01-07', to: '2030-01-14', published: 'oui' },
      { keyLevel: 'read' },
    )
    expect(out.exchange.response.status).toBe(400)
  })

  it('403 : écriture avec la clé lecture, après avoir vérifié qu’elle est bien en lecture seule', async () => {
    const api = { get: vi.fn(async () => meWith('read')), post: vi.fn(async () => ex(403)) }
    await forbidden(api)
    expect(api.post.mock.calls[0][2]).toEqual({ keyLevel: 'read' })
  })

  it('403 : n’écrit rien si la clé lecture a en réalité des droits d’écriture', async () => {
    const api = { get: vi.fn(async () => meWith('read_write')), post: vi.fn() }
    const out = await forbidden(api)
    expect(api.post).not.toHaveBeenCalled()
    expect(out.note).toMatch(/scénario annulé/)
  })

  // Faux api : la sonde annonce `remaining` ; le 429 tombe à la requête suivante qui dépasse
  // ce reste (sauf never429). `limit` et `remaining` à undefined : en-têtes absents.
  const fakeApi = ({ limit, remaining, never429 = false }) => {
    let calls = 0
    const api = {
      get calls() {
        return calls
      },
      get: vi.fn(async () => {
        calls += 1
        const headers =
          limit === undefined
            ? {}
            : {
                'x-ratelimit-limit': String(limit),
                'x-ratelimit-remaining': String(Math.max(remaining - (calls - 1), 0)),
              }
        const status = !never429 && calls > remaining + 1 ? 429 : 200
        return { response: { status, headers }, request: {} }
      }),
    }
    return api
  }

  it('429 : borné par X-RateLimit-Limit + 1 et arrêté au premier 429', async () => {
    const api = fakeApi({ limit: 9, remaining: 5 })
    const { note, exchange } = await rateLimit(api, { concurrency: 2 })
    expect(exchange.response.status).toBe(429)
    expect(note).toMatch(/Limite atteinte après \d+ requêtes/)
    expect(api.calls).toBe(1 + 5 + 1)
  })

  it('429 : en-têtes absents, scénario annulé sans rafale', async () => {
    const api = fakeApi({ limit: undefined, remaining: undefined })
    const { note } = await rateLimit(api)
    expect(note).toMatch(/en-têtes X-RateLimit/i)
    expect(api.calls).toBe(1)
  })

  it('429 : en-têtes non numériques, scénario annulé sans rafale', async () => {
    const api = {
      get: vi.fn(async () => ({
        response: {
          status: 200,
          headers: { 'x-ratelimit-limit': 'abc', 'x-ratelimit-remaining': '' },
        },
        request: {},
      })),
    }
    const { note } = await rateLimit(api)
    expect(note).toMatch(/en-têtes X-RateLimit/i)
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('429 : borne = limit + 1 même si remaining est plus grand', async () => {
    const api = fakeApi({ limit: 3, remaining: 50, never429: true })
    const { note } = await rateLimit(api, { concurrency: 1 })
    expect(api.calls).toBeLessThanOrEqual(1 + 3 + 1)
    expect(note).toMatch(/Limite non atteinte/)
  })

  it('429 : utilise toujours la clé lecture, jamais la clé écriture', async () => {
    const api = fakeApi({ limit: 20, remaining: 5 })
    await rateLimit(api)
    for (const call of api.get.mock.calls) expect(call[2]).toEqual({ keyLevel: 'read' })
  })

  it('429 : ne teste que le quota de lecture, sans aucune écriture', async () => {
    const api = {
      ...fakeApi({ limit: 20, remaining: 5 }),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    }
    await rateLimit(api)
    for (const method of ['post', 'patch', 'delete']) expect(api[method]).not.toHaveBeenCalled()
  })

  it('429 : rend la main tout de suite si la première requête est déjà limitée', async () => {
    const api = fakeApi({ limit: 5, remaining: -1 })
    const out = await rateLimit(api)
    expect(api.calls).toBe(1)
    expect(out.note).toMatch(/déjà atteinte/)
  })

  it('413 : le corps dépasse 4 Mio et part avec la clé écriture', async () => {
    const api = { post: vi.fn(async () => ex(413)) }
    await payloadTooLarge(api)
    const [path, body, options] = api.post.mock.calls[0]
    expect(path).toBe('/services')
    expect(body.length).toBeGreaterThan(4 * 1024 * 1024)
    expect(body.length).toBeGreaterThan(OVERSIZED_BODY_CHARS)
    expect(options).toEqual({ keyLevel: 'write' })
  })
  it('404 : lit un identifiant inexistant avec la clé lecture', async () => {
    const api = { get: vi.fn(async () => ex(404)) }
    await notFound(api)
    expect(api.get).toHaveBeenCalledWith('/services/2147483647', undefined, { keyLevel: 'read' })
  })

  it('422 règle métier : fin avant début, avec la clé écriture', async () => {
    const api = { post: vi.fn(async () => ex(422)) }
    await businessRule(api, { siteId: 7 })
    const [path, body, options] = api.post.mock.calls[0]
    expect(path).toBe('/services')
    expect(body.endAt < body.startAt).toBe(true)
    expect(options).toEqual({ keyLevel: 'write' })
  })

  it('422 chevauchement : deux POST identiques et non publiés avec la clé écriture, renvoie le second', async () => {
    const api = { post: vi.fn(async () => ex(201)) }
    const out = await overlap(api, { siteId: 7, agentId: 117, now: new Date(2030, 0, 9) })
    expect(api.post).toHaveBeenCalledTimes(2)
    expect(api.post.mock.calls[0][1]).toEqual(api.post.mock.calls[1][1])
    expect(api.post.mock.calls[0][2]).toEqual({ keyLevel: 'write' })
    expect(out.retryBody).toMatchObject({
      siteId: 7,
      agentId: 117,
      published: false,
      startAt: '2030-01-10T08:00:00',
    })
    expect(out.previous).not.toBe(out.exchange)
  })
})
