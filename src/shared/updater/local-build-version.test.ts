import { describe, expect, it } from 'vitest'
import { createLocalBuildVersion } from '../../../config/scripts/desktop-distribution/macos/build-mac-local.mjs'
import { isLocalBuildVersion } from './local-build-version'

describe('isLocalBuildVersion', () => {
  it('knows every version build:mac stamps, and no published one', () => {
    expect(
      isLocalBuildVersion(createLocalBuildVersion('1.4.311', 1765000000000, '5ab18171c12'))
    ).toBe(true)
    expect(isLocalBuildVersion(createLocalBuildVersion('1.4.311-rc.2', 1765000000000, 'abc'))).toBe(
      true
    )
    for (const published of ['1.4.311', '1.4.312-rc.1', '1.4.160-hourly.202607281400']) {
      expect(isLocalBuildVersion(published)).toBe(false)
    }
  })
})
