// smart App 接口（中国大陆）
// 说明：以下路由均来自 2026-12-07 的真机抓包（App 7.0.1）。
//   · car-api.smart.cn  OAuth 登录（免签名）
//   · app-api.smart.cn  账号资料（x-auth-* 令牌）
//   · sa2c-api.smart.cn 每日签到（id-token）
// 车况接口在 car-api / gric TSP 上，需要 GRIC v2.1 的 X-SIGNATURE 签名密钥，另行处理。
import { fetch } from "scripting"
import { makeSession, type SmartSession } from "./session-vault"

export const CAR_API = "https://car-api.smart.cn"
export const APP_API = "https://app-api.smart.cn"
export const SA2C_API = "https://sa2c-api.smart.cn"
export const APP_VERSION = "7.0.1"

export function normalizedMobile(value: string): string {
  const digits = value.replace(/\D/g, "")
  if (!/^1\d{10}$/.test(digits)) throw new Error("MOBILE_INVALID")
  return digits
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

// 官方 App 的 x-sdk-date：UTC 时间 20261207T101001Z
function sdkDate(now = new Date()): string {
  return `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}` +
    `T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`
}

function baseHeaders(deviceId: string): Record<string, string> {
  return {
    "content-type": "application/json;charset=UTF-8",
    "accept-language": "zh",
    "x-app-version": APP_VERSION,
    "gray": "v2",
    "x-channel-id": "app",
    "x-device-id": deviceId,
    "x-sdk-date": sdkDate(),
  }
}

function guestHeaders(deviceId: string): Record<string, string> {
  return { ...baseHeaders(deviceId), "x-guest-id": "guest" }
}

function authHeaders(session: SmartSession): Record<string, string> {
  return {
    ...baseHeaders(session.deviceId),
    "x-auth-access-token": session.accessToken,
    "x-auth-token": session.idToken,
    "x-user-id": session.userId,
    "id-token": session.idToken,
  }
}

interface ApiErrorShape {
  code?: unknown
  message?: unknown
  msg?: unknown
  error_msg?: unknown
}

async function requestJSON<T>(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string },
  label: string,
): Promise<T> {
  const response = await fetch(url, {
    method: init.method ?? "GET",
    headers: init.headers,
    body: init.body,
    timeout: 20,
    debugLabel: `smart ${label}`,
  })
  const text = await response.text()
  if (text.length > 1_000_000) throw new Error("SMART_RESPONSE_TOO_LARGE")
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error(`SMART_NON_JSON_${response.status}`)
  }
  if (!response.ok) {
    const shape = (value ?? {}) as ApiErrorShape
    const message = [shape.message, shape.msg, shape.error_msg]
      .find(item => typeof item === "string" && item.trim()) as string | undefined
    const error = new Error(`SMART_HTTP_${response.status}`) as Error & { serverMessage?: string }
    if (message) error.serverMessage = message.trim().slice(0, 200)
    throw error
  }
  return value as T
}

function serverMessageOf(value: unknown): string | undefined {
  const shape = (value ?? {}) as ApiErrorShape
  const message = [shape.message, shape.msg, shape.error_msg]
    .find(item => typeof item === "string" && item.trim()) as string | undefined
  return message?.trim()
}

// —— 手机号是否已注册 ——
export async function checkMobileRegistered(mobile: string, deviceId: string): Promise<boolean> {
  const value = await requestJSON<{ code?: unknown; result?: unknown }>(
    `${CAR_API}/bff-car/api/oauth/check_mobile_registered`,
    {
      method: "POST",
      headers: guestHeaders(deviceId),
      body: JSON.stringify({ channel: "app_car", mobile }),
    },
    "check mobile",
  )
  if (String(value.code) !== "200") throw new Error("CHECK_MOBILE_REJECTED")
  return Boolean(value.result)
}

// —— 发送短信验证码 ——
// 必须带腾讯防水墙的 ticket + randstr，否则服务端返回 result:false 且不发短信。
export async function requestSmsCode(
  mobile: string,
  deviceId: string,
  captcha: { ticket: string; randstr: string },
): Promise<true> {
  const body = {
    channel: "app_car",
    mobile,
    expandInfo: { randStr: captcha.randstr },
    validateToken: captcha.ticket,
  }
  const value = await requestJSON<{ code?: unknown; result?: unknown; message?: unknown; success?: unknown }>(
    `${CAR_API}/bff-car/api/oauth/send-sms`,
    { method: "POST", headers: guestHeaders(deviceId), body: JSON.stringify(body) },
    "send sms",
  )
  if (String(value.code) !== "200" || value.success === false) {
    const error = new Error("SMS_REQUEST_REJECTED") as Error & { serverMessage?: string }
    const message = serverMessageOf(value)
    if (message) error.serverMessage = message
    throw error
  }
  if (value.result === false) {
    throw new Error("CAPTCHA_REJECTED")
  }
  return true
}

interface LoginResponse {
  code?: unknown
  success?: unknown
  message?: unknown
  result?: {
    access_token?: unknown
    id_token?: unknown
    refresh_token?: unknown
    expires_in?: unknown
    userId?: unknown
    regFlg?: unknown
  }
}

// —— 短信验证码登录 ——
export async function loginWithSmsCode(
  mobile: string,
  smsCode: string,
  deviceId: string,
): Promise<SmartSession> {
  const value = await requestJSON<LoginResponse>(
    `${CAR_API}/bff-car/api/oauth/sms-code/login`,
    {
      method: "POST",
      headers: guestHeaders(deviceId),
      body: JSON.stringify({ channel: "app_car", mobile, smsCode }),
    },
    "sms login",
  )
  if (String(value.code) !== "200" || !value.result) {
    const error = new Error("LOGIN_REJECTED") as Error & { serverMessage?: string }
    const message = serverMessageOf(value)
    if (message) error.serverMessage = message
    throw error
  }
  const result = value.result
  if (typeof result.access_token !== "string" ||
    typeof result.id_token !== "string" ||
    typeof result.refresh_token !== "string" ||
    String(result.userId ?? "") === "") {
    throw new Error("LOGIN_RESPONSE_INVALID")
  }
  const expiresIn = Number(result.expires_in)
  return makeSession({
    accessToken: result.access_token,
    idToken: result.id_token,
    refreshToken: result.refresh_token,
    userId: String(result.userId),
    phone: mobile,
    deviceId,
    expiresInSeconds: Number.isFinite(expiresIn) ? expiresIn : undefined,
  })
}

// —— 令牌刷新（car-api 登录中心）——
const REFRESH_PATH = "/smartapp-login-car/login/refresh"

export async function refreshSessionToken(session: SmartSession): Promise<SmartSession> {
  const value = await requestJSON<{
    code?: unknown
    data?: Record<string, unknown>
  }>(
    `${CAR_API}${REFRESH_PATH}`,
    {
      method: "POST",
      headers: guestHeaders(session.deviceId),
      body: JSON.stringify({ refresh_token: session.refreshToken }),
    },
    "refresh token",
  )

  if (value.code !== "success" || !value.data) throw new Error("REFRESH_REJECTED")
  const data = value.data
  if (typeof data.access_token !== "string") throw new Error("REFRESH_INVALID")

  const expiresIn = Number(data.expires_in)
  return {
    ...session,
    accessToken: data.access_token,
    idToken: typeof data.id_token === "string" ? data.id_token : session.idToken,
    refreshToken: typeof data.refresh_token === "string" ? data.refresh_token : session.refreshToken,
    expiresAt: new Date(Date.now() + (Number.isFinite(expiresIn) ? expiresIn : 3600) * 1000).toISOString(),
  }
}

export interface SmartProfile {
  userId: string
  userName: string
  phone: string
  avatar?: string
  cityName?: string
  fansCount?: number
}

// —— 签到包装：先查状态，未签才 POST；返回是否“本次真的签了” ——
function beijingDayKey(ts: number): string {
  const date = new Date(ts + 8 * 3600_000)
  return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`
}

export function isSignedToday(info: SignInfo | null): boolean {
  if (!info?.signTime) return false
  return beijingDayKey(info.signTime) === beijingDayKey(Date.now())
}

// 已签到时 POST v2 会返回 400「签到失败」，需要回查状态区分“已签”与真失败
export async function ensureCheckin(session: SmartSession): Promise<{ info: SignInfo; justSigned: boolean }> {
  const status = await fetchSignStatus(session)
  if (isSignedToday(status)) return { info: status, justSigned: false }

  try {
    const info = await checkin(session)
    return { info, justSigned: true }
  } catch (error) {
    const again = await fetchSignStatus(session).catch(() => null)
    if (isSignedToday(again) && again) return { info: again, justSigned: false }
    throw error
  }
}

// —— 账号资料 ——
export async function fetchProfile(session: SmartSession): Promise<SmartProfile> {
  const value = await requestJSON<{ code?: unknown; data?: Record<string, unknown> }>(
    `${APP_API}/smartapp-me/profile/V1`,
    { headers: authHeaders(session) },
    "profile",
  )
  if (value.code !== "success" || !value.data) throw new Error("PROFILE_REJECTED")
  const data = value.data
  return {
    userId: String(data.userId ?? session.userId),
    userName: String(data.userName ?? data.name ?? ""),
    phone: String(data.phone ?? session.phone),
    avatar: typeof data.avatar === "string" ? data.avatar : typeof data.thumbnail === "string" ? data.thumbnail : undefined,
    cityName: typeof data.cityName === "string" ? data.cityName : undefined,
    fansCount: typeof data.fansCount === "number" ? data.fansCount : undefined,
  }
}

export interface SignInfo {
  signCount: number
  signTime?: number
  content?: string
  totalIntegral?: number
}

// —— 每日签到状态（只读，不会签到）——
export async function fetchSignStatus(session: SmartSession): Promise<SignInfo> {
  return requestSignInfo(`${SA2C_API}/api/signs/${session.userId}`, session, "sign status", "SIGN_STATUS_REJECTED")
}

// —— 执行签到（POS `POST /api/signs/v2?newSign=1`，空 body）——
// 注意：`GET /api/signs/{userId}?newSign=1` 只是读状态，不会真的签到。
export async function checkin(session: SmartSession): Promise<SignInfo> {
  const value = await requestJSON<{ code?: unknown; result?: Record<string, unknown>; message?: unknown }>(
    `${SA2C_API}/api/signs/v2?newSign=1`,
    { method: "POST", headers: authHeaders(session) },
    "checkin",
  )
  if (String(value.code) !== "200" || !value.result) {
    const error = new Error("CHECKIN_REJECTED") as Error & { serverMessage?: string }
    const message = serverMessageOf(value)
    if (message) error.serverMessage = message
    throw error
  }
  const result = value.result
  return {
    signCount: Number(result.signCount ?? 0),
    signTime: typeof result.signTime === "number" ? result.signTime : undefined,
    content: typeof result.content === "string" ? result.content : undefined,
    totalIntegral: typeof result.totalIntegral === "number" ? result.totalIntegral : undefined,
  }
}

export interface SignCalendar {
  month: string
  signDays: number[]
  supplementDays: number[]
}

// —— 月度签到日历（只读，不带 newSign）——
export async function fetchSignCalendar(session: SmartSession, month?: string): Promise<SignCalendar> {
  const now = new Date()
  const key = month ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  const value = await requestJSON<{ code?: unknown; result?: Record<string, unknown> }>(
    `${SA2C_API}/api/signs/${session.userId}/${key}`,
    { headers: authHeaders(session) },
    "sign calendar",
  )
  if (String(value.code) !== "200" || !value.result) throw new Error("SIGN_CALENDAR_REJECTED")
  const result = value.result
  const toDay = (ts: unknown): number | null => {
    if (typeof ts !== "number") return null
    const date = new Date(ts + 8 * 3600_000)
    const y = date.getUTCFullYear()
    const m = date.getUTCMonth() + 1
    return `${y}-${String(m).padStart(2, "0")}` === key ? date.getUTCDate() : null
  }
  const rows = (list: unknown): Array<Record<string, unknown>> =>
    Array.isArray(list) ? list as Array<Record<string, unknown>> : []
  const signDays = rows(result.signDetails)
    .map(item => toDay(item.signTime))
    .filter((day): day is number => day !== null)
  const supplementDays = rows(result.supplementDTOList)
    .filter(item => item.supplementSignFlag === true)
    .map(item => toDay(item.signTime))
    .filter((day): day is number => day !== null)
  return { month: key, signDays, supplementDays }
}

// —— 积分余额（签到统计接口，pointsBalance）——
export async function fetchPoints(session: SmartSession): Promise<number | null> {
  const now = new Date()
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  const value = await requestJSON<{ code?: unknown; result?: Record<string, unknown> }>(
    `${SA2C_API}/api/signs/supplement/sign/statistics`,
    {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({ month, smartId: session.userId }),
    },
    "points",
  )
  if (String(value.code) !== "200" || !value.result) return null
  const balance = value.result.pointsBalance
  return typeof balance === "number" ? balance : null
}

async function requestSignInfo(
  url: string,
  session: SmartSession,
  label: string,
  failCode: string,
): Promise<SignInfo> {
  const value = await requestJSON<{ code?: unknown; result?: Record<string, unknown>; message?: unknown }>(
    url,
    { headers: authHeaders(session) },
    label,
  )
  if (String(value.code) !== "200" || !value.result) {
    const error = new Error(failCode) as Error & { serverMessage?: string }
    const message = serverMessageOf(value)
    if (message) error.serverMessage = message
    throw error
  }
  const result = value.result
  return {
    signCount: Number(result.signCount ?? 0),
    signTime: typeof result.signTime === "number" ? result.signTime : undefined,
    content: typeof result.content === "string" ? result.content : undefined,
    totalIntegral: typeof result.totalIntegral === "number" ? result.totalIntegral : undefined,
  }
}
