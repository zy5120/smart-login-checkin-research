// smart 小助手 · 签到
// 只做签到：登录管理 + 今日状态 + 连续天数 + 积分
import {
  Button,
  HStack,
  Image,
  LazyVGrid,
  List,
  Navigation,
  NavigationLink,
  NavigationStack,
  ProgressView,
  Script,
  Section,
  Spacer,
  Text,
  VStack,
  useEffect,
  useState,
} from "scripting"
import { ConnectionPage } from "./connection-page"
import {
  ensureCheckin,
  fetchPoints,
  fetchProfile,
  fetchSignCalendar,
  fetchSignStatus,
  refreshSessionToken,
  type SignCalendar,
  type SignInfo,
  type SmartProfile,
} from "./smart-client"
import { hasUsableSession, loadSession, saveSession, type SmartSession } from "./session-vault"
import { loadRunLog, saveSignCache, type RunLog } from "./storage"

const ACCENT = "#0F0F0F"
const GREEN = "#30D158"

declare const Dialog: { alert(options: { title?: string; message: string }): Promise<void> }

function Row({ icon, title, value, tint }: { icon: string; title: string; value: string; tint?: string }) {
  return (
    <HStack spacing={10} padding={{ vertical: 4 }}>
      <Image systemName={icon} font="body" foregroundStyle={(tint ?? "secondaryLabel") as any} frame={{ width: 26 }} />
      <Text foregroundStyle="label">{title}</Text>
      <Spacer />
      <Text foregroundStyle="secondaryLabel" lineLimit={1}>{value}</Text>
    </HStack>
  )
}

function describeError(error: unknown): string {
  const code = error instanceof Error ? error.message : String(error)
  const serverMessage = (error as { serverMessage?: unknown } | null)?.serverMessage
  const text = typeof serverMessage === "string" ? serverMessage : ""
  if (code === "SESSION_MISSING" || code.startsWith("REFRESH_") || /exp.*claim expired|Invalid token/i.test(text)) {
    return "登录已过期，请点右上角齿轮重新登录。"
  }
  if (text) return text
  if (code.startsWith("SMART_HTTP_")) return `请求失败（HTTP ${code.replace("SMART_HTTP_", "")}）`
  return "加载失败，请稍后重试。"
}

function beijingDateKey(ts: number): string {
  const date = new Date(ts + 8 * 3600_000)
  return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`
}

function isSignedOn(info: SignInfo | null): boolean {
  return Boolean(info?.signTime && beijingDateKey(info.signTime) === beijingDateKey(Date.now()))
}

const WEEK_LABELS = ["日", "一", "二", "三", "四", "五", "六"]

function buildMonthGrid(year: number, month: number): Array<Array<number | null>> {
  const firstWeekday = new Date(year, month - 1, 1).getDay()
  const totalDays = new Date(year, month, 0).getDate()
  const cells: Array<number | null> = []
  for (let i = 0; i < firstWeekday; i += 1) cells.push(null)
  for (let day = 1; day <= totalDays; day += 1) cells.push(day)
  while (cells.length % 7 !== 0) cells.push(null)
  const weeks: Array<Array<number | null>> = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

function DayCell({ day, signed, today }: { day: number | null; signed: boolean; today: boolean }) {
  if (!day) return <VStack frame={{ maxWidth: Infinity, height: 32 }} />
  return (
    <VStack frame={{ maxWidth: Infinity, height: 32 }} alignment="center">
      <VStack
        frame={{ width: 28, height: 28 }}
        alignment="center"
        background={(signed ? GREEN : undefined) as any}
        clipShape={{ type: "capsule", style: "continuous" }}
        border={today && !signed ? { style: GREEN as any, width: 1.2 } : undefined}
      >
        <Text
          font="caption"
          fontWeight={signed || today ? "semibold" : "regular"}
          foregroundStyle={signed ? "#FFFFFF" : today ? GREEN : "secondaryLabel"}
        >
          {String(day)}
        </Text>
      </VStack>
    </VStack>
  )
}

export function MainPage() {
  const [session, setSession] = useState<SmartSession | null>(loadSession())
  const [profile, setProfile] = useState<SmartProfile | null>(null)
  const [signInfo, setSignInfo] = useState<SignInfo | null>(null)
  const [points, setPoints] = useState<number | null>(null)
  const [calendar, setCalendar] = useState<SignCalendar | null>(null)
  const [runLog, setRunLog] = useState<RunLog | null>(loadRunLog())
  const [loading, setLoading] = useState(false)
  const [signing, setSigning] = useState(false)
  const [message, setMessage] = useState("")
  const [signMessage, setSignMessage] = useState("")

  const load = async () => {
    let current = loadSession()
    setSession(current)
    if (!current) {
      setProfile(null)
      setSignInfo(null)
      setPoints(null)
      setMessage("")
      return
    }
    // 令牌过期先静默续期
    if (!hasUsableSession()) {
      try {
        current = await refreshSessionToken(current)
        saveSession(current)
        setSession(current)
      } catch {
        // 续期失败时继续请求，由错误提示引导重新登录
      }
    }
    setLoading(true)
    setMessage("")
    try {
      const [nextProfile, nextSign, nextPoints, nextCalendar] = await Promise.all([
        fetchProfile(current),
        fetchSignStatus(current).catch(() => null),
        fetchPoints(current).catch(() => null),
        fetchSignCalendar(current).catch(() => null),
      ])
      setProfile(nextProfile)
      setSignInfo(nextSign)
      setPoints(nextPoints)
      setCalendar(nextCalendar)
      setRunLog(loadRunLog())

      // 打开即签到：未签到且令牌有效时自动提交，避免手动点
      let finalSign = nextSign
      if (nextSign && !isSignedOn(nextSign)) {
        try {
          const result = await ensureCheckin(current)
          finalSign = result.info
          setSignInfo(finalSign)
          if (result.justSigned) {
            setSignMessage("已自动签到")
            void fetchSignCalendar(current).then(setCalendar).catch(() => {})
          }
        } catch {
          // 自动签到失败时保留只读状态
        }
      }

      if (finalSign) {
        saveSignCache({
          signCount: finalSign.signCount,
          signTime: finalSign.signTime,
          points: nextPoints,
          userName: nextProfile.userName,
        })
      }
    } catch (error) {
      setMessage(describeError(error))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const doCheckin = async () => {
    let current = loadSession()
    if (!current || signing) return
    if (!hasUsableSession()) {
      try {
        current = await refreshSessionToken(current)
        saveSession(current)
        setSession(current)
      } catch {
        setSignMessage("登录已过期，请点右上角齿轮重新登录。")
        return
      }
    }
    setSigning(true)
    setSignMessage("")
    try {
      const result = await ensureCheckin(current)
      const info = result.info
      setSignInfo(info)
      setSignMessage(result.justSigned ? "签到成功" : "今天已签到")
      void fetchSignCalendar(current).then(setCalendar).catch(() => {})
      saveSignCache({
        signCount: info.signCount,
        signTime: info.signTime,
        points,
        userName: profile?.userName ?? current.userName,
      })
    } catch (error) {
      setSignMessage(describeError(error))
    } finally {
      setSigning(false)
    }
  }

  const signedToday = signInfo?.signTime
    ? beijingDateKey(signInfo.signTime) === beijingDateKey(Date.now())
    : false

  const calendarMonthKey = calendar?.month ?? `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`
  const calendarYear = Number(calendarMonthKey.split("-")[0])
  const calendarMonth = Number(calendarMonthKey.split("-")[1])
  const weeks = buildMonthGrid(calendarYear, calendarMonth)
  const signDaySet = new Set(calendar?.signDays ?? [])
  const supplementSet = new Set(calendar?.supplementDays ?? [])
  const bjNow = new Date(Date.now() + 8 * 3600_000)
  const todayDay = bjNow.getUTCFullYear() === calendarYear && bjNow.getUTCMonth() + 1 === calendarMonth
    ? bjNow.getUTCDate()
    : -1

  return (
    <NavigationStack>
      <List
        navigationTitle="smart 签到"
        toolbar={{
          topBarLeading: [
            <Button
              title="关闭"
              systemImage="xmark.circle.fill"
              fontWeight="semibold"
              foregroundStyle={ACCENT as any}
              action={() => Script.exit()}
            />,
          ],
          topBarTrailing: [
            <NavigationLink destination={<ConnectionPage />}>
              <Image systemName="gearshape.fill" foregroundStyle={ACCENT as any} />
            </NavigationLink>,
          ],
        }}
        refreshable={async () => {
          await load()
        }}
      >
        {session ? (
          <Section>
            <HStack spacing={12} padding={{ vertical: 6 }}>
              <Image systemName="person.crop.circle.fill" font="largeTitle" foregroundStyle={ACCENT as any} />
              <VStack alignment="leading" spacing={3}>
                <Text font="headline" fontWeight="semibold">
                  {profile?.userName || session.userName || "smart 车主"}
                </Text>
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {profile?.phone ?? session.phone}
                </Text>
              </VStack>
              <Spacer />
              {loading ? <ProgressView /> : null}
            </HStack>
            {message ? <Text font="caption" foregroundStyle="#FF453A">{message}</Text> : null}
          </Section>
        ) : null}

        <Section header={<Text>签到</Text>}>
          <Row
            icon="calendar.badge.checkmark"
            title="今日"
            value={session ? (signedToday ? "已签到" : signInfo ? "未签到" : "读取中") : "未登录"}
            tint={signedToday ? GREEN : undefined}
          />
          <Row icon="flame" title="连续" value={signInfo ? `${signInfo.signCount} 天` : "--"} />
          <Row icon="star" title="积分" value={points !== null ? String(points) : "--"} />
          <Row
            icon="clock.arrow.circlepath"
            title="上次自动运行"
            value={runLog
              ? `${new Date(runLog.at).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })} · ${runLog.ok ? "成功" : "失败"}`
              : "无记录"}
            tint={runLog ? (runLog.ok ? GREEN : "#FF453A") : undefined}
          />
          {session && !signedToday ? (
            <HStack spacing={10} padding={{ vertical: 6 }}>
              <Button
                title={signing ? "签到中…" : "立即签到"}
                action={doCheckin}
                disabled={signing}
              />
              <Spacer />
              {signing ? <ProgressView /> : null}
            </HStack>
          ) : null}
          {signMessage ? (
            <Text font="caption" foregroundStyle={signMessage === "签到成功" ? GREEN : "#FF453A"}>
              {signMessage}
            </Text>
          ) : null}
        </Section>

        {session && calendar ? (
          <Section
            header={(
              <HStack>
                <Text>签到日历</Text>
                <Spacer />
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {calendarYear} 年 {calendarMonth} 月
                </Text>
              </HStack>
            )}
          >
            <VStack spacing={4} padding={{ vertical: 6 }}>
              <LazyVGrid
                columns={Array.from({ length: 7 }, () => ({ size: { type: "flexible" as const }, spacing: 0 }))}
                spacing={4}
              >
                {WEEK_LABELS.map(label => (
                  <Text
                    key={`w-${label}`}
                    font="caption2"
                    foregroundStyle="tertiaryLabel"
                    frame={{ maxWidth: Infinity }}
                    multilineTextAlignment="center"
                  >
                    {label}
                  </Text>
                ))}
                {weeks.flat().map((day, index) => (
                  <DayCell
                    key={`d-${index}`}
                    day={day}
                    signed={day !== null && signDaySet.has(day)}
                    today={day !== null && day === todayDay}
                  />
                ))}
              </LazyVGrid>
            </VStack>
            <HStack>
              <Text font="caption2" foregroundStyle="secondaryLabel">
                本月已签到 {calendar.signDays.length} 天
              </Text>
              <Spacer />
              {supplementSet.size > 0 ? (
                <Text font="caption2" foregroundStyle="tertiaryLabel">
                  可补签 {supplementSet.size} 天
                </Text>
              ) : null}
            </HStack>
          </Section>
        ) : null}

        <Section>
          <Text
            font="caption2"
            foregroundStyle="tertiaryLabel"
            frame={{ maxWidth: Infinity }}
            multilineTextAlignment="center"
          >
            © 2026 厦门硬骨头 · 仅供个人学习
          </Text>
        </Section>
      </List>
    </NavigationStack>
  )
}

export default MainPage

async function main() {
  try {
    await Navigation.present({ element: <MainPage /> })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    try {
      await Dialog.alert({ title: "smart 签到打开失败", message })
    } catch {
      // 忽略
    }
  } finally {
    Script.exit()
  }
}

void main()
