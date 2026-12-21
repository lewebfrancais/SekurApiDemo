import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SPEC = {
  components: {
    schemas: {
      ExternalCustomerView: {
        properties: { status: { description: 'Libellés : `active` = Actif.' } },
      },
    },
  },
  paths: {},
}

// L'état est partagé au niveau du module : chaque test repart d'un module neuf.
async function freshDemo(fetchMock) {
  vi.resetModules()
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {} })
  vi.stubGlobal('fetch', fetchMock)
  return import('./useDemo.js')
}

describe('loadSpec', () => {
  beforeEach(() => vi.unstubAllGlobals())
  afterEach(() => vi.unstubAllGlobals())

  it('charge la spec une seule fois, même en appels simultanés ou répétés', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => SPEC }))
    const { loadSpec, spec, labels } = await freshDemo(fetchMock)
    await Promise.all([loadSpec(), loadSpec()])
    await loadSpec()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('/demo/spec')
    expect(spec.value).toEqual(SPEC)
    expect(labels.value.get('ExternalCustomerView.status').get('active')).toBe('Actif')
  })

  it('laisse spec à null et des libellés vides quand le proxy répond 502', async () => {
    const { loadSpec, spec, labels } = await freshDemo(
      vi.fn(async () => ({ ok: false, status: 502 })),
    )
    await loadSpec()
    expect(spec.value).toBeNull()
    expect(labels.value.size).toBe(0)
  })

  it('avale une erreur réseau sans la propager', async () => {
    const { loadSpec, spec } = await freshDemo(
      vi.fn(async () => {
        throw new Error('réseau')
      }),
    )
    await expect(loadSpec()).resolves.toBeUndefined()
    expect(spec.value).toBeNull()
  })
})

describe('rememberCreatedId', () => {
  it('remplace un id scalaire, mais ajoute à une liste déjà rangée', async () => {
    const { createdIds, rememberCreatedId } = await freshDemo(vi.fn())
    rememberCreatedId('sites', 1)
    rememberCreatedId('sites', 2)
    expect(createdIds.sites).toBe(2)
    createdIds['agent-unavailabilities'] = [7]
    rememberCreatedId('agent-unavailabilities', 8)
    expect(createdIds['agent-unavailabilities']).toEqual([7, 8])
  })
})
