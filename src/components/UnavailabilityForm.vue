<script setup>
// Crée une indisponibilité ; la modification et la suppression ne visent que celles créées ici.
import { computed, onMounted, reactive, ref } from 'vue'
import { useQuasar } from 'quasar'
import ExchangePanel from './ExchangePanel.vue'
import {
  UNAVAILABILITIES_PATH,
  UNAVAILABILITY_TYPES_PATH,
  createBody,
  patchBody,
} from '../api/unavailabilities.js'
import { askConfirm } from '../composables/useConfirm.js'
import {
  api,
  createdIds,
  lookups,
  personName,
  quietApi,
  writesEnabled,
} from '../composables/useDemo.js'

const KEY = 'agent-unavailabilities'
const $q = useQuasar()

const form = reactive({
  agentId: null,
  typeId: null,
  startAt: '',
  endAt: '',
  comment: '',
  duration: '',
})
const types = ref([])
const selectedId = ref(null)
const exchange = ref(null)
const loading = ref(false)

const agentOptions = computed(() =>
  lookups.value.collaborators.map((c) => ({ label: personName(c) || `#${c.id}`, value: c.id })),
)
const typeOptions = computed(() => types.value.map((t) => ({ label: t.name, value: t.id })))
// L'Explorateur peut y ranger un identifiant seul : on le lit comme une liste d'un élément.
const ids = computed(() => [createdIds[KEY] ?? []].flat())
const canAct = computed(
  () => writesEnabled.value && ids.value.includes(selectedId.value) && !loading.value,
)
const canCreate = computed(
  () =>
    writesEnabled.value &&
    form.agentId &&
    form.typeId &&
    form.startAt &&
    form.endAt &&
    !loading.value,
)

onMounted(async () => {
  // Limite : 100 premiers types ; seuls les types actifs sont acceptés à l'écriture.
  const res = (await quietApi.get(UNAVAILABILITY_TYPES_PATH, { limit: 100 })).response
  if (res?.ok) types.value = res.body.data.filter((t) => t.enabled)
})

/** Corps du formulaire, ou null (avec un message) s'il est invalide ou vide. */
function bodyOf(build) {
  try {
    const body = build(form)
    if (Object.keys(body).length) return body
    $q.notify({ type: 'warning', message: 'Renseignez au moins un champ à modifier.' })
  } catch (error) {
    $q.notify({ type: 'negative', message: error.message })
  }
  return null
}

async function create() {
  const body = bodyOf(createBody)
  if (!body) return
  loading.value = true
  exchange.value = await api.post(UNAVAILABILITIES_PATH, body)
  const created = exchange.value.response
  if (created?.status === 201 && created.body?.id) {
    const id = created.body.id
    createdIds[KEY] = [...ids.value, id]
    selectedId.value = id
    $q.notify({ type: 'positive', message: `Indisponibilité #${id} créée.` })
  }
  loading.value = false
}

async function update() {
  const id = selectedId.value
  if (!ids.value.includes(id)) return
  const body = bodyOf(patchBody)
  if (!body) return
  loading.value = true
  exchange.value = await api.patch(`${UNAVAILABILITIES_PATH}/${id}`, body)
  if (exchange.value.response?.ok) {
    $q.notify({ type: 'positive', message: `Indisponibilité #${id} modifiée.` })
  }
  loading.value = false
}

async function remove() {
  const id = selectedId.value
  if (!ids.value.includes(id)) return
  const lines = [
    `DELETE ${UNAVAILABILITIES_PATH}/${id} : suppression définitive, avec la clé suppression.`,
  ]
  if (!(await askConfirm($q, 'Supprimer', lines))) return
  loading.value = true
  exchange.value = await api.delete(`${UNAVAILABILITIES_PATH}/${id}`, undefined, {
    keyLevel: 'delete',
  })
  if (exchange.value.response?.ok) {
    createdIds[KEY] = ids.value.filter((known) => known !== id)
    selectedId.value = null
    $q.notify({ type: 'positive', message: `Indisponibilité #${id} supprimée.` })
  }
  loading.value = false
}
</script>

<template>
  <q-card flat bordered>
    <q-card-section>
      <div class="text-h6">Indisponibilités d'un collaborateur</div>
      <div class="text-caption">
        <code>POST /agent-unavailabilities</code> : collaborateur, type et période (dates incluses)
        obligatoires. Le commentaire est préfixé « Démo - ». Le décompte d'heures est facultatif :
        absent, l'API le calcule ; sinon un objet JSON, par exemple <code>{"2030-01-10": 7}</code>,
        ou <code>null</code> pour le désactiver.
      </div>
    </q-card-section>
    <q-card-section class="row q-col-gutter-md">
      <q-select
        v-model="form.agentId"
        :options="agentOptions"
        label="Collaborateur *"
        dense
        outlined
        clearable
        emit-value
        map-options
        class="col-12 col-md-6"
      />
      <q-select
        v-model="form.typeId"
        :options="typeOptions"
        label="Type *"
        dense
        outlined
        clearable
        emit-value
        map-options
        class="col-12 col-md-6"
      />
      <q-input
        v-model="form.startAt"
        type="date"
        label="Premier jour *"
        dense
        outlined
        class="col-12 col-md-3"
      />
      <q-input
        v-model="form.endAt"
        type="date"
        label="Dernier jour *"
        dense
        outlined
        class="col-12 col-md-3"
      />
      <q-input
        v-model="form.comment"
        label="Commentaire"
        maxlength="248"
        hint="Sans information médicale."
        dense
        outlined
        class="col-12 col-md-6"
      />
      <q-input
        v-model="form.duration"
        label="Décompte d'heures (JSON, facultatif)"
        dense
        outlined
        class="col-12"
      />
    </q-card-section>
    <q-card-actions>
      <q-btn color="positive" label="Créer" :loading="loading" :disable="!canCreate" @click="create"
        ><q-tooltip>Envoie POST /agent-unavailabilities avec les champs saisis.</q-tooltip></q-btn
      >
    </q-card-actions>
    <q-separator />
    <q-card-section class="q-gutter-y-sm">
      <div class="text-subtitle2">Modifier ou supprimer</div>
      <div class="text-caption">
        Seules les indisponibilités créées pendant cette session peuvent être modifiées ou
        supprimées. Modifier n'envoie que les champs renseignés ci-dessus.
      </div>
      <q-select
        v-model="selectedId"
        :options="ids"
        label="Indisponibilité créée"
        dense
        outlined
        :disable="!ids.length"
        class="col-12 col-md-4"
      />
    </q-card-section>
    <q-card-actions>
      <q-btn color="primary" label="Modifier" :disable="!canAct" @click="update"
        ><q-tooltip
          >Envoie PATCH /agent-unavailabilities/{id} avec les champs renseignés.</q-tooltip
        ></q-btn
      >
      <q-btn color="negative" label="Supprimer" :disable="!canAct" @click="remove"
        ><q-tooltip
          >Envoie DELETE /agent-unavailabilities/{id} : exige la clé suppression
          (read_write_delete).</q-tooltip
        ></q-btn
      >
    </q-card-actions>
    <q-card-section v-if="exchange">
      <ExchangePanel :exchange="exchange" />
    </q-card-section>
  </q-card>
</template>
