// Libellés français des valeurs codées, lus dans les descriptions de la spec OpenAPI.
// Seul endroit qui connaît le format texte « Libellés ... : `code` = Libellé, `code` = Libellé. ».

const HEAD = /Libellés[^:]*:/
const PAIR = /`([^`]+)` = ([^`]+?)(?=, `|$)/g

function parse(description) {
  const head = HEAD.exec(description ?? '')
  if (!head) return null
  // La liste s'arrête au premier point suivi d'un blanc ou de la fin du texte.
  const list = description.slice(head.index + head[0].length).split(/\.(?:\s|$)/)[0]
  const pairs = new Map([...list.matchAll(PAIR)].map(([, code, label]) => [code, label.trim()]))
  return pairs.size ? pairs : null
}

/** Map « <Schéma>.<propriété> » ou « <METHOD> <path>?<param> » vers Map code vers libellé. */
export function enumLabels(spec) {
  const result = new Map()
  const add = (key, description) => {
    const pairs = parse(description)
    if (pairs) result.set(key, pairs)
  }
  for (const [name, schema] of Object.entries(spec?.components?.schemas ?? {})) {
    for (const [prop, def] of Object.entries(schema?.properties ?? {})) {
      add(`${name}.${prop}`, def?.description)
      // Les vues de service et de tournée portent leurs libellés dans le titre, sans description.
      add(`${name}.${prop}`, def?.title)
      // Tableau de codes : les libellés sont sur les éléments, la clé reste celle de la propriété.
      add(`${name}.${prop}`, def?.items?.description)
    }
  }
  for (const [path, item] of Object.entries(spec?.paths ?? {})) {
    for (const [method, op] of Object.entries(item ?? {})) {
      for (const param of op?.parameters ?? []) {
        add(`${method.toUpperCase()} ${path}?${param.name}`, param.description)
      }
    }
  }
  return result
}

export function labelOf(labels, key, code) {
  return labels.get(key)?.get(code) ?? String(code ?? '')
}
