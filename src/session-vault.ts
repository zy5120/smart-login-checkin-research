// smart 账号会话存储
// 全部凭证只保存在本机 Keychain，不同步 iCloud、不随备份迁移。
export interface SmartSession {
  schemaVersion: 1
  accessToken: string
  idToken: string
  refreshToken: string
  userId: string
  phone: string
  userName?: string
  // 登录时使用的设备标识（部分接口要求与登录时一致）
  deviceId: string
  expiresAt: string
  issuedAt: string
}

const SESSION_KEY = "smart.companion.v1.session"
const KEYCHAIN_OPTIONS = {
  accessibility: "first_unlock_this_device" as const,
  synchronizable: false,
}

function isSession(value: unknown): value is SmartSession {
  if (!value || typeof value !== "object") return false
  const session = value as Partial<SmartSession>
  return session.schemaVersion === 1 &&
    typeof session.accessToken === "string" &&
    session.accessToken.length > 8 &&
    typeof session.idToken === "string" &&
    typeof session.userId === "string" &&
    typeof session.deviceId === "string" &&
    typeof session.issuedAt === "string"
}

export function loadSession(): SmartSession | null {
  const raw = Keychain.get(SESSION_KEY, { synchronizable: false })
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as unknown
    return isSession(value) ? value : null
  } catch {
    return null
  }
}

export function saveSession(session: SmartSession): void {
  if (!isSession(session)) throw new Error("SESSION_INVALID")
  const saved = Keychain.set(SESSION_KEY, JSON.stringify(session), KEYCHAIN_OPTIONS)
  if (!saved) throw new Error("SESSION_KEYCHAIN_WRITE_FAILED")
}

export function removeSession(): void {
  const removed = Keychain.remove(SESSION_KEY, { synchronizable: false })
  if (!removed && Keychain.contains(SESSION_KEY, { synchronizable: false })) {
    throw new Error("SESSION_KEYCHAIN_REMOVE_FAILED")
  }
}

// 令牌是否还在有效期内（留 2 分钟余量）
export function hasUsableSession(now = Date.now()): boolean {
  const session = loadSession()
  if (!session) return false
  const expires = Date.parse(session.expiresAt)
  return Number.isFinite(expires) ? expires > now + 120_000 : true
}

export function makeSession(input: {
  accessToken: string
  idToken: string
  refreshToken: string
  userId: string
  phone: string
  userName?: string
  deviceId: string
  expiresInSeconds?: number
  now?: Date
}): SmartSession {
  const now = input.now ?? new Date()
  const expiresIn = Math.max(60, Math.min(input.expiresInSeconds ?? 3600, 86_400))
  return {
    schemaVersion: 1,
    accessToken: input.accessToken,
    idToken: input.idToken,
    refreshToken: input.refreshToken,
    userId: input.userId,
    phone: input.phone,
    userName: input.userName,
    deviceId: input.deviceId,
    expiresAt: new Date(now.getTime() + expiresIn * 1000).toISOString(),
    issuedAt: now.toISOString(),
  }
}
