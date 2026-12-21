// Aides des pages de lecture.

import { formatDateTime } from './dates.js'

const NAME_MIN = 2
const NAME_MAX = 100

/** Paramètre `name` des listes clients, sites et collaborateurs : l'API répond 400 hors de 2 à 100 caractères. */
export function nameParam(value) {
  const name = String(value ?? '').trim()
  return name.length < NAME_MIN ? undefined : name.slice(0, NAME_MAX)
}

// Colonne d'une ressource : `field` est une propriété ou une fonction de la ligne ; `schema` désigne
// la vue de la spec dont les libellés traduisent le code (clé « <schema>.<name> »).
const col = (name, label, field = name) => ({ name, label, field })
const coded = (name, label, schema) => ({ name, label, schema })
const dateTime = (name, label) => col(name, label, (row) => formatDateTime(row[name]))

/**
 * Listes sans écran dédié, lues dans l'onglet « Autres ressources » (chemins sans /external/v1).
 * `period` : `required` envoie from et to (plage de 31 jours au plus), `none` n'en envoie pas.
 * `detailPath` n'est déclaré que si la spec expose un GET de détail.
 */
export const READ_RESOURCES = [
  {
    key: 'estimates',
    label: 'Devis',
    path: () => '/estimates',
    period: 'required',
    needsSite: false,
    single: false,
    columns: [
      col('id', 'ID'),
      col('number', 'Numéro'),
      col('customerName', 'Client', (row) => row.customerName ?? ''),
      col('issueDate', 'Émis le'),
      col('amountIncludingTax', 'Montant TTC'),
      coded('status', 'Statut', 'ExternalEstimateView'),
    ],
    detailPath: (row) => `/estimates/${row.id}`,
  },
  {
    key: 'invoices',
    label: 'Factures et avoirs',
    path: () => '/invoices',
    period: 'required',
    needsSite: false,
    single: false,
    columns: [
      col('number', 'Numéro'),
      coded('type', 'Nature', 'ExternalInvoiceView'),
      col('customerName', 'Client', (row) => row.customerName ?? ''),
      col('issueDate', 'Émis le'),
      col('amountIncludingTax', 'Montant TTC'),
      coded('status', 'Statut', 'ExternalInvoiceView'),
    ],
    detailPath: (row) => `/invoices/${row.id}`,
  },
  {
    key: 'events',
    label: 'Mains courantes',
    path: () => '/events',
    // Sans filtre service (non envoyé ici), la spec rend from et to obligatoires.
    period: 'required',
    needsSite: false,
    single: false,
    columns: [
      col('id', 'ID'),
      col('reference', 'Référence'),
      col('type', 'Type', (row) => row.type ?? ''),
      col('siteName', 'Site', (row) => row.siteName ?? ''),
      col('customerName', 'Client', (row) => row.customerName ?? ''),
      dateTime('createdAt', 'Créée le'),
    ],
    detailPath: (row) => `/events/${row.id}`,
  },
  {
    key: 'reports',
    label: 'Bons',
    path: () => '/reports',
    period: 'required',
    needsSite: false,
    single: false,
    columns: [
      col('number', 'Numéro'),
      coded('type', 'Type', 'ExternalReportView'),
      coded('status', 'Statut', 'ExternalReportView'),
      col('siteName', 'Site', (row) => row.siteName ?? ''),
      col('customerName', 'Client', (row) => row.customerName ?? ''),
      dateTime('createdAt', 'Créé le'),
    ],
    detailPath: (row) => `/reports/${row.id}`,
  },
  {
    key: 'round-executions',
    label: 'Passages de ronde',
    path: () => '/round-executions',
    period: 'required',
    needsSite: false,
    single: false,
    columns: [
      col('id', 'ID'),
      col('roundName', 'Ronde', (row) => row.roundName ?? ''),
      col('siteName', 'Site', (row) => row.siteName ?? ''),
      col('executionNumber', 'N°'),
      dateTime('startedAt', 'Début'),
      dateTime('endedAt', 'Fin'),
    ],
    detailPath: (row) => `/round-executions/${row.id}`,
  },
  {
    key: 'site-rounds',
    label: 'Rondes d’un site',
    path: (siteId) => `/sites/${siteId}/rounds`,
    period: 'none',
    needsSite: true,
    single: false,
    note: 'Seules les rondes actives sont listées : les rondes archivées n’apparaissent pas.',
    columns: [
      col('id', 'ID'),
      col('name', 'Nom'),
      coded('type', 'Type', 'ExternalRoundView'),
      coded('status', 'Statut', 'ExternalRoundView'),
      dateTime('updatedAt', 'Modifiée le'),
    ],
    detailPath: (row) => `/rounds/${row.id}`,
  },
  {
    // Réponse unique (pas de liste ni de détail) : lue d'un clic.
    key: 'mission-pricing',
    label: 'Tarif de mission d’un site',
    path: (siteId) => `/sites/${siteId}/mission-pricing`,
    period: 'none',
    needsSite: true,
    single: true,
    columns: [],
  },
]

/** Paramètres de période d'une ressource ; `none` n'en envoie aucun (l'API répond 400 à un paramètre inconnu). */
export const readQuery = (resource, { from, to }) =>
  resource.period === 'none' ? {} : { from, to }
