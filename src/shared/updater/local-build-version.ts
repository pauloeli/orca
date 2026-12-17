// `build:mac` stamps `<version>-local.<ms>.<commit>` (config/scripts/desktop-distribution/macos/build-mac-local.mjs).
const LOCAL_BUILD_SUFFIX = /[-.]local\.\d+\.[0-9A-Za-z-]+$/

/** A build made on this computer, such as a fork; never a published release. */
export function isLocalBuildVersion(version: string): boolean {
  return LOCAL_BUILD_SUFFIX.test(version.trim())
}
