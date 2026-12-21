import { describe, expect, it } from 'vitest'
import { READ_RESOURCES, nameParam, readQuery } from './reads.js'

describe('nameParam', () => {
  it('ne renvoie rien sous 2 caractères utiles (l’API répond 400 sinon)', () => {
    expect(nameParam(' a ')).toBeUndefined()
    expect(nameParam('   ')).toBeUndefined()
    expect(nameParam('')).toBeUndefined()
    expect(nameParam(null)).toBeUndefined()
    expect(nameParam(undefined)).toBeUndefined()
  })

  it('rogne les espaces et coupe à 100 caractères', () => {
    expect(nameParam(' Du ')).toBe('Du')
    expect(nameParam('x'.repeat(120))).toHaveLength(100)
  })
})

describe('READ_RESOURCES', () => {
  const byKey = (k) => READ_RESOURCES.find((r) => r.key === k)

  it('chaque ressource déclare un chemin /x et une période valide', () => {
    for (const r of READ_RESOURCES) {
      expect(r.path(42)).toMatch(/^\/[a-z-]+/)
      expect(['required', 'none']).toContain(r.period)
      if (!r.single) expect(r.columns.length).toBeGreaterThan(0)
    }
  })

  it('n’envoie la période qu’aux ressources qui la demandent', () => {
    expect(readQuery(byKey('estimates'), { from: 'a', to: 'b' })).toEqual({ from: 'a', to: 'b' })
    expect(readQuery(byKey('site-rounds'), { from: 'a', to: 'b' })).toEqual({})
    expect(readQuery(byKey('mission-pricing'), { from: 'a', to: 'b' })).toEqual({})
  })

  it('déclare les chemins de liste et de détail de la spec', () => {
    expect(byKey('site-rounds').path(3)).toBe('/sites/3/rounds')
    expect(byKey('site-rounds').detailPath({ id: 3 })).toBe('/rounds/3')
    expect(byKey('site-rounds').note).toContain('archivées')
    expect(byKey('mission-pricing').path(9)).toBe('/sites/9/mission-pricing')
    expect(byKey('mission-pricing').single).toBe(true)
    expect(byKey('mission-pricing').detailPath).toBeUndefined()
    expect(byKey('round-executions').detailPath({ id: 5 })).toBe('/round-executions/5')
    expect(READ_RESOURCES.filter((r) => r.needsSite).map((r) => r.key)).toEqual([
      'site-rounds',
      'mission-pricing',
    ])
  })
})
