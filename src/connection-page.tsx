import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  ProgressView,
  Section,
  Spacer,
  Text,
  TextField,
  VStack,
  useEffect,
  useState,
} from "scripting"
import {
  fetchProfile,
  loginWithSmsCode,
  normalizedMobile,
  requestSmsCode,
} from "./smart-client"
import { presentCaptcha } from "./captcha"
import { loadSettings, saveSettings } from "./settings"
import { loadSession, removeSession, saveSession, type SmartSession } from "./session-vault"
import { saveSignCache } from "./storage"

const ACCENT = "#0F0F0F"

declare const Dialog: {
  alert(options: { title?: string; message: string }): Promise<void>
}

declare const Safari: { openURL(url: string): Promise<boolean> }

function errorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : String(error)
  const serverMessage = (error as { serverMessage?: unknown } | null)?.serverMessage
  if (typeof serverMessage === "string" && serverMessage) return serverMessage
  const known: Record<string, string> = {
    MOBILE_INVALID: "请输入正确的 11 位手机号。",
    SMS_REQUEST_REJECTED: "验证码发送失败，请稍后重试。",
    CAPTCHA_REJECTED: "安全验证未通过，请再滑一次。",
    CAPTCHA_CANCELLED: "已取消安全验证。",
    LOGIN_REJECTED: "登录被拒绝，请检查手机号与验证码。",
    LOGIN_RESPONSE_INVALID: "登录返回数据异常，请稍后重试。",
    PROFILE_REJECTED: "账号资料读取失败（登录可能已成功，可回到首页刷新）。",
  }
  if (known[code]) return known[code]
  if (code.startsWith("SMART_HTTP_")) return `smart 请求失败（HTTP ${code.replace("SMART_HTTP_", "")}）。`
  return `操作失败：${code.slice(0, 120)}`
}

export function ConnectionPage({ showClose = false }: { showClose?: boolean } = {}) {
  const dismiss = Navigation.useDismiss()
  const settings = loadSettings()
  const [phone, setPhone] = useState(settings.savedPhone)
  const [code, setCode] = useState("")
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState<"" | "sending" | "logging">("")
  const [session, setSession] = useState<SmartSession | null>(loadSession())

  useEffect(() => {
    setSession(loadSession())
  }, [])

  const persistPhone = (value: string) => {
    setPhone(value)
    if (/^1\d{10}$/.test(value)) saveSettings({ savedPhone: value })
  }

  const sendCode = async () => {
    if (busy) return
    let mobile: string
    try {
      mobile = normalizedMobile(phone)
    } catch (error) {
      setStatus(errorMessage(error))
      return
    }
    setBusy("sending")
    setStatus("请先完成滑动安全验证…")
    try {
      const captcha = await presentCaptcha()
      setStatus("正在发送验证码…")
      await requestSmsCode(mobile, loadSettings().deviceId, captcha)
      setStatus("验证码已发送，请查收短信")
    } catch (error) {
      const message = errorMessage(error)
      setStatus(message)
      if (!message.startsWith("已取消")) {
        await Dialog.alert({ title: "没有发出验证码", message })
      }
    } finally {
      setBusy("")
    }
  }

  const login = async () => {
    if (busy) return
    let mobile: string
    try {
      mobile = normalizedMobile(phone)
    } catch (error) {
      setStatus(errorMessage(error))
      return
    }
    if (!/^\d{4,8}$/.test(code.trim())) {
      setStatus("请输入短信验证码")
      return
    }
    setBusy("logging")
    setStatus("正在登录…")
    try {
      const deviceId = loadSettings().deviceId
      const created = await loginWithSmsCode(mobile, code.trim(), deviceId)
      let userName: string | undefined
      try {
        const profile = await fetchProfile(created)
        userName = profile.userName || undefined
      } catch {
        // 资料读取失败不影响登录本身
      }
      const finalSession: SmartSession = { ...created, userName }
      saveSession(finalSession)
      // 切换账号时清掉旧账号的签到缓存，避免首页/组件串号
      saveSignCache({ signCount: 0, signTime: undefined, points: null, userName })
      saveSettings({ savedPhone: mobile })
      setSession(finalSession)
      setStatus(`登录成功${userName ? `，${userName}` : ""}`)
      dismiss()
    } catch (error) {
      setStatus(errorMessage(error))
    } finally {
      setBusy("")
    }
  }

  const addFriend = async () => {
    const wechatId = "PikachuYuu"
    try {
      await Pasteboard.setString(wechatId)
      const opened = await Safari.openURL("weixin://")
      if (!opened) {
        await Dialog.alert({
          title: "微信号已复制",
          message: `已复制 ${wechatId}，打开微信搜索添加即可。`,
        })
      }
    } catch {
      await Dialog.alert({
        title: "微信号已复制",
        message: `已复制 ${wechatId}，打开微信搜索添加即可。`,
      })
    }
  }

  return (
    <List
      navigationTitle={session ? "账号" : "登录 smart 账号"}
      toolbar={showClose ? {
        topBarLeading: [
          <Button
            title="关闭"
            systemImage="xmark.circle.fill"
            fontWeight="semibold"
            foregroundStyle={ACCENT as any}
            action={() => dismiss()}
          />,
        ],
      } : undefined}
    >
      {session ? (
        <>
          <Section header={<Text>当前账号</Text>}>
            <HStack spacing={12} padding={{ vertical: 6 }}>
              <Image systemName="person.crop.circle.fill" font="largeTitle" foregroundStyle={ACCENT as any} />
              <VStack alignment="leading" spacing={3}>
                <Text font="headline" fontWeight="semibold">
                  {session.userName ?? "smart 车主"}
                </Text>
                <Text font="caption" foregroundStyle="secondaryLabel">{session.phone}</Text>
              </VStack>
              <Spacer />
              <Image systemName="checkmark.seal.fill" foregroundStyle="#30D158" />
            </HStack>
          </Section>

          <Section>
            <Button
              title="退出登录"
              role="destructive"
              action={() => {
                removeSession()
                setSession(null)
                setStatus("已退出登录")
              }}
            />
          </Section>
        </>
      ) : (
        <>
          <Section header={<Text>手机号</Text>}>
            <TextField
              title="手机号"
              value={phone}
              onChanged={persistPhone}
              prompt="11 位手机号"
              keyboardType="numberPad"
            />
          </Section>

          <Section footer={<Text>点「获取验证码」会弹出与官方 App 相同的滑动验证，滑完自动发码。</Text>}>
            <HStack spacing={10} padding={{ vertical: 6 }}>
              <Button
                title={busy === "sending" ? "验证中…" : "获取验证码"}
                action={sendCode}
                disabled={busy !== ""}
              />
              <Spacer />
              {busy === "sending" ? <ProgressView /> : null}
            </HStack>
          </Section>

          <Section>
            <TextField
              title="验证码"
              value={code}
              onChanged={setCode}
              prompt="短信验证码"
              keyboardType="numberPad"
            />
            <HStack spacing={8} padding={{ vertical: 6 }}>
              <Button title={busy === "logging" ? "登录中…" : "登录"} action={login} disabled={busy !== ""} />
              <Spacer />
              {busy === "logging" ? <ProgressView /> : null}
            </HStack>
          </Section>

          {status ? (
            <Section>
              <Text font="caption" foregroundStyle="secondaryLabel">{status}</Text>
            </Section>
          ) : null}
        </>
      )}

      <Section>
        <VStack alignment="leading" spacing={8} padding={{ vertical: 6 }}>
          <HStack spacing={6}>
            <Image systemName="text.bubble.fill" font="caption" foregroundStyle="#FF9F0A" />
            <Text font="subheadline" fontWeight="semibold">Smart 密友群</Text>
          </HStack>
          <Text font="caption" foregroundStyle="secondaryLabel">
            法律咨询 · 用车交流，欢迎加微信一起加入快乐聊天群。
          </Text>
          <HStack>
            <Text font="caption" fontWeight="medium">微信号 PikachuYuu</Text>
            <Spacer />
          </HStack>
          <Button title="复制微信号并打开微信" action={addFriend} />
        </VStack>
      </Section>
    </List>
  )
}
