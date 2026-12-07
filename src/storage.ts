// 签到数据缓存：主 App / intent 写入，小组件读取
export interface SignCache {
  signCount: number
  signTime?: number
  points: number | null
  userName?: string
  updatedAt: number
}

const CACHE_KEY = "smart.companion.v1.signCache"
// 小组件是独立扩展进程，读不到主 App 的私有存储，必须放在共享域
const SHARED = { shared: true }

export function loadSignCache(): SignCache | null {
  const value = Storage.get<SignCache>(CACHE_KEY, SHARED)
  if (!value || typeof value.signCount !== "number") return null
  return value
}

export function saveSignCache(cache: Omit<SignCache, "updatedAt">): SignCache {
  const next: SignCache = { ...cache, updatedAt: Date.now() }
  Storage.set(CACHE_KEY, next, SHARED)
  return next
}
