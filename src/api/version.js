// Version du contrat d'API que suit la démo, et bandeau quand l'API visée en diffère.

export const COMPATIBLE_API_VERSION = '1.5.0'

const SEMVER = /^\d+\.\d+\.\d+$/

export function compareVersions(a, b) {
  const [pa, pb] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1
  return 0
}

// null : rien à dire (version identique, inconnue ou illisible, par exemple spec injoignable).
export function versionNotice(apiVersion) {
  if (typeof apiVersion !== 'string' || !SEMVER.test(apiVersion)) return null
  const order = compareVersions(apiVersion, COMPATIBLE_API_VERSION)
  if (order === 0) return null
  const head = `L’API visée est en ${apiVersion}, la démo suit la ${COMPATIBLE_API_VERSION} : `
  return order < 0
    ? `${head}certains écrans peuvent répondre 404 ou 400.`
    : `${head}les nouveautés ultérieures ne sont pas montrées (l’Explorateur les liste).`
}
