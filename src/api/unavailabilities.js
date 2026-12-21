// Indisponibilités des collaborateurs et référentiel de leurs types.

export const UNAVAILABILITIES_PATH = '/agent-unavailabilities'
export const UNAVAILABILITY_TYPES_PATH = '/agent-unavailability-types'

/** Seuls `from`, `to` (obligatoires) et `agent` sont documentés : `agent` part s'il est renseigné. */
export function unavailabilityQuery({ from, to, agent }) {
  const query = { from, to }
  if (agent !== null && agent !== undefined && agent !== '') query.agent = agent
  return query
}

/** Type d'une indisponibilité ; `typeId`, `typeName`, `comment` et `duration` valent null si le motif est masqué. */
export function typeDisplay(row) {
  return row?.typeName ?? 'Type non communiqué (sensible ou de démonstration)'
}

/** Préfixe des commentaires écrits par la démo : repère les données créées ici. */
export const DEMO_PREFIX = 'Démo - '

const isFilled = (value) => value !== null && value !== undefined && String(value).trim() !== ''

/** `duration` se saisit en JSON ; vide : champ omis (l'API calcule le décompte). */
function parseDuration(text) {
  if (!isFilled(text)) return undefined
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`duration : JSON invalide (${error.message})`, { cause: error })
  }
}

/** Règle du PO : tout commentaire écrit par la démo commence par « Démo - ». */
const withPrefix = (text) => (text.startsWith(DEMO_PREFIX) ? text : `${DEMO_PREFIX}${text}`)

/** Corps de POST : commentaire toujours préfixé « Démo - », décompte facultatif. */
export function createBody({ agentId, typeId, startAt, endAt, comment, duration }) {
  const text = isFilled(comment) ? String(comment).trim() : 'indisponibilité'
  const body = {
    agentId,
    typeId,
    startAt,
    endAt,
    comment: withPrefix(text),
  }
  const parsed = parseDuration(duration)
  if (parsed !== undefined) body.duration = parsed
  return body
}

/** Corps de PATCH : seuls les champs renseignés partent, le commentaire non vide est préfixé comme à la création. */
export function patchBody(form) {
  const body = {}
  for (const key of ['agentId', 'typeId', 'startAt', 'endAt', 'comment']) {
    if (isFilled(form[key])) body[key] = form[key]
  }
  if (body.comment !== undefined) body.comment = withPrefix(String(body.comment).trim())
  const parsed = parseDuration(form.duration)
  if (parsed !== undefined) body.duration = parsed
  return body
}
