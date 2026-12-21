export function formatError(response) {
  const body = response?.body && typeof response.body === 'object' ? response.body : {}
  return {
    status: response?.status ?? null,
    code: body.code ?? response?.status ?? null,
    message: body.message ?? null,
    reason: body.reason ?? null,
    violations: Array.isArray(body.violations) ? body.violations : [],
    warnings: Array.isArray(body.warnings) ? body.warnings : [],
    retryAfter: retryAfterSeconds(response?.headers),
  }
}

export function retryAfterSeconds(headers = {}) {
  const raw = headers['retry-after']
  const seconds = Number.parseInt(raw, 10)
  return Number.isFinite(seconds) ? seconds : null
}

const REASONS_422 = {
  validation_failed:
    'Le corps est invalide : champ inconnu, obligatoire absent ou mal formé. Les champs en cause sont listés dans `violations`.',
  reference_not_found:
    "Un identifiant référencé (site, collaborateur, spécialité) est introuvable dans l'agence, ou le planning ne le propose pas.",
  business_rule:
    "Une règle métier est violée (dates, durée, spécialité...), y compris un ajout rattaché à un client ou un site archivé ou désactivé (depuis la 1.0.8) ou un collaborateur restreint planifié hors de son périmètre (« Le collaborateur n'a pas accès à ce site. », non acquittable).",
  period_closed: 'Le mois de la vacation est clôturé : aucune clé API ne contourne cette règle.',
  planning_conflict:
    "Le réglage de l'agence interdit ce conflit de planning (par exemple deux vacations qui se chevauchent). Il ne s'acquitte pas.",
  confirmation_required:
    "Le planning signale des avertissements à confirmer. Recopiez leurs codes dans `acknowledgedWarnings` pour forcer l'écriture : dans le corps, ou en paramètre d'URL pour un DELETE.",
  unsupported_service_type:
    'Ce type de service ne passe pas par cette route (tournée, archivée...).',
  idempotency_key_reused: "Cette Idempotency-Key a déjà servi pour un autre corps d'écriture.",
}

// Trois plafonds par agence et toutes clés confondues ; le message du 429 dit lequel est atteint.
// Le nombre de requêtes par minute vient de X-RateLimit-Limit, jamais d'une constante.
function rateLimitCause(message, headers) {
  const limit = Number.parseInt(headers['x-ratelimit-limit'], 10)
  const count = (unit) => (Number.isFinite(limit) ? ` (${limit} ${unit} par minute)` : '')
  if (/quota de lecture/i.test(message ?? '')) {
    return `Le quota de lecture de l'agence est atteint${count('lectures GET')}. Les écritures restent possibles.`
  }
  if (/quota d.écriture/i.test(message ?? '')) {
    return `Le quota d'écriture de l'agence est atteint${count('écritures POST, PATCH ou DELETE')}, y compris les écritures refusées en 403 ou 422. Les lectures restent possibles.`
  }
  if (/simultan/i.test(message ?? '')) {
    return "Le plafond de requêtes simultanées de l'agence est atteint, lectures et écritures confondues."
  }
  return "Un plafond de l'agence est atteint : quota de lecture, quota d'écriture ou requêtes simultanées."
}

/**
 * @returns {{ title: string, text: string } | null} null pour une réponse réussie.
 */
export function explainError(response) {
  if (!response || response.status < 400) return null
  const { status, reason, retryAfter, message } = formatError(response)
  const body = response.body && typeof response.body === 'object' ? response.body : {}
  switch (status) {
    case 401:
      return {
        title: '401 - Clé absente ou invalide',
        text: "L'API n'a pas reconnu la clé : absente, inconnue, révoquée, ou accès API désactivé pour l'agence. Le message reste identique quelle que soit la cause, pour ne rien révéler.",
      }
    case 403:
      if (reason === 'demo_writes_disabled') {
        return {
          title: '403 - Écritures désactivées par la démo',
          text: "Refus local du proxy de dev, l'API n'a pas été appelée : la démo est en lecture seule tant que DEMO_ALLOW_WRITES=true n'est pas dans .env.local (puis redémarrez npm run dev).",
        }
      }
      if (reason === 'demo_read_key_not_read_only') {
        return {
          title: '403 - Écriture bloquée par la démo (clé lecture)',
          text: "Refus local du proxy de dev, l'API n'a pas été appelée : la clé de lecture de la démo n'est pas de niveau lecture, ou son niveau n'a pas pu être vérifié. Mettez une clé lecture dans SEKUR_API_KEY_READ, ou activez les écritures avec DEMO_ALLOW_WRITES=true.",
        }
      }
      if (reason === 'sensitive_unavailability_type') {
        return {
          title: "403 - Motif d'absence sensible",
          text: "Ce type d'indisponibilité est marqué sensible par l'agence et la clé n'a pas l'option « motifs d'absence sensibles » : sa création, sa suppression et sa modification sont refusées quel que soit le champ modifié, même la seule période. Une indisponibilité sans type est traitée de la même façon. En lecture, ses champs `typeId`, `typeName`, `comment` et `duration` sont masqués (`null`). Aucun niveau de clé ne remplace l'option : rien n'est écrit.",
        }
      }
      if (
        reason === 'access_level_insufficient' &&
        body.requiredAccessLevel === 'read_write_delete'
      ) {
        return {
          title: '403 - Clé suppression exigée',
          text: "Supprimer (DELETE) exige une clé de niveau `read_write_delete`. Depuis la 1.0.8, archiver un collaborateur (`PATCH` avec `status` à `archived`) l'exige aussi : une clé `read_write` ne suffit plus. Le corps indique `accessLevel` (niveau de la clé) et `requiredAccessLevel`. Rien n'est écrit.",
        }
      }
      return {
        title: '403 - Niveau de clé insuffisant',
        text: "La clé est valide mais son niveau ne permet pas l'opération (ici une écriture avec une clé lecture). Le refus intervient avant toute lecture du corps : rien n'est écrit. Le corps indique `accessLevel` (niveau de la clé) et `requiredAccessLevel` (niveau exigé).",
      }
    case 409:
      if (body.conflictingUnavailability) {
        const { id, startAt, endAt } = body.conflictingUnavailability
        return {
          title: "409 - Chevauchement d'indisponibilité",
          text: `Le collaborateur a déjà l'indisponibilité ${id} (du ${startAt} au ${endAt}) sur cette période : rien n'a été écrit.`,
        }
      }
      if (reason === 'concurrent_modification') {
        return {
          title: '409 - Modification concurrente',
          text: "L'indisponibilité a été modifiée entre-temps par une autre écriture : rien n'a été écrit. Ce n'est pas une erreur du corps. Il faut la relire (GET), puis renvoyer la modification si elle reste voulue.",
        }
      }
      return {
        title: '409 - Conflit',
        text:
          retryAfter != null
            ? `Une requête avec la même clé d'idempotence est encore en cours. Réessayez après ${retryAfter} s, délai donné par l'en-tête Retry-After.`
            : "L'écriture entre en conflit avec l'état actuel : voir le corps de la réponse ci-dessous. Pour un client ou un site, il peut s'agir de deux écritures simultanées d'un élément de même nom : rien n'a été écrit, il suffit de réessayer.",
      }
    case 404:
      return {
        title: '404 - Élément introuvable',
        text: "Inexistant ou appartenant à une autre agence : l'API ne distingue pas les deux cas, pour ne pas révéler l'existence de données d'autres agences.",
      }
    case 413:
      return {
        title: '413 - Corps trop volumineux',
        text: "Une écriture ne dépasse pas 4 Mio (4 194 304 octets). Le refus intervient avant la lecture du JSON : rien n'a été écrit. Le corps ajoute `reason: payload_too_large`.",
      }
    case 422:
      return {
        title: `422 - Écriture refusée${reason ? ` (${reason})` : ''}`,
        text: `${REASONS_422[reason] ?? 'Une règle de validation ou une règle métier a refusé le corps.'} Rien n'a été écrit.`,
      }
    case 429:
      return {
        title: '429 - Limite de débit atteinte',
        text: `${rateLimitCause(message, response.headers ?? {})} ${
          retryAfter != null
            ? `Réessayez après ${retryAfter} s, délai donné par l'en-tête Retry-After.`
            : "Réessayez après le délai de l'en-tête Retry-After."
        } Les en-têtes X-RateLimit-* font foi.`,
      }
    case 400:
      return {
        title: '400 - Requête invalide',
        text: "Paramètre inconnu, valeur de filtre invalide (published n'accepte que true ou false), pagination ou plage de dates invalide, ou JSON illisible (mal formé, qui n'est pas un objet, ou de plus de 7 niveaux d'imbrication). L'API refuse un paramètre non documenté au lieu de l'ignorer.",
      }
    case 405:
      return {
        title: '405 - Méthode non autorisée',
        text: "Cette route n'accepte pas ce verbe HTTP : l'en-tête Allow liste ceux acceptés.",
      }
    case 415:
      return {
        title: '415 - Type de contenu non pris en charge',
        text: "Une écriture envoie un objet JSON avec l'en-tête Content-Type: application/json.",
      }
    case 503:
      return body.maintenance === true
        ? {
            title: '503 - Plateforme en maintenance',
            text: "Maintenance planifiée (champ `maintenance` à `true`) : réessayez après le délai de l'en-tête Retry-After.",
          }
        : {
            title: '503 - Plateforme saturée',
            text: "La plateforme est momentanément saturée. La requête porte les en-têtes X-RateLimit-* mais n'est pas décomptée du quota. Réessayez après le délai de l'en-tête Retry-After.",
          }
    default:
      return {
        title: `${status} - Erreur`,
        text: "L'API a renvoyé une erreur : voir le corps de la réponse ci-dessous.",
      }
  }
}
