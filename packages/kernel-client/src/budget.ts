// KR2: the kernel's kept-results store budget by device (kept-results design 3.5: phone 48 MB, laptop 128 MB,
// desktop 384 MB a kernel). Nothing set it before (8 Dec 2026), so every device ran at the store's 128 MB default, and
// a zoom across six or seven worlds (Earth alone keeps about 25 MB of tiles, atlas and plates) pushed out the first.

/**
 * The byte budget for `navigator.deviceMemory` (GB, rounded down by the browser; at most 8 in Chromium, absent in
 * Firefox and Safari): 2 GB or less a phone, 4 GB a laptop, 8 GB a desktop; unknown keeps the laptop figure.
 */
export function keptBudget(memory_gb: number | undefined): number {
  const mb = memory_gb === undefined || !Number.isFinite(memory_gb) ? 128 : memory_gb <= 2 ? 48 : memory_gb < 8 ? 128 : 384;
  return mb * 1024 * 1024;
}
