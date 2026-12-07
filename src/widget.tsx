// smart 签到 · 桌面小组件
import { Button, HStack, Image, Spacer, Text, VStack, Widget } from "scripting"
import { CheckinIntent } from "./app_intents"
import { checkin, fetchPoints, fetchSignStatus } from "./smart-client"
import { hasUsableSession, loadSession } from "./session-vault"
import { loadSignCache, saveSignCache, type SignCache } from "./storage"

const GREEN = "#30D158"
const ORANGE = "#FF9F0A"
const BLUE = "#0A84FF"
const BG = { light: "#F7F8FA", dark: "#101216" } as any

function beijingDateKey(ts: number): string {
  const date = new Date(ts + 8 * 3600_000)
  return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`
}

function isSignedToday(cache: SignCache | null): boolean {
  if (!cache?.signTime) return false
  return beijingDateKey(cache.signTime) === beijingDateKey(Date.now())
}

function updatedLabel(ts?: number): string {
  if (!ts) return ""
  const date = new Date(ts)
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

function StatusPill({ signed }: { signed: boolean }) {
  const color = signed ? GREEN : ORANGE
  return (
    <HStack
      spacing={4}
      padding={{ horizontal: 8, vertical: 3 }}
      background={`${color}22` as any}
      clipShape={{ type: "capsule", style: "continuous" }}
    >
      <Image systemName={signed ? "checkmark" : "clock.fill"} font="caption2" foregroundStyle={color as any} />
      <Text font="caption2" fontWeight="semibold" foregroundStyle={color as any}>
        {signed ? "已签到" : "未签到"}
      </Text>
    </HStack>
  )
}

function Header({ cache, signed }: { cache: SignCache | null; signed: boolean }) {
  return (
    <HStack spacing={6}>
      <Image systemName="calendar.badge.checkmark" font="caption" foregroundStyle={BLUE} />
      <Text font="caption" fontWeight="semibold" foregroundStyle="secondaryLabel">smart 签到</Text>
      <Spacer />
      {cache ? <StatusPill signed={signed} /> : null}
    </HStack>
  )
}

function SmallWidget({ cache }: { cache: SignCache | null }) {
  const signed = isSignedToday(cache)
  const dotColor = signed ? GREEN : ORANGE
  return (
    <VStack
      alignment="leading"
      spacing={5}
      padding={14}
      frame={{ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" }}
      widgetBackground={BG}
    >
      <HStack spacing={5}>
        <Image systemName="calendar.badge.checkmark" font="caption2" foregroundStyle={BLUE} />
        <Text font="caption2" fontWeight="semibold" foregroundStyle="secondaryLabel">smart</Text>
        <Spacer />
        <VStack
          frame={{ width: 8, height: 8 }}
          background={dotColor as any}
          clipShape={{ type: "capsule", style: "continuous" }}
        />
      </HStack>

      <Spacer minLength={2} />

      <Text font="caption2" foregroundStyle="tertiaryLabel">连续签到</Text>
      <HStack spacing={3} alignment="firstTextBaseline">
        <Text font={36} fontWeight="bold" foregroundStyle="label" lineLimit={1}>
          {cache ? String(cache.signCount) : "--"}
        </Text>
        <Text font="caption" foregroundStyle="secondaryLabel">天</Text>
      </HStack>

      <Text font="caption" fontWeight="semibold" foregroundStyle={dotColor as any} lineLimit={1}>
        {cache ? (signed ? "今日已签到" : "今日未签到") : "未登录"}
      </Text>

      <Spacer minLength={2} />

      <HStack spacing={4}>
        <Image systemName="star.fill" font="caption2" foregroundStyle={ORANGE} />
        <Text font="caption" fontWeight="medium" foregroundStyle="label">
          {cache && cache.points !== null ? String(cache.points) : "--"}
        </Text>
        <Text font="caption2" foregroundStyle="tertiaryLabel">积分</Text>
        <Spacer />
        {cache && !signed ? (
          <Button title="签到" intent={CheckinIntent()} tint={GREEN as any} />
        ) : (
          <Text font="caption2" foregroundStyle="tertiaryLabel">{updatedLabel(cache?.updatedAt)}</Text>
        )}
      </HStack>
    </VStack>
  )
}

function Metric({ value, unit, title, color }: { value: string; unit: string; title: string; color: string }) {
  return (
    <VStack alignment="leading" spacing={2}>
      <HStack spacing={4} alignment="firstTextBaseline">
        <Text font={34} fontWeight="bold" foregroundStyle={color as any} lineLimit={1} minScaleFactor={0.7}>
          {value}
        </Text>
        <Text font="caption" foregroundStyle="secondaryLabel">{unit}</Text>
      </HStack>
      <Text font="caption2" foregroundStyle="tertiaryLabel">{title}</Text>
    </VStack>
  )
}

function MediumWidget({ cache }: { cache: SignCache | null }) {
  const signed = isSignedToday(cache)
  return (
    <VStack
      alignment="leading"
      spacing={10}
      padding={{ horizontal: 18, vertical: 14 }}
      frame={{ maxWidth: Infinity, maxHeight: Infinity, alignment: "topLeading" }}
      widgetBackground={BG}
    >
      <HStack spacing={6}>
        <Image systemName="calendar.badge.checkmark" font="subheadline" foregroundStyle={BLUE} />
        <Text font="subheadline" fontWeight="semibold">smart 签到</Text>
        <Text font="caption" foregroundStyle="tertiaryLabel">
          {signed ? "今日已完成" : "今天还没签"}
        </Text>
        <Spacer />
        {cache && !signed ? (
          <Button title="立即签到" intent={CheckinIntent()} tint={GREEN as any} />
        ) : cache ? (
          <StatusPill signed={signed} />
        ) : null}
      </HStack>

      <HStack spacing={36}>
        <Metric
          value={cache ? String(cache.signCount) : "--"}
          unit="天"
          title="连续签到"
          color={signed ? GREEN : "label" as any}
        />
        <Metric
          value={cache && cache.points !== null ? String(cache.points) : "--"}
          unit="分"
          title="当前积分"
          color={ORANGE}
        />
        <Spacer />
        <Text font="caption2" foregroundStyle="tertiaryLabel" frame={{ alignment: "bottomTrailing" }}>
          {updatedLabel(cache?.updatedAt)} 更新
        </Text>
      </HStack>
    </VStack>
  )
}

async function main() {
  let cache = loadSignCache()

  try {
    if (hasUsableSession()) {
      const session = loadSession()
      if (session) {
        const [status, points] = await Promise.all([
          fetchSignStatus(session),
          fetchPoints(session).catch(() => null),
        ])
        const signed = status.signTime !== undefined &&
          beijingDateKey(status.signTime) === beijingDateKey(Date.now())
        // 令牌有效时顺便把签到补上（小组件刷新时机由 iOS 决定）
        const info = signed ? status : await checkin(session).catch(() => status)
        cache = saveSignCache({
          signCount: info.signCount,
          signTime: info.signTime,
          points,
          userName: session.userName,
        })
      }
    }
  } catch {
    // 网络失败时用缓存
  }

  const family = (Widget as unknown as { family?: string }).family ?? "systemMedium"
  const content = family === "systemSmall" ? <SmallWidget cache={cache} /> : <MediumWidget cache={cache} />

  Widget.present(content, {
    reloadPolicy: { policy: "after", date: new Date(Date.now() + 30 * 60 * 1000) },
  })
}

void main()
