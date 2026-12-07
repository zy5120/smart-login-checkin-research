// 快捷指令 / 自动化入口：全程后台，不弹任何界面，结果用本地通知汇报
import { Intent, Notification, Script } from "scripting"
import { ensureCheckin, fetchPoints, refreshSessionToken, type SignInfo } from "./smart-client"
import { hasUsableSession, loadSession, saveSession } from "./session-vault"
import { saveSignCache, saveRunLog } from "./storage"

function pointsText(points: number | null): string {
  return points === null ? "积分 --" : `${points} 积分`
}

async function notify(body: string): Promise<void> {
  try {
    await Notification.schedule({
      title: "smart 签到",
      body,
      threadIdentifier: "smart-checkin",
      silent: false,
      trigger: null,
      tapAction: "none",
    })
  } catch {
    // 通知权限未开时忽略
  }
}

function failureText(error: unknown): string {
  const code = error instanceof Error ? error.message : String(error)
  const serverMessage = (error as { serverMessage?: unknown } | null)?.serverMessage
  if (typeof serverMessage === "string" && serverMessage) return serverMessage
  if (code === "SMART_HTTP_401" || code === "SMART_HTTP_403") return "登录已过期，请打开小助手重新登录。"
  if (code === "SESSION_MISSING") return "还没有登录。"
  return "网络或接口异常，请稍后再试。"
}

async function run() {
  let session = loadSession()
  if (!session) {
    const text = "❌ 还没有登录\n请打开「smart 小助手」完成登录。"
    await notify("❌ 还没有登录，请打开小助手完成登录")
    Script.exit(Intent.text(text))
    return
  }

  // 令牌过期时先尝试静默续期（不弹界面）
  if (!hasUsableSession()) {
    try {
      session = await refreshSessionToken(session)
      saveSession(session)
    } catch {
      const detail = "登录已过期，请打开「smart 小助手」重新登录后再运行。"
      saveRunLog({ ok: false, text: detail })
      await notify(`❌ ${detail}`)
      Script.exit(Intent.text(`❌ ${detail}`))
      return
    }
  }

  try {
    const { info, justSigned } = await ensureCheckin(session)
    const points = await fetchPoints(session).catch(() => null)

    saveSignCache({
      signCount: info.signCount,
      signTime: info.signTime,
      points,
      userName: session.userName,
    })

    const head = justSigned ? "🎉 签到成功" : "✅ 今天已经签到过了"
    const summary = `连续 ${info.signCount} 天 · ${pointsText(points)}`
    saveRunLog({ ok: true, text: justSigned ? "签到成功" : "已签到" })
    await notify(`${head}  ${summary}`)
    Script.exit(Intent.text(`${head}\n\n连续签到：第 ${info.signCount} 天\n${pointsText(points)}`))
  } catch (error) {
    const detail = failureText(error)
    saveRunLog({ ok: false, text: detail })
    await notify(`❌ 签到失败：${detail}`)
    Script.exit(Intent.text(`❌ 签到失败\n${detail}`))
  }
}

void run()
