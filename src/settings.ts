export interface SmartSettings {
  schemaVersion: 1
  savedPhone: string
  deviceId: string
}

const SETTINGS_KEY = "smart.companion.v1.settings"

function randomHex(bytes: number): string {
  let out = ""
  for (let i = 0; i < bytes * 2; i += 1) {
    out += Math.floor(Math.random() * 16).toString(16)
  }
  return out
}

// 与官方 App 一致的 32 位十六进制设备标识（一旦生成就固定）
export function makeDeviceId(): string {
  return randomHex(16)
}

const defaults: SmartSettings = {
  schemaVersion: 1,
  savedPhone: "",
  deviceId: "",
}

export function loadSettings(): SmartSettings {
  const value = Storage.get<SmartSettings>(SETTINGS_KEY)
  if (!value || value.schemaVersion !== 1) {
    const created = { ...defaults, deviceId: makeDeviceId() }
    Storage.set(SETTINGS_KEY, created)
    return created
  }
  if (!value.deviceId) {
    const created = { ...value, deviceId: makeDeviceId() }
    Storage.set(SETTINGS_KEY, created)
    return created
  }
  return { ...defaults, ...value }
}

export function saveSettings(patch: Partial<SmartSettings>): SmartSettings {
  const next = { ...loadSettings(), ...patch, schemaVersion: 1 as const }
  Storage.set(SETTINGS_KEY, next)
  return next
}
