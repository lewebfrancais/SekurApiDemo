import { describe, expect, it } from 'vitest'
import { COMPATIBLE_API_VERSION, compareVersions, versionNotice } from './version.js'

describe('compareVersions', () => {
  it('compare numériquement chaque segment x.y.z', () => {
    expect(compareVersions('1.5.0', '1.10.0')).toBe(-1)
    expect(compareVersions('1.10.0', '1.5.0')).toBe(1)
    expect(compareVersions('1.5.0', '1.5.0')).toBe(0)
    expect(compareVersions('2.0.0', '1.9.9')).toBe(1)
  })
})

describe('versionNotice', () => {
  it('ne dit rien quand la version est celle de la démo, inconnue ou illisible', () => {
    expect(versionNotice(COMPATIBLE_API_VERSION)).toBeNull()
    expect(versionNotice(null)).toBeNull()
    expect(versionNotice('abc')).toBeNull()
  })

  it('prévient quand l’API est plus ancienne : écrans 404/400 possibles', () => {
    const text = versionNotice('1.4.3')
    expect(text).toMatch(/1\.4\.3/)
    expect(text).toMatch(/404 ou 400/)
  })

  it('prévient quand l’API est plus récente : nouveautés non montrées', () => {
    const text = versionNotice('2.0.0')
    expect(text).toMatch(/2\.0\.0/)
    expect(text).toMatch(/nouveautés/)
  })
})
