import { describe, expect, it } from 'vitest'
import { satisfiesOrcaEngineRange } from './plugin-manifest-engine-range'

const LOCAL_BUILD = '1.4.311-local.1797509673908.5ab18171c128'

describe('satisfiesOrcaEngineRange', () => {
  it('ranks a local build as the release it was made from, and nothing above it', () => {
    expect(satisfiesOrcaEngineRange(LOCAL_BUILD, '>=1.4.311')).toBe(true)
    expect(satisfiesOrcaEngineRange(LOCAL_BUILD, '>=1.4.310')).toBe(true)
    expect(satisfiesOrcaEngineRange(LOCAL_BUILD, '>=1.4.312')).toBe(false)
    expect(satisfiesOrcaEngineRange(LOCAL_BUILD, '>=1.5.0')).toBe(false)
    // A local build of a prerelease is still that prerelease.
    expect(satisfiesOrcaEngineRange('1.4.311-rc.2.local.1797509673908.abc', '>=1.4.311')).toBe(
      false
    )
  })

  it('keeps a published prerelease below its release', () => {
    expect(satisfiesOrcaEngineRange('1.4.311-rc.1', '>=1.4.311')).toBe(false)
    expect(satisfiesOrcaEngineRange('1.4.160-hourly.202607281400', '>=1.4.160')).toBe(false)
    expect(satisfiesOrcaEngineRange('1.4.311', '>=1.4.311')).toBe(true)
  })
})
