import { describe, expect, it } from 'vitest'
import {
  DEMO_PREFIX,
  UNAVAILABILITIES_PATH,
  UNAVAILABILITY_TYPES_PATH,
  createBody,
  patchBody,
  typeDisplay,
  unavailabilityQuery,
} from './unavailabilities.js'

describe('chemins', () => {
  it('pointent sur les routes documentées', () => {
    expect(UNAVAILABILITIES_PATH).toBe('/agent-unavailabilities')
    expect(UNAVAILABILITY_TYPES_PATH).toBe('/agent-unavailability-types')
  })
})

describe('unavailabilityQuery', () => {
  it('omet agent quand il est vide', () => {
    expect(unavailabilityQuery({ from: '2026-01-01', to: '2026-01-31', agent: null })).toEqual({
      from: '2026-01-01',
      to: '2026-01-31',
    })
    expect(unavailabilityQuery({ from: 'a', to: 'b' })).toEqual({ from: 'a', to: 'b' })
    expect(unavailabilityQuery({ from: 'a', to: 'b', agent: '' })).toEqual({ from: 'a', to: 'b' })
  })

  it('garde agent renseigné', () => {
    expect(unavailabilityQuery({ from: 'a', to: 'b', agent: 4 })).toEqual({
      from: 'a',
      to: 'b',
      agent: 4,
    })
  })
})

describe('typeDisplay', () => {
  it('affiche le libellé du type', () => {
    expect(typeDisplay({ typeId: 3, typeName: 'Congés' })).toBe('Congés')
  })

  it('explique un type masqué (null) sans « null » ni « undefined »', () => {
    const masked = 'Type non communiqué (sensible ou de démonstration)'
    expect(typeDisplay({ typeId: null, typeName: null, comment: null, duration: null })).toBe(
      masked,
    )
    expect(typeDisplay({})).toBe(masked)
    expect(typeDisplay(undefined)).toBe(masked)
  })
})

describe('createBody', () => {
  const base = { agentId: 1, typeId: 2, startAt: '2026-01-05', endAt: '2026-01-06' }

  it('remplace un commentaire vide par « Démo - indisponibilité »', () => {
    expect(DEMO_PREFIX).toBe('Démo - ')
    expect(createBody({ ...base, comment: '' })).toEqual({
      ...base,
      comment: 'Démo - indisponibilité',
    })
    expect(createBody({ ...base }).comment).toBe('Démo - indisponibilité')
  })

  it("préfixe le commentaire sauf s'il commence déjà par « Démo »", () => {
    expect(createBody({ ...base, comment: 'stage' }).comment).toBe('Démo - stage')
    expect(createBody({ ...base, comment: 'Démo - x' }).comment).toBe('Démo - x')
    expect(createBody({ ...base, comment: 'Démocratie' }).comment).toBe('Démo - Démocratie')
    expect(createBody({ ...base, comment: 'Démo stage' }).comment).toBe('Démo - Démo stage')
  })

  it("parse le décompte JSON, l'omet s'il est vide, refuse un JSON invalide", () => {
    expect(createBody({ ...base, duration: '{"2026-01-05":7}' }).duration).toEqual({
      '2026-01-05': 7,
    })
    expect(createBody({ ...base, duration: '  ' })).not.toHaveProperty('duration')
    expect(createBody({ ...base, duration: '' })).not.toHaveProperty('duration')
    expect(() => createBody({ ...base, duration: '{' })).toThrow(/duration/)
  })
})

describe('patchBody', () => {
  it('ne garde que les champs renseignés', () => {
    expect(
      patchBody({ agentId: null, typeId: '', startAt: '', endAt: '2026-01-07', comment: '' }),
    ).toEqual({ endAt: '2026-01-07' })
    expect(patchBody({ comment: 'libre', typeId: 3, duration: '{"2026-01-05":0}' })).toEqual({
      comment: 'Démo - libre',
      typeId: 3,
      duration: { '2026-01-05': 0 },
    })
  })

  it('préfixe le commentaire sans doubler un préfixe existant', () => {
    expect(patchBody({ comment: 'stage' }).comment).toBe('Démo - stage')
    expect(patchBody({ comment: 'Démo - stage' }).comment).toBe('Démo - stage')
    expect(patchBody({ comment: 'Démocratie' }).comment).toBe('Démo - Démocratie')
    expect(patchBody({ comment: '  ' })).toEqual({})
  })

  it("renvoie {} quand rien n'est renseigné et refuse un décompte invalide", () => {
    expect(patchBody({ agentId: null, typeId: null, startAt: '', endAt: '', comment: '' })).toEqual(
      {},
    )
    expect(patchBody({})).toEqual({})
    expect(() => patchBody({ duration: '[' })).toThrow(/duration/)
  })
})
