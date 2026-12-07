# src · Scripting 项目源码

这是「smart 小助手」的完整实现，直接放到 Scripting App 的 `scripts/Smart Companion/` 目录即可运行。

## 文件说明

| 文件 | 作用 |
|---|---|
| `script.json` | 项目配置（名称、图标、入口） |
| `index.tsx` | 主界面：账号卡片、今日签到、连续天数、积分、签到日历 |
| `connection-page.tsx` | 登录页：手机号 → 内嵌滑块 → 短信验证码 → 登录 |
| `captcha.ts` | 腾讯防水墙（TCaptcha）内嵌 WebView，返回 `ticket`/`randstr` |
| `smart-client.ts` | 接口层：登录、静默续期、签到、积分、月度日历 |
| `session-vault.ts` | Keychain 会话（不落 iCloud、不同步） |
| `settings.ts` | 手机号与设备标识（`x-device-id`） |
| `storage.ts` | 签到缓存（共享域，供小组件读取） |
| `intent.tsx` | 快捷指令后台入口：无 UI，完成后发本地通知 |
| `app_intents.tsx` | 可选：小组件按钮的 AppIntent |
| `widget.tsx` | 可选：桌面签到小组件 |

## 安全约定

- 仓库里**没有任何** token、手机号、VIN、userId。
- 所有凭证运行时获取，仅存本机 Keychain。
- `x-device-id` 由 `settings.ts` 首次运行随机生成并固定。

## 运行前提

- Scripting App（iOS 27.x）
- `intentInputTypes: ["texts"]`（已写在 `script.json`，用于注册快捷指令）
