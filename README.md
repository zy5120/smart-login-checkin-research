<!-- 欢迎页 -->

# smart 登录签到研究

> 针对 smart 汽车 App（中国大陆，iOS / App 7.0.1）的登录、签到、积分与快捷指令自动化的逆向研究记录。
>
> **仅供个人学习研究，请勿用于商业用途。所有 token 均为运行时获取，仓库不保存任何个人凭证。**

## 已打通的能力

| 能力 | 状态 | 接口 |
|---|---|---|
| 短信验证码登录（含腾讯防水墙滑块） | ✅ | `car-api.smart.cn/bff-car/api/oauth/*` |
| 令牌静默续期 | ✅ | `car-api.smart.cn/smartapp-login-car/login/refresh` |
| 每日签到（幂等） | ✅ | `sa2c-api.smart.cn/api/signs/{userId}?newSign=1` |
| 连续天数 / 积分 / 月度日历 | ✅ | `sa2c-api.smart.cn/api/signs/*` |
| 快捷指令后台自动化 + 通知 | ✅ | Scripting `intent.tsx` |
| 车况（车控） | ⛔ 未接入 | GRIC v2.1 需签名密钥 |

## 目录

- [01 · 登录链路](./docs/01-登录链路.md)
- [02 · 验证码与滑块](./docs/02-验证码与滑块.md)
- [03 · 签到与积分](./docs/03-签到与积分.md)
- [04 · 令牌续期](./docs/04-令牌续期.md)
- [05 · 快捷指令自动化](./docs/05-快捷指令自动化.md)
- [06 · 抓包环境](./docs/06-抓包环境.md)
- [src · 完整源码](./src/)（Scripting 项目，可直接运行）

## 一键安装

**方式一（推荐）**：复制下面这段地址，到 Safari 地址栏打开，会自动弹出 Scripting 的安装确认：

```
scripting://import_scripts?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2Fzy5120%2Fsmart-login-checkin-research%2Fmain%2Fsmart.scripting%22%5D
```

**方式二**：下载 [`smart.scripting`](./smart.scripting)，在 Scripting 里用「导入脚本」（不是「导入模块」）。

**方式三**：手动把 `src/` 目录复制到 `scripts/Smart Companion/`。

## 快速结论

1. **登录**：手机号 + 短信验证码，接口免签名；发码前有腾讯防水墙（TCaptcha，`aid=197725465`）。
2. **令牌**：`access_token` / `id_token` 均 1 小时；**refresh_token 可静默续期**，登录中心 `login/refresh`。
3. **签到**：真正的签到是 `POST /api/signs/v2?newSign=1`（空 body）；`GET ?newSign=1` 只读状态。已签到时 POST 返回 `code:"400" 签到失败`。
4. **积分**：`POST /api/signs/supplement/sign/statistics` 的 `pointsBalance`。
5. **自动化**：Scripting `intent.tsx` 可被快捷指令后台调用，完成签到后发本地通知。

## 交流

- **Smart 密友群**（法律咨询 / 用车交流）：微信 **PikachuYuu**，欢迎加好友一起聊。
- 遇到问题或有改进建议，也欢迎提 Issue。

## 版权

© 2026 **厦门硬骨头**。基于 MIT License 开源，仅供个人学习研究使用。

## 免责声明

本项目仅用于学习交流，所有接口均来自作者本人账号的合法抓包。请遵守当地法律法规与 smart 用户协议，风险自负。
