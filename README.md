# TracePin · 日志智能定位器

[打开 TracePin](https://tracepin.pages.dev/)

在工作台直接粘贴报错堆栈或拖入日志文件。TracePin 在浏览器中自动分析，折叠干扰信息，标记最可能的根因行并给出排查建议。单次输入支持 UTF-8 文本，最多 5 MB、10 万行。

## 启动

使用 Node.js 20.19+ 或 22.12+。首次运行先在项目目录执行以下命令。

```sh
npm ci
npm run dev
```

浏览器打开终端显示的本地地址。首次进入会显示 Redis 连接失败示例。点击「示例日志」可切换到 Java、Python 或 Kubernetes。直接粘贴会替换示例。

如需使用生产构建，运行以下命令，访问 [本地工作台](http://127.0.0.1:4173/)。

```sh
npm run build
npm start
```

生产服务只监听本机回环地址。可通过环境变量 `PORT` 修改端口。

## 使用

- 直接粘贴、拖入文件或点击「导入文件」即可分析。手动编辑后按 Ctrl / ⌘ + Enter 重新分析。
- 点击折叠行可查看原文，关闭「智能降噪」可查看全部行。长日志按每页 300 个可见行或折叠组展示。
- 点击报告中的行号跳回高亮行。双击日志或点击编辑图标可以修改输入。编辑区中的粘贴会插入光标位置。
- 「复制报告」包含判断依据和排查建议。它会尝试遮盖根因行中的常见敏感字段。「复制原始日志」保留所有内容。
- 分析历史默认仅在本页面保留。可在偏好设置中启用本机保存，最多保留 20 条原始日志和结果，实际可存条数受日志体积及浏览器配额影响。

## 可选的 AI 深度分析

本地分析通过日志级别、错误特征、嵌套异常和调用栈判断一处最可能的故障。遇到多个独立故障时，请结合原始记录和发生时间复核。没有明确证据时，工具会提示补充上下文。

打开右上角「偏好设置」，输入自己的 DeepSeek API Key 并保存。可在同一位置替换或清除密钥。密钥保存在当前标签页的 sessionStorage 中，刷新后仍可用。共用设备上请在使用完毕后主动清除。

确认分析时，浏览器通过 Authorization 请求头将密钥传给本站的 `/api/analyze`。线上由 Cloudflare Pages Functions 转发，本地由 Node.js 服务转发。两者都只向 DeepSeek 官方接口发送本次请求的密钥和日志片段。应用不在服务端保存密钥，也不从环境变量、Cloudflare 绑定或配置文件读取共享密钥。模型为 `deepseek-flash`，用量按 [DeepSeek 的模型价格](https://api-docs.deepseek.com/quick_start/pricing/)计费。

点击「AI 深度分析」会生成一份待发送预览，优先包含根因及附近证据，最多 120 行、12,000 个字符。自动遮盖范围包括常见密码、令牌、连接串凭据和邮箱。请人工检查剩余敏感信息，确认后才会转发到 DeepSeek。模型超时或结果不完整时保留本地报告。

## 部署到 Cloudflare Pages

当前项目使用 [Wrangler 直接上传](https://developers.cloudflare.com/pages/get-started/direct-upload/)。发布时请在仓库根目录运行命令，让 Wrangler 一并打包 `functions/api/analyze.js` 和 `dist`。只把静态文件拖入控制台会遗漏 AI 接口。无需在 Cloudflare 设置 DeepSeek 密钥。

使用 Node.js 22.19+ 或 24，在首次发布前通过 `npx wrangler@4.177.0 login` 登录 Cloudflare。首次在自己的账号中部署时，选择自己的项目名，并同步修改 `wrangler.jsonc` 中的 `name`。

```sh
npm ci
npm run build
npx wrangler@4.177.0 pages dev dist
```

本地验证通过后停止预览，使用以下命令发布生产版本。直接上传模式下，推送 GitHub 代码不会自动更新网站。

```sh
npx wrangler@4.177.0 pages deploy dist --branch main
```

部署后打开 HTTPS 地址，在「偏好设置」中输入自己的 API Key 并保存，选择 Redis 示例并点击「AI 深度分析」。复核日志后确认发送，检查报告是否定位到第 21 行。清除密钥后，发送按钮应再次禁用。

## 验证

```sh
npm test
npm run build
npm run test:ui
```

交互测试需要本机安装 Chrome，也可设置 `BROWSER_CHANNEL=msedge` 使用 Edge。测试使用临时端口、独立浏览器会话和模拟的 AI 响应，不会调用真实模型。
