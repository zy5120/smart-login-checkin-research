// 组件按钮背后的 AppIntent：点击后直接在后台完成签到
import { AppIntentManager, AppIntentProtocol, Notification, Widget } from "scripting"
import { checkin, fetchPoints, fetchSignStatus, refreshSessionToken } from "./smart-client"
import { hasUsableSession, loadSession, saveSession } from "./session-vault"
import { saveSignCache } from "./storage"

function beijingDateKey(ts: number): string {
  const date = new Date(ts + 8 * 3600_000)
  return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`
}

function isToday(ts?: number): boolean {
  return typeof ts === "number" && beijingDateKey(ts) === beijingDateKey(Date.now())
}

async function notify(body: string): Promise<void> {
  try {
    await Notification.schedule({
      title: "smart 签到",
      body,
      threadIdentifier: "smart-checkin",
      trigger: null,
      tapAction: "none",
    })
  } catch {
    // 忽略
  }
}

export const CheckinIntent = AppIntentManager.register<void>({
  name: "SmartCompanionCheckin",
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    try {
      let session = loadSession()
      if (!session) return

      // 令牌过期时先尝试静默续期
      if (!hasUsableSession()) {
        try {
          session = await refreshSessionToken(session)
          saveSession(session)
        } catch {
          return
        }
      }

      const status = await fetchSignStatus(session)
      const info = isToday(status.signTime) ? status : await checkin(session)
      const points = await fetchPoints(session).catch(() => null)

      saveSignCache({
        signCount: info.signCount,
        signTime: info.signTime,
        points,
        userName: session.userName,
      })

      await notify(
        `${isToday(status.signTime) ? "✅ 今天已经签到过了" : "🎉 签到成功"}  连续 ${info.signCount} 天 · ${points === null ? "积分 --" : `${points} 积分`}`,
      )
    } catch (error) {
      const detail = (error as { serverMessage?: string }).serverMessage ?? "网络或接口异常"
      await notify(`❌ 签到失败：${detail}`)
    } finally {
      Widget.reloadAll()
    }
  },
})
