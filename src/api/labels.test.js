import { describe, expect, it } from 'vitest'
import { enumLabels, labelOf } from './labels.js'

const spec = {
  components: {
    schemas: {
      ExternalCustomerView: {
        properties: {
          status: {
            description:
              "Libellés dans l'application : `active` = Actif, `disabled` = Inactif, `archived` = Archivé. Statut du client.",
          },
          type: { description: 'Libellés : `a_b` = Gardiennage & Surveillance, `c` = Accueil.' },
          name: { description: 'Nom.' },
        },
      },
    },
  },
  paths: {
    '/external/v1/services': {
      get: {
        parameters: [
          { name: 'status', description: "Libellés dans l'application : `pending` = En attente." },
          { name: 'limit', description: 'Taille de page.' },
        ],
      },
    },
  },
}

describe('enumLabels / labelOf', () => {
  const labels = enumLabels(spec)

  it('lit les libellés d’une propriété et replie sur le code sinon', () => {
    expect(labelOf(labels, 'ExternalCustomerView.status', 'disabled')).toBe('Inactif')
    expect(labelOf(labels, 'ExternalCustomerView.type', 'a_b')).toBe('Gardiennage & Surveillance')
    expect(labelOf(labels, 'ExternalCustomerView.type', 'c')).toBe('Accueil')
    expect(labelOf(labels, 'ExternalCustomerView.status', 'inconnu')).toBe('inconnu')
    expect(labelOf(labels, 'ExternalCustomerView.name', 'x')).toBe('x')
    expect(labelOf(labels, 'ExternalCustomerView.status', null)).toBe('')
  })

  it('lit les libellés d’un paramètre d’opération', () => {
    expect(labelOf(labels, 'GET /external/v1/services?status', 'pending')).toBe('En attente')
    expect(labels.has('GET /external/v1/services?limit')).toBe(false)
  })

  it('rend des codes bruts quand la spec est absente ou vide', () => {
    expect(labelOf(enumLabels(null), 'X.y', 'z')).toBe('z')
    expect(enumLabels({}).size).toBe(0)
  })

  it('garde le libellé quand une phrase précède la liste', () => {
    const withLead = {
      components: {
        schemas: {
          X: {
            properties: {
              s: { description: 'Refusé si `active`.\n\nLibellés : `a` = A, `b` = B. Fin.' },
            },
          },
        },
      },
    }
    const map = enumLabels(withLead)
    expect(labelOf(map, 'X.s', 'a')).toBe('A')
    expect(labelOf(map, 'X.s', 'b')).toBe('B')
  })

  it('lit les libellés portés par les éléments d’un tableau (items.description)', () => {
    const withArray = {
      components: {
        schemas: {
          X: {
            properties: {
              tags: {
                type: 'array',
                description: 'Liste des codes acquittés.',
                items: { type: 'string', description: 'Libellés : `a` = Alpha, `b` = Bêta.' },
              },
            },
          },
        },
      },
    }
    const map = enumLabels(withArray)
    expect(labelOf(map, 'X.tags', 'a')).toBe('Alpha')
    expect(labelOf(map, 'X.tags', 'b')).toBe('Bêta')
  })

  it('lit les libellés portés par le titre quand la propriété n’a pas de description', () => {
    const withTitle = {
      components: {
        schemas: {
          X: {
            properties: {
              s: { title: 'Statut. Libellés dans l’application : `a` = Alpha, `b` = Bêta. Reste.' },
            },
          },
        },
      },
    }
    const map = enumLabels(withTitle)
    expect(labelOf(map, 'X.s', 'a')).toBe('Alpha')
    expect(labelOf(map, 'X.s', 'b')).toBe('Bêta')
  })
})
