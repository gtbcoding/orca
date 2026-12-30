// electron-updater compares a manifest's `minimumSystemVersion` with os.release(), the Darwin version.
// Darwin minors drift from macOS minors (12.6 and 12.7 both report Darwin 21.6), so each minor floor
// needs a verified entry; truncating 15.4 to 24.0.0 would offer the update to macOS 15.0.
const MINOR_FLOOR_DARWIN_VERSIONS: Readonly<Record<string, string>> = {
  // 13.3.x runs Darwin 22.4.0; 13.4 and 13.4.1 run 22.5.0.
  '13.4': '22.5.0'
}

// macOS 11-15 run Darwin 20-24; macOS 26 runs Darwin 25.
function macosMajorForDarwinMajor(darwinMajor: number): number | null {
  if (darwinMajor < 20) {
    return null
  }
  return darwinMajor <= 24 ? darwinMajor - 9 : darwinMajor + 1
}

/** The macOS version a manifest's parsed Darwin floor stands for, e.g. [22, 5, 0] -> 13.4. */
export function macosVersionForDarwinFloor(darwinParts: readonly number[]): string | null {
  const [major = 0, minor = 0, patch = 0] = darwinParts
  const darwinVersion = `${major}.${minor}.${patch}`
  const minorFloor = Object.entries(MINOR_FLOOR_DARWIN_VERSIONS).find(
    ([, darwin]) => darwin === darwinVersion
  )
  if (minorFloor) {
    return minorFloor[0]
  }
  const macosMajor = macosMajorForDarwinMajor(major)
  return macosMajor === null ? null : String(macosMajor)
}
