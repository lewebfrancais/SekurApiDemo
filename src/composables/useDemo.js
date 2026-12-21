// État partagé : clé choisie, configuration du serveur, agence, historique des échanges et listes.
import { computed, reactive, ref, watch } from 'vue'
import { createClient } from '../api/client.js'
import { enumLabels } from '../api/labels.js'

const STORAGE_KEY = 'sekur-demo-key-level'

export const ACCESS_LEVELS = [
  { value: 'read', label: 'Lecture' },
  { value: 'read_write', label: 'Écriture' },
  { value: 'read_write_delete', label: 'Suppression' },
]

export const KEY_LEVELS = {
  read: { label: 'lecture', variable: 'SEKUR_API_KEY_READ' },
  write: { label: 'écriture', variable: 'SEKUR_API_KEY_WRITE' },
  delete: { label: 'suppression', variable: 'SEKUR_API_KEY_DELETE' },
}

const storedLevel = sessionStorage.getItem(STORAGE_KEY)
export const keyLevel = ref(Object.hasOwn(KEY_LEVELS, storedLevel) ? storedLevel : 'read')
watch(keyLevel, (value) => sessionStorage.setItem(STORAGE_KEY, value))

export const exchanges = ref([])

export const api = createClient({
  getKeyLevel: () => keyLevel.value,
  onExchange(exchange) {
    exchanges.value = [exchange, ...exchanges.value].slice(0, 30)
  },
})

/** Client « silencieux » pour les listes de référence : ne pollue pas l'historique. */
export const quietApi = createClient({ getKeyLevel: () => keyLevel.value })

export const config = ref(null)
export async function loadConfig() {
  try {
    config.value = await (await fetch('/demo/config')).json()
  } catch {
    config.value = null
  }
}

// Spec OpenAPI en direct (null si le proxy ou l'API est injoignable) et libellés des valeurs codées.
export const spec = ref(null)
export const labels = computed(() => enumLabels(spec.value))
let specLoading = null
// Un seul fetch : tout appel suivant, en cours ou terminé, rend la même promesse.
export function loadSpec() {
  specLoading ??= (async () => {
    try {
      const res = await fetch('/demo/spec')
      spec.value = res.ok ? await res.json() : null
    } catch {
      spec.value = null
    }
  })()
  return specLoading
}

// Lecture seule tant que le serveur de dev ne dit pas le contraire.
export const writesEnabled = computed(() => config.value?.writes === true)
export const stressEnabled = computed(() => config.value?.stress === true)

export const keyConfigured = computed(() => config.value?.keys?.[keyLevel.value] ?? true)

export const me = ref(null)
export const meExchange = ref(null)
let meSeq = 0
export async function loadMe() {
  const seq = ++meSeq
  const exchange = await api.get('/me')
  // Un changement de clé rapide ne doit pas laisser la réponse de l'ancienne clé l'emporter.
  if (seq !== meSeq) return exchange
  meExchange.value = exchange
  me.value = exchange.response?.ok ? exchange.response.body : null
  return exchange
}

export const lookups = ref({ customers: [], sites: [], collaborators: [], specialties: [] })
export async function loadLookups() {
  const [customers, sites, collaborators, specialties] = await Promise.all([
    quietApi.get('/customers', { limit: 100, status: 'active' }),
    quietApi.get('/sites', { limit: 100, status: 'active' }),
    quietApi.get('/collaborators', { limit: 100, status: 'active' }),
    // Limite : 100 premières spécialités actives.
    quietApi.get('/specialties', { limit: 100, status: 'active' }),
  ])
  const data = (exchange) => (exchange.response?.ok ? exchange.response.body.data : [])
  lookups.value = {
    customers: data(customers),
    sites: data(sites),
    collaborators: data(collaborators),
    specialties: data(specialties),
  }
}

export const lastServiceId = ref(null)
export function rememberService(id) {
  lastServiceId.value = id
}
export const createdIds = reactive({})
// Une liste d'ids déjà rangée (indisponibilités) reçoit l'id en plus ; sinon l'id remplace la valeur.
export function rememberCreatedId(segment, id) {
  const known = createdIds[segment]
  createdIds[segment] = Array.isArray(known) ? [...known, id] : id
}

export function personName(person) {
  return [person?.firstName, person?.lastName].filter(Boolean).join(' ')
}
