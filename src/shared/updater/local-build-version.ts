// `build:mac` stamps `<version>-local.<ms>.<commit>` (config/scripts/desktop-distribution/macos/build-mac-local.mjs).
const LOCAL_BUILD_SUFFIX = /[-.]local\.\d+\.[0-9A-Za-z-]+$/

/** A build made on this computer, such as a fork; never a published release. */
export function isLocalBuildVersion(version: string): boolean {
  return LOCAL_BUILD_SUFFIX.test(version.trim())
}

/** The release a local build was made from (`1.4.311-local.<ms>.<commit>` is `1.4.311`); any other version as it is. */
export function localBuildBaseVersion(version: string): string {
  return isLocalBuildVersion(version) ? version.trim().replace(LOCAL_BUILD_SUFFIX, '') : version
}
