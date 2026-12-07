// 腾讯防水墙（TCaptcha）内嵌验证
// 兼容性：只用 loadHTML / present / evaluateJavaScript / dismiss / dispose，
// 不使用 WebKit 消息桥等较新接口，iOS 27.1 可直接运行。
// smart App 使用的验证码 appid 来自抓包：aid=197725465

export interface CaptchaTicket {
  ticket: string
  randstr: string
}

const CAPTCHA_APP_ID = "197725465"
const POLL_INTERVAL_MS = 400
const POLL_TIMEOUT_MS = 180_000

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

function buildHTML(appId: string): string {
  return `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<script src="https://turing.captcha.qcloud.com/TCaptcha.js"></script>
<style>
  html,body{margin:0;height:100%;background:#f2f2f7;font-family:-apple-system}
  #hint{padding:28px 22px;color:#3c3c43;font-size:15px;line-height:1.5}
</style>
</head><body>
<div id="hint">正在加载安全验证…</div>
<script>
window.__cap = null;
window.__err = null;
function start(){
  try {
    var cap = new TencentCaptcha('${appId}', function (res) { window.__cap = res }, { showtype: 'popup' })
    cap.show()
    var hint = document.getElementById('hint')
    if (hint) hint.style.display = 'none'
  } catch (e) {
    window.__err = String((e && e.message) || e)
  }
}
window.addEventListener('error', function (e) { window.__err = String(e.message) })
if (document.readyState === 'complete') { setTimeout(start, 300) }
else { window.addEventListener('load', function () { setTimeout(start, 300) }) }
</script></body></html>`
}

interface RawCaptchaResult {
  ret?: unknown
  ticket?: unknown
  randstr?: unknown
  error?: unknown
}

async function pollTicket(controller: WebViewController): Promise<CaptchaTicket> {
  const deadline = Date.now() + POLL_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS)
    let raw = ""
    try {
      raw = await controller.evaluateJavaScript<string>(
        "return window.__cap ? JSON.stringify(window.__cap) : (window.__err ? 'ERR:' + window.__err : '')",
      )
    } catch {
      throw new Error("CAPTCHA_CANCELLED")
    }
    if (!raw) continue
    if (raw.startsWith("ERR:")) {
      const error = new Error("CAPTCHA_LOAD_FAILED") as Error & { detail?: string }
      error.detail = raw.slice(4)
      throw error
    }
    let data: RawCaptchaResult = {}
    try {
      data = JSON.parse(raw) as RawCaptchaResult
    } catch {
      continue
    }
    if (Number(data.ret) === 0 && typeof data.ticket === "string" && data.ticket) {
      return {
        ticket: data.ticket,
        randstr: typeof data.randstr === "string" ? data.randstr : "",
      }
    }
    throw new Error("CAPTCHA_CANCELLED")
  }
  throw new Error("CAPTCHA_TIMEOUT")
}

// 弹出滑块，返回 ticket/randstr；用户取消时抛 CAPTCHA_CANCELLED
export async function presentCaptcha(): Promise<CaptchaTicket> {
  const controller = new WebViewController()
  try {
    await controller.loadHTML(buildHTML(CAPTCHA_APP_ID), "https://turing.captcha.qcloud.com/")
    const presented = controller.present({ fullscreen: true, navigationTitle: "安全验证" })
    // present() 在关闭时 resolve；谁先结束用谁
    const cancelled = presented.then(() => {
      throw new Error("CAPTCHA_CANCELLED")
    })
    return await Promise.race([pollTicket(controller), cancelled])
  } finally {
    try {
      controller.dismiss()
    } catch {
      // 已关闭
    }
    try {
      controller.dispose()
    } catch {
      // 已释放
    }
  }
}
