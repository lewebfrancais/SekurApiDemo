<script setup>
import { computed, ref, watch } from 'vue'
import ExchangePanel from '../components/ExchangePanel.vue'
import PagedTable from '../components/PagedTable.vue'
import {
  MAX_RANGE_DAYS,
  MAX_RANGE_DAYS_SYNC,
  daysBetween,
  formatDateTime,
  weekRange,
} from '../api/dates.js'
import { PLANNING_LISTS, PUBLISHED_OPTIONS, planningListQuery } from '../api/planning.js'
import { labelOf } from '../api/labels.js'
import { READ_RESOURCES, nameParam, readQuery } from '../api/reads.js'
import {
  UNAVAILABILITIES_PATH,
  UNAVAILABILITY_TYPES_PATH,
  typeDisplay,
  unavailabilityQuery,
} from '../api/unavailabilities.js'
import { api, labels, lookups, personName } from '../composables/useDemo.js'

const tab = ref('customers')

const address = (a) =>
  [a?.street, [a?.zipcode, a?.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
const column = (name, label, field) => ({ name, label, field, align: 'left' })
// Libellé français d'un code (clé « <Schéma>.<propriété> » de la spec), le code brut sinon.
const coded = (name, label, key, prop = name) =>
  column(name, label, (row) => labelOf(labels.value, `${key}.${prop}`, row[prop]))

const customerColumns = [
  column('id', 'ID', 'id'),
  column('name', 'Nom', 'name'),
  coded('type', 'Type', 'ExternalCustomerView'),
  column('email', 'E-mail', 'email'),
  column('address', 'Adresse', (row) => address(row.address)),
  coded('status', 'Statut', 'ExternalCustomerView'),
]
const siteColumns = [
  column('id', 'ID', 'id'),
  column('name', 'Nom', 'name'),
  column('customerName', 'Client', (row) => row.customerName ?? ''),
  column('address', 'Adresse', (row) => address(row.address)),
  // Un site sans position renvoie null : cellule vide, jamais « null ».
  column('latitude', 'Latitude', (row) => row.latitude ?? ''),
  column('longitude', 'Longitude', (row) => row.longitude ?? ''),
  coded('status', 'Statut', 'ExternalSiteView'),
]
const collaboratorColumns = [
  column('id', 'ID', 'id'),
  column('name', 'Nom', (row) => personName(row)),
  column('position', 'Poste', 'position'),
  column('email', 'E-mail', 'email'),
  column('isPlannable', 'Planifiable', (row) => (row.isPlannable ? 'oui' : 'non')),
  coded('status', 'Statut', 'ExternalCollaboratorView'),
]
// Services et tournées ont chacun leur schéma, donc leurs libellés.
const serviceColumnsOf = (schema) => [
  column('id', 'ID', 'id'),
  column('title', 'Intitulé', 'title'),
  coded('activityType', 'Activité', schema),
  column('startAt', 'Début', (row) => formatDateTime(row.startAt)),
  column('endAt', 'Fin', (row) => formatDateTime(row.endAt)),
  column('site', 'Site', (row) => row.siteName ?? (row.siteId == null ? '' : `#${row.siteId}`)),
  column('agent', 'Collaborateur', (row) => personName(row.agent)),
  coded('status', 'Statut', schema),
  column('published', 'Planifiée', (row) => (row.published ? 'oui' : 'non')),
]
const breakColumns = [
  column('id', 'ID', 'id'),
  column('serviceId', 'Service (ID)', 'serviceId'),
  coded('type', 'Type', 'ExternalServiceBreakView'),
  column('startAt', 'Début', (row) => formatDateTime(row.startAt)),
  column('endAt', 'Fin', (row) => formatDateTime(row.endAt)),
  column('durationMinutes', 'Durée (min)', 'durationMinutes'),
  coded('status', 'Statut', 'ExternalServiceBreakView'),
]
const planningColumns = {
  services: serviceColumnsOf('ExternalServiceView'),
  circuits: [
    ...serviceColumnsOf('ExternalCircuitView'),
    column('steps', 'Étapes', (row) => row.steps?.length ?? 0),
  ],
  breaks: breakColumns,
}
const unavailabilityColumns = [
  column('id', 'ID', 'id'),
  column('agent', 'Collaborateur', (row) => {
    const c = lookups.value.collaborators.find((x) => x.id === row.agentId)
    return (c && personName(c)) || `#${row.agentId}`
  }),
  column('startAt', 'Début', (row) => formatDateTime(row.startAt)),
  column('endAt', 'Fin', (row) => formatDateTime(row.endAt)),
  column('type', 'Type', (row) => typeDisplay(row)),
  column('comment', 'Commentaire', (row) => row.comment ?? ''),
]
const unavailabilityTypeColumns = [
  column('id', 'ID', 'id'),
  column('name', 'Nom', 'name'),
  column('enabled', 'Actif', (row) => (row.enabled ? 'oui' : 'non')),
]
const listOptions = Object.entries(PLANNING_LISTS).map(([value, l]) => ({ label: l.label, value }))

const customerStatuses = ['active', 'disabled', 'archived', 'all']
const collaboratorStatuses = ['active', 'no_access', 'archived', 'all']
const serviceStatuses = [
  'pending',
  'late',
  'not_realized',
  'in_progress',
  'in_extension',
  'finished',
  'interrupted',
  'paused',
  'archived',
  'unprogrammed',
  'not_finished',
  'unpublished',
]

const customerStatus = ref('active')
const customerSearch = ref('')
const siteStatus = ref('active')
const siteCustomer = ref(null)
const siteSearch = ref('')
const collaboratorStatus = ref('active')
const collaboratorSearch = ref('')

const list = ref('services')
const week = weekRange()
const from = ref(week.from)
const to = ref(week.to)
const site = ref(null)
const customer = ref(null)
const agent = ref(null)
const unavailabilityFrom = ref(week.from)
const unavailabilityTo = ref(week.to)
const unavailabilityAgent = ref(null)
const statuses = ref([])
const updatedSince = ref('')
const published = ref(null)
// /circuits refuse (400) le statut unpublished, propre aux vacations.
const statusOptions = computed(() =>
  list.value === 'services' ? serviceStatuses : serviceStatuses.filter((s) => s !== 'unpublished'),
)
watch(statusOptions, (opts) => {
  statuses.value = statuses.value.filter((s) => opts.includes(s))
})

// `name` n'est envoyé qu'à partir de 2 caractères utiles : en dessous, l'API répond 400.
const customerQuery = computed(() => ({
  status: customerStatus.value,
  name: nameParam(customerSearch.value),
}))
const siteQuery = computed(() => ({
  status: siteStatus.value,
  customer: siteCustomer.value,
  name: nameParam(siteSearch.value),
}))
const collaboratorQuery = computed(() => ({
  status: collaboratorStatus.value,
  name: nameParam(collaboratorSearch.value),
}))
// Chaque liste ne reçoit que ses paramètres documentés : les filtres masqués ne partent pas.
const planningQuery = computed(() =>
  planningListQuery(list.value, {
    from: from.value,
    to: to.value,
    site: site.value,
    customer: customer.value,
    agent: agent.value,
    updatedSince: updatedSince.value || undefined,
    status: statuses.value.length ? statuses.value.join(',') : undefined,
    published: published.value,
  }),
)

const unavailabilityQueryParams = computed(() =>
  unavailabilityQuery({
    from: unavailabilityFrom.value,
    to: unavailabilityTo.value,
    agent: unavailabilityAgent.value,
  }),
)

// L'API exige une plage from (inclus) / to (exclu) de 31 jours au plus : on évite un 400 évitable.
function rangeErrorOf(start, end, max) {
  if (!start || !end) return 'Renseignez une date de début et une date de fin.'
  const days = daysBetween(start, end)
  if (!(days > 0)) return 'La fin (exclue) doit être postérieure au début.'
  if (days > max) return `La plage ne peut pas dépasser ${max} jours.`
  return null
}
const rangeError = computed(() =>
  rangeErrorOf(
    from.value,
    to.value,
    planningQuery.value.updatedSince ? MAX_RANGE_DAYS_SYNC : MAX_RANGE_DAYS,
  ),
)
const unavailabilityRangeError = computed(() =>
  rangeErrorOf(unavailabilityFrom.value, unavailabilityTo.value, MAX_RANGE_DAYS),
)

// Onglet « Autres ressources » : une seule définition déclarative (READ_RESOURCES), liste puis détail JSON.
const resourceOptions = READ_RESOURCES.map((r) => ({ label: r.label, value: r.key }))
const resourceKey = ref(READ_RESOURCES[0].key)
const othersFrom = ref(week.from)
const othersTo = ref(week.to)
const othersSite = ref(null)
const detail = ref(null)
const resource = computed(() => READ_RESOURCES.find((r) => r.key === resourceKey.value))
const resourceColumns = computed(() =>
  resource.value.columns.map((c) =>
    c.schema ? coded(c.name, c.label, c.schema) : column(c.name, c.label, c.field),
  ),
)
const resourcePath = computed(() => resource.value.path(othersSite.value))
const resourceQuery = computed(() =>
  readQuery(resource.value, { from: othersFrom.value, to: othersTo.value }),
)
const resourceRangeError = computed(() =>
  resource.value.period === 'none'
    ? null
    : rangeErrorOf(othersFrom.value, othersTo.value, MAX_RANGE_DAYS),
)
const resourceReady = computed(
  () => !resourceRangeError.value && (!resource.value.needsSite || othersSite.value != null),
)
// Le détail d'une ligne n'a de sens que pour la liste affichée : on l'efface dès qu'elle change,
// et la réponse d'une lecture encore en cours est écartée (compteur incrémenté aussi ici).
let detailSeq = 0
watch([resourceKey, othersSite, othersFrom, othersTo], () => {
  detailSeq++
  detail.value = null
})
async function loadDetail(path) {
  const seq = ++detailSeq
  const result = await api.get(path)
  if (seq === detailSeq) detail.value = result
}
const onResourceRow = (row) =>
  resource.value.detailPath && loadDetail(resource.value.detailPath(row))

// Le signal de retrait réduit à l'identifiant n'existe qu'avec updatedSince et published=true.
const unpublishedNote = computed(() => {
  const q = planningQuery.value
  return Boolean(
    list.value === 'services' &&
    q.status?.includes('unpublished') &&
    !(q.updatedSince && q.published === 'true'),
  )
})

const siteOptions = computed(() => lookups.value.sites.map((s) => ({ label: s.name, value: s.id })))
const customerOptions = computed(() =>
  lookups.value.customers.map((c) => ({ label: c.name, value: c.id })),
)
const agentOptions = computed(() =>
  lookups.value.collaborators.map((c) => ({ label: personName(c) || `#${c.id}`, value: c.id })),
)
</script>

<template>
  <div>
    <q-tabs v-model="tab" align="left" dense active-color="primary" indicator-color="primary">
      <q-tab name="customers" label="Clients" />
      <q-tab name="sites" label="Sites" />
      <q-tab name="collaborators" label="Collaborateurs" />
      <q-tab name="planning" label="Planning" />
      <q-tab name="unavailabilities" label="Indisponibilités" />
      <q-tab name="others" label="Autres ressources" />
    </q-tabs>
    <q-separator class="q-mb-md" />

    <q-tab-panels v-model="tab" animated keep-alive>
      <q-tab-panel name="customers">
        <div class="row q-gutter-md q-mb-md">
          <q-select
            v-model="customerStatus"
            :options="customerStatuses"
            label="Statut"
            dense
            outlined
            style="min-width: 160px"
          />
          <q-input
            v-model="customerSearch"
            label="Nom contient"
            dense
            outlined
            clearable
            maxlength="100"
            debounce="400"
            style="min-width: 240px"
          />
        </div>
        <PagedTable path="/customers" :columns="customerColumns" :query="customerQuery" />
      </q-tab-panel>

      <q-tab-panel name="sites">
        <div class="row q-gutter-md q-mb-md">
          <q-select
            v-model="siteStatus"
            :options="customerStatuses"
            label="Statut"
            dense
            outlined
            style="min-width: 160px"
          />
          <q-select
            v-model="siteCustomer"
            :options="customerOptions"
            label="Client"
            dense
            outlined
            clearable
            emit-value
            map-options
            style="min-width: 240px"
          />
          <q-input
            v-model="siteSearch"
            label="Nom contient"
            dense
            outlined
            clearable
            maxlength="100"
            debounce="400"
            style="min-width: 240px"
          />
        </div>
        <PagedTable path="/sites" :columns="siteColumns" :query="siteQuery" />
      </q-tab-panel>

      <q-tab-panel name="collaborators">
        <div class="row q-gutter-md q-mb-md">
          <q-select
            v-model="collaboratorStatus"
            :options="collaboratorStatuses"
            label="Statut"
            dense
            outlined
            style="min-width: 160px"
          />
          <q-input
            v-model="collaboratorSearch"
            label="Nom contient"
            dense
            outlined
            clearable
            maxlength="100"
            debounce="400"
            style="min-width: 240px"
          />
        </div>
        <PagedTable
          path="/collaborators"
          :columns="collaboratorColumns"
          :query="collaboratorQuery"
        />
      </q-tab-panel>

      <q-tab-panel name="planning">
        <div class="row q-gutter-md q-mb-md items-center">
          <span id="planning-list-label" class="text-subtitle2">Liste</span>
          <q-btn-toggle
            v-model="list"
            :options="listOptions"
            role="group"
            aria-labelledby="planning-list-label"
            no-caps
            unelevated
            toggle-color="primary"
          />
        </div>
        <div class="row q-gutter-md q-mb-md items-start">
          <q-input v-model="from" type="date" label="Du (inclus)" dense outlined />
          <q-input v-model="to" type="date" label="Au (exclu)" dense outlined />
          <q-select
            v-model="site"
            :options="siteOptions"
            label="Site"
            dense
            outlined
            clearable
            emit-value
            map-options
            style="min-width: 200px"
          />
          <q-select
            v-if="list === 'services'"
            v-model="customer"
            :options="customerOptions"
            label="Client"
            dense
            outlined
            clearable
            emit-value
            map-options
            style="min-width: 200px"
          />
          <q-select
            v-model="agent"
            :options="agentOptions"
            label="Collaborateur"
            dense
            outlined
            clearable
            emit-value
            map-options
            style="min-width: 200px"
          />
          <q-select
            v-if="list !== 'breaks'"
            v-model="statuses"
            :options="statusOptions"
            label="Statuts"
            dense
            outlined
            multiple
            use-chips
            clearable
            style="min-width: 240px"
          />
          <q-select
            v-model="published"
            :options="PUBLISHED_OPTIONS"
            label="Publication"
            dense
            outlined
            emit-value
            map-options
            style="min-width: 160px"
          />
          <q-input
            v-if="list === 'services'"
            v-model="updatedSince"
            type="date"
            label="Modifiées depuis (synchronisation)"
            dense
            outlined
            clearable
          />
        </div>
        <q-banner v-if="unpublishedNote" class="demo-note q-mb-md" dense>
          Le statut « unpublished » est un signal de retrait réduit à l'identifiant : l'API ne le
          renvoie qu'en synchronisation (« Modifiées depuis ») avec « Planifiées ». Sans filtre de
          publication, une vacation déplanifiée arrive en entier, avec published à false.
        </q-banner>
        <q-banner v-if="rangeError" class="demo-warn q-mb-md" dense>{{ rangeError }}</q-banner>
        <PagedTable
          :path="PLANNING_LISTS[list].path"
          :columns="planningColumns[list]"
          :query="planningQuery"
          :ready="!rangeError"
        />
      </q-tab-panel>

      <q-tab-panel name="unavailabilities">
        <div class="row q-gutter-md q-mb-md items-start">
          <q-input v-model="unavailabilityFrom" type="date" label="Du (inclus)" dense outlined />
          <q-input v-model="unavailabilityTo" type="date" label="Au (exclu)" dense outlined />
          <q-select
            v-model="unavailabilityAgent"
            :options="agentOptions"
            label="Collaborateur"
            dense
            outlined
            clearable
            emit-value
            map-options
            style="min-width: 200px"
          />
        </div>
        <q-banner class="demo-note q-mb-md" dense>
          Une indisponibilité d'un type sensible arrive avec type, commentaire et décompte masqués
          tant que la clé n'a pas l'option « motifs d'absence sensibles » ; la période reste exacte.
        </q-banner>
        <q-banner v-if="unavailabilityRangeError" class="demo-warn q-mb-md" dense>
          {{ unavailabilityRangeError }}
        </q-banner>
        <PagedTable
          :path="UNAVAILABILITIES_PATH"
          :columns="unavailabilityColumns"
          :query="unavailabilityQueryParams"
          :ready="!unavailabilityRangeError"
        />
        <div class="text-subtitle2 q-mt-lg q-mb-sm">Types d'indisponibilité</div>
        <PagedTable :path="UNAVAILABILITY_TYPES_PATH" :columns="unavailabilityTypeColumns" />
      </q-tab-panel>

      <q-tab-panel name="others">
        <div class="row q-gutter-md q-mb-md items-start">
          <q-select
            v-model="resourceKey"
            :options="resourceOptions"
            label="Ressource"
            dense
            outlined
            emit-value
            map-options
            style="min-width: 260px"
          />
          <template v-if="resource.period !== 'none'">
            <q-input v-model="othersFrom" type="date" label="Du (inclus)" dense outlined />
            <q-input v-model="othersTo" type="date" label="Au (exclu)" dense outlined />
          </template>
          <q-select
            v-if="resource.needsSite"
            v-model="othersSite"
            :options="siteOptions"
            label="Site"
            dense
            outlined
            emit-value
            map-options
            style="min-width: 240px"
          />
        </div>
        <q-banner v-if="resource.note" class="demo-note q-mb-md" dense>{{
          resource.note
        }}</q-banner>
        <q-banner v-if="resourceRangeError" class="demo-warn q-mb-md" dense>
          {{ resourceRangeError }}
        </q-banner>
        <template v-if="resource.single">
          <q-btn
            label="Lire"
            color="primary"
            no-caps
            :disable="!resourceReady"
            @click="loadDetail(resourcePath)"
          />
        </template>
        <PagedTable
          v-else
          :path="resourcePath"
          :columns="resourceColumns"
          :query="resourceQuery"
          :ready="resourceReady"
          @row-click="onResourceRow"
        />
        <div v-if="detail" class="q-mt-md">
          <div class="text-subtitle2 q-mb-sm">Détail</div>
          <ExchangePanel :exchange="detail" />
        </div>
      </q-tab-panel>
    </q-tab-panels>
  </div>
</template>
