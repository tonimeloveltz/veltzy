import { describe, it, expect } from 'vitest'
import { isCompanyFeatureOn } from './use-company-feature'

describe('isCompanyFeatureOn (contrato do catálogo do Hub)', () => {
  it('padrão ligado: ausente = ligado, false desliga', () => {
    expect(isCompanyFeatureOn({}, 'dashboard_enabled')).toBe(true)
    expect(isCompanyFeatureOn(undefined, 'tasks_enabled')).toBe(true)
    expect(isCompanyFeatureOn({ deals_enabled: true }, 'deals_enabled')).toBe(true)
    expect(isCompanyFeatureOn({ management_enabled: false }, 'management_enabled')).toBe(false)
  })

  it('padrão desligado: só true liga', () => {
    expect(isCompanyFeatureOn({}, 'automations_enabled')).toBe(false)
    expect(isCompanyFeatureOn({ sdr_agent_v2: 'true' }, 'sdr_agent_v2')).toBe(false)
    expect(isCompanyFeatureOn({ sdr_agent_v2: true }, 'sdr_agent_v2')).toBe(true)
  })
})
