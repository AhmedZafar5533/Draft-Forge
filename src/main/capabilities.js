/**
 * System Capabilities Detection
 * Detects system RAM and returns a tier classification for gating AI model loading.
 */
import os from 'os'

const GB = 1024 * 1024 * 1024

/**
 * Detect system capabilities and return a tier classification.
 * @returns {{ totalRAM: number, totalRAMGB: string, tier: 'full' | 'standard' | 'lite' }}
 */
export function getSystemCapabilities() {
  const totalRAM = os.totalmem()
  const totalGB = totalRAM / GB

  let tier
  if (totalGB >= 8) {
    tier = 'full'
  } else if (totalGB >= 4) {
    tier = 'standard'
  } else {
    tier = 'lite'
  }

  return {
    totalRAM,
    totalRAMGB: totalGB.toFixed(1),
    tier
  }
}

export default { getSystemCapabilities }
