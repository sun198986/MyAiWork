# AI 内容工厂 · 交接说明（HANDOFF）

> 最后更新：2026-12-15  
> 当前分支：`master`  
> 对应功能提交：以 `git log -1 --oneline` 为准  
> 维护约定：每次功能更新后同步更新本文件并推送（见第 13 节）

这份文档用于在新电脑或新会话中快速恢复项目上下文。代码之外的关键约定、启动方式、数据位置和已知坑都写在下面。

---

## 1. 项目是什么

`content-factory-desktop` 是一个本地运行的 AI 内容创作桌面应用：

- 聚合头条、微博、抖音、知乎、B站热榜
- 头条本地频道投稿，并可直接参加「用心记录，从你的城市开始」本地投稿活动（4 类任务、自动关联活动话题）
- 选题灵感、本地投稿、娱乐热点一键写稿
- 调用本地 magpie 网关（百炼 Token Plan）生成文章
- 生成主题封面和正文配图
- 发布前做查重、法律风险、事实风险预检
- **日常微头条**：每天随机 3 个日常生活灵感，AI 用口语、随意的语气生成 3 条 100-250 字微头条；发布前先做查重、法律、事实风险预检，再半自动填入发布页
- **今日生活感悟 · 一键生成**：以「深耕普通人生活感悟」的创作者口吻，每天按日期自动换一个题目（首日为「解决不了矛盾，就公开矛盾」），一键完成生成、查重、风险检查并填入微头条发布页；最终「确认发布」仍由用户在应用内手动完成
- **今日一键创作（默认首页）**：把「记录当地变化」「本地生活经验」「日常微头条」整合成每天打开就能用的一条流程。默认进入「今日」，按日期轮换类型和角度，点一次「一键生成并填入发布页」就完成出稿、检查、封面/配图/活动关联和填入；每次会自动避开本机最近用过的角度。最终发布仍然只能由用户在应用内点「确认发布」并二次确认
- **半自动发布到头条号**：程序打开发布页并填入标题、正文、封面、配图；用户在应用内点「确认发布」后，程序才代点平台发布按钮
- 启动后驻留 Windows 任务栏托盘；关闭应用窗口后服务继续在后台运行，可从托盘重新打开或退出
- 左侧图标导航：今日（今日一键创作）、热榜（全网热榜）、灵感（选题灵感）、头条（模块内标签：头条热榜、微头条、本地投稿、账号与发布）
- 5 套主题（经典蓝 / 葡萄紫 / 薄荷绿 / 暖阳橙 / 自定义取色），在「设置 → 界面主题」即时切换并保存在本机

技术栈：Vite 4 + React 18 + TypeScript + Ant Design 5；Node.js 负责本地静态服务和 API；Playwright Core + 系统 Edge 负责封面/配图渲染和头条发布。

---

## 2. 新电脑启动步骤

### 环境要求

- Node.js 16.18+（建议 18 或 20）
- Microsoft Edge（封面、配图、发布都通过 `channel: 'msedge'` 调用系统 Edge）
- 本地 magpie 网关运行在 `http://127.0.0.1:3425`

### 启动

```bash
cd content-factory-desktop
npm install
node start.js
```

`start.js` 会：

1. 如果 `dist/index.html` 不存在，自动执行 `npm run build`
2. 启动 `http://localhost:3456`
3. 在 Windows 任务栏右下角创建托盘图标
4. 自动打开（或聚焦已有的）Edge App Mode 桌面窗口

也可以直接双击 `start.js`。

关闭 Edge 桌面窗口后服务不会停止，应用仍驻留在托盘：双击托盘图标重新打开，右键可「退出」。托盘图标默认可能在任务栏的 `^` 溢出区，可以拖到任务栏固定显示。

### 构建与类型检查

```bash
npm run build      # vite build
npx tsc --noEmit   # TypeScript 类型检查
```

`dist/` 和 `node_modules/` 都在 `.gitignore` 中，不需要提交。

---

## 3. 依赖与模型

### 本地 LLM 网关

前端请求 `/api/llm/chat/completions`，`start.js` 转发到：

```
http://127.0.0.1:3425/v1/chat/completions
```

默认 Authorization 为 `Bearer magpie`。设置界面的“本地网关 Token”存在浏览器 localStorage（`cf_api_key`）。

### 模型映射

见 `content-factory-desktop/src/services/generator.ts`：

- `qwen4-max` → `bailian-token-plan/qwen4-max[1m]`
- `deepseek-flash` → `bailian-token-plan/deepseek-v4.1-flash[1m]`

新电脑必须自行安装并启动 magpie，否则生成文章会报“本地网关未运行”。

### 文章语言风格

`generator.ts` 的 `SYSTEM_PROMPT` 要求所有文章用日常口语写，像跟朋友聊天：

- 禁用“综上所述、由此可见、不难发现、总而言之、值得注意的是、首先/其次/最后、一方面/另一方面、随着……的发展、在当今社会、基于此、换言之、与此同时”等套话
- 转折、总结用“说白了、其实、慢慢才发现、说到底、你看、问题是、更麻烦的是”这类口语
- 句子短一点，少用长定语；能说“大家”就不说“公众”，能说“钱”就不说“资金”
- 口语化不等于可以编造，事实、时间、地点、数据仍要准确
- 五种写作风格（深度调查、热点快评、民生叙事、数据解读、轻松科普）都受这条规则约束

---

## 4. 目录与关键文件

```
content-factory-desktop/
├─ start.js                 # 静态服务 + 所有本地 API 路由
├─ tray.ps1                 # 任务栏托盘（PowerShell WinForms，无原生依赖）
├─ coverDesigner.js         # 主题封面生成（HTML/CSS + 无头 Edge）
├─ articleIllustrator.js    # 正文配图生成（按小标题关键词匹配本地场景插画）
├─ toutiaoPublisher.js      # 头条号登录、打开发布页、填内容、传封面/配图
├─ src/
│  ├─ App.tsx               # 全局状态、生成流程、发布流程
│  ├─ theme.tsx             # 主题色、Ant Design ConfigProvider、CSS 变量
│  ├─ types.ts              # HotTopic / Article 等类型
│  ├─ components/
│  │  ├─ ArticlePanel.tsx   # 文章、封面、配图、发布前检查 UI
│  │  ├─ DailyWorkspace.tsx # 今日一键创作：三类内容、角度切换、生成/检查/填入/确认
│  │  ├─ MicroPostWorkspace.tsx # 日常微头条：今日生活感悟一键流、3 条备选、编辑与发布
│  │  ├─ ToutiaoAccountPanel.tsx # 头条号登录、发布进度、定时写稿
│  │  ├─ HotTopicPanel.tsx
│  │  ├─ TopicIdeaPanel.tsx
│  │  ├─ LocalPanel.tsx     # 本地投稿
│  │  └─ ToutiaoAccountModal.tsx
│  └─ services/
│     ├─ hotTopics.ts
│     ├─ generator.ts       # 文章生成与 Markdown 解析
│     ├─ microPost.ts       # 日常灵感库、生活感悟题库、微头条生成与话题标签规范化
│     ├─ dailyPlan.ts       # 今日类型轮换、角度库、历史去重与本地持久化
│     ├─ review.ts          # 文章/微头条发布前检查（查重、法律、事实）
│     ├─ cover.ts           # 封面 API 客户端
│     ├─ articleImages.ts   # 配图 API 客户端
│     ├─ publisher.ts       # 发布 API 客户端 + Markdown 转纯文本
│     ├─ localFeed.ts       # 头条本地频道
│     ├─ localActivity.ts   # 「用心记录，从你的城市开始」活动任务与话题
│     ├─ topicIdeas.ts
│     └─ recommend.ts
└─ package.json
```

---

## 5. 本地 API

| 接口 | 说明 |
| --- | --- |
| `GET /api/local-feed?city=` | 抓取头条本地频道 |
| `POST /api/cover/generate` | 生成主题封面 |
| `GET /api/cover/file/<name>` | 读取封面 PNG |
| `POST /api/article-images/generate` | 生成正文配图 |
| `GET /api/article-images/file/<name>` | 读取配图 PNG |
| `GET /api/publish/toutiao/status` | 头条号登录状态 |
| `POST /api/publish/toutiao/login` | 打开扫码登录窗口 |
| `POST /api/publish/toutiao/logout` | 退出并删除本地登录态 |
| `POST /api/publish/toutiao/close` | 关闭发布窗口 |
| `POST /api/publish/toutiao/publish` | 打开发布页并填入内容；可带 `activityTag` 关联创作活动 |
| `POST /api/publish/toutiao/micro` | 打开微头条发布页并填入短内容（不点发布） |
| `POST /api/publish/toutiao/confirm` | 用户确认后，代点平台最终发布按钮（需带 `mode`） |
| `/api/llm/*` | 转发到本地 magpie |
| `/api/toutiao`、`/api/weibo`、`/api/douyin`、`/api/zhihu`、`/api/bilibili` | 热榜代理 |

---

## 6. 数据与登录态

数据目录（Windows）：

```
%APPDATA%\ai-content-factory\
├─ covers\                 # 主题封面 PNG
├─ article-images\         # 正文配图 PNG
├─ toutiao-session.json    # 头条号登录态（敏感，仅本机）
├─ last-publish.png        # 最近一次文章发布页截图
├─ last-publish-result.png # 文章确认发布后的截图
├─ last-micro-publish.png  # 最近一次微头条发布页截图
└─ last-micro-publish-result.png # 微头条确认发布后的截图
```

### 迁移时

- **可以复制**：`covers\`、`article-images\`（想保留已生成图片时）
- **不建议复制**：`toutiao-session.json`。新电脑重新扫码登录更安全。
- **不会随仓库走**：上面的数据目录、浏览器 localStorage 里的模型/风格/Token 设置。

---

## 7. 封面与配图

### 主题封面

- 文件：`coverDesigner.js`
- 尺寸：CSS 1200×935，2 倍输出 2400×1870
- 原因：头条单图封面实际裁切比例约 **1.284:1**（实测 1734×1350），用 16:9 会裁掉标题
- 模板：`news` / `tech` / `life` / `ent`，自动按标题、城市、文章风格选择
- **上海本地稿**：复用 `articleIllustrator.js` 导出的 `shanghaiSceneSvg`，按标题选地标——苏州河/外白渡桥/步道优先用桥景，四行仓库/普陀/长宁用仓库景，其余用陆家嘴天际线
- 上海封面同样标注“上海地标 · 原创插画”“原创矢量插画 · 非实景照片”；不下载、不引用第三方照片
- 生成后由 `publishArticle` 自动上传到头条发布页

### 正文配图

- 文件：`articleIllustrator.js`
- 尺寸：1200×675，2 倍输出 2400×1350
- 按文章 `##` / `###` 小标题（或加粗小标题）提取 2–3 个段落；「还有一点 / 写在最后 / 小结 / 附」等收尾标题优先跳过，避免把免责声明做成配图
- 每张卡片包含：栏目名、序号、小标题、摘要、话题标签
- **按内容匹配场景**：`pickSceneFor()` 用当前小标题和段落里的关键词打分选场景，不是按第几张轮换。现有场景：看房租房、搬家入住、合同账单、通勤路上、菜场烟火、办公室、厨房烟火、家里饭桌、公园散步、城市更新、雨天街头、城市街头兜底
- **上海地标只在正文真的写到对应地名时出现**：外白渡/苏州河/步道 → 桥景，四行仓库/普陀/长宁 → 仓库景，陆家嘴/东方明珠/浦东/外滩 → 天际线；租房、通勤、买菜等段落不会再硬配外白渡桥
- 同一篇里尽量不重复场景；场景重复时（如三节都在讲租房）`rentalSceneSvg(variant)` 会换一套天色和构图
- 非本地稿命中具体生活场景（加班、做饭、给爸妈打电话）也会用对应插画；没命中时回退到原来的模板装饰卡片
- 画面角标使用实际场景名，如“看房租房 · 原创插画”“合同账单 · 原创插画”，并统一标注“原创矢量插画 · 非实景照片”
- 配图全部由本地 SVG/CSS 绘制，不下载、不引用任何第三方照片或图库素材；不含商标、人物肖像、水印，公共建筑只做简化轮廓
- 图片说明统一标注“原创插画，非实景照片”，避免被误认为现场照片
- 发布时按锚点插入到“小标题后的第一段”之后

---

## 8. 头条半自动发布流程

入口：`toutiaoPublisher.js` 的 `publishArticle({ title, content, coverPath, images })`。

1. 校验本地登录态
2. 启动有头 Edge，打开发布页 `https://mp.toutiao.com/profile_v4/graphic/publish`
   - 本地活动投稿会追加 `activity_tag=<活动ID>&activity_status=1&activity_location=panel_invite_discuss_mp`，发布页标题上方会出现 `#用心记录，从你的城市开始#` 活动标签
3. 标题限制 30 字
4. 正文先整篇 `insertText`，等编辑器稳定
5. 按配图锚点在 DOM 中定位段落，点击段尾，插入图片：
   - 工具栏图片按钮：`.syl-toolbar-button:has(svg path[d^="M1 12.5l7.921"])`
   - 点击「本地上传」→ filechooser 选文件 → 点击「确定」
6. 上传封面：
   - 正文有配图时，头条会自动把配图列为封面候选
   - 程序切换封面模式为「单图」
   - 点击「替换」→「上传图片」→「本地上传」→ 选封面 →「确定」
7. 截图保存到 `%APPDATA%\ai-content-factory\last-publish.png`
8. 等待用户检查；用户主动点应用内「确认发布」并完成二次确认后，程序才点击平台的「预览并发布」及最终「发布/确认发布」按钮
9. 确认发布后截图保存到 `%APPDATA%\ai-content-factory\last-publish-result.png`
10. **没有用户点「确认发布」就不会提交文章**

### 微头条发布（日常微头条）

入口：`toutiaoPublisher.js` 的 `publishMicroPost({ content })` 和 `confirmPublish({ mode: 'micro' })`。

### 今日一键创作（默认首页）

`DailyWorkspace` + `src/services/dailyPlan.ts` 把三类内容收进一个入口：

- **记录当地变化**（`change`）：城市里的新变化、新设施、老地方改造，写成本地观察文章，发布时自动关联「用心记录，从你的城市开始」活动
- **本地生活经验**（`experience`）：租房、通勤、看病、办事等本地生活经验文章，同样关联本地活动
- **今日微头条**（`micro`）：生活感悟类短内容，走微头条发布页

每天打开应用默认进入「今日」，`defaultDailyKind()` 按本地日期在三种类型间轮换，`pickDailyPlan()` 从对应角度库选一个当天角度；`cf_daily_history_v1` 记录本机用过的角度，选角度时排除历史，避免连续重复。用户也可以手动切换类型或点「换一个角度」。点「一键生成并填入发布页」后：

- 文章分支：`generateArticle()` → 封面/正文配图 → `reviewArticle()` → 结论不是「不建议发表」才 `publishToToutiao()` 填入发布页
- 微头条分支：`generateInsightPost()` → `reviewMicroPost()` → 结论不是「不建议发表」才 `publishMicroPost()` 填入发布页

填入成功后卡片显示预览和「确认发布 / 放弃本次」。`handleDailyConfirm` 仍需应用内二次确认，并按 `article` / `micro` 模式调用 `confirmToutiaoPublish`；「放弃本次」会关闭发布窗口并清空本次状态。**这个流程只做到填入为止，任何情况下都不会在生成后自动提交。**

### 一键流程（今日生活感悟）

`MicroPostWorkspace` 顶部卡片按当天日期用 `pickDailyInsight()` 选一个生活感悟题目（同一天固定，首日固定为「解决不了矛盾，就公开矛盾」）。点「一键生成并填入发布页」后依次执行：

1. `generateInsightPost()` 按题目写一条 150-300 字、全程大白话的微头条
2. 自动调用 `reviewMicroPost()` 做查重、法律、事实预检
3. 结论不是「不建议发表」才调用 `publishMicroPost()` 填入发布页；「不建议发表」时停在编辑区，等用户修改后重新检查
4. 内容同时放进下方编辑区，用户仍可修改；最终发布仍必须由用户点应用内「确认发布」并完成二次确认

一键流程只是把「生成 → 检查 → 填入」串起来，**不包含也不允许自动点击平台发布按钮**。

### 手动流程（3 条备选）

1. 应用内先选一条 100-250 字的日常微头条，可继续编辑
2. 点「发布检查」：AI 审核查重（文本特征）、法律风险、事实风险；AI 不可用时自动降级为本地规则预检。结论为「不建议发表」时不允许填入发布页；编辑内容后检查结果作废，需要重新检查
3. 用户点「填入头条发布页」后，程序启动有头 Edge，打开 `https://mp.toutiao.com/profile_v4/weitoutiao/publish`
4. 关掉位置引导提示，定位 `.ProseMirror` 输入框，`insertText` 整段文字（话题标签按 `#话题#` 规范化）
5. 截图保存到 `%APPDATA%\ai-content-factory\last-micro-publish.png`，**不点「发布」**
6. 用户在应用内点「确认发布」并完成二次确认后，`confirmPublish` 才查找 `button.publish-content` 并点击；若弹出二次确认框，只在弹窗内点「发布/确认」
7. 成功后截图保存到 `last-micro-publish-result.png`
8. `publishMode` 区分 `article` / `micro`；确认接口必须带 `mode`，窗口类型不匹配时直接拒绝，避免把文章确认点到微头条窗口

**注意：微头条没有“预览并发布”步骤，点「发布」就是直接提交上线。**

---

## 9. 安全边界（重要，不要改）

- 只做用户确认后的发布：可以打开发布页、填标题/正文/封面/配图；**没有用户主动点「确认发布」并通过二次确认，不得点击平台最终发布按钮**
- 微头条没有预览步骤：用户确认后点击的就是最终「发布」，应用内二次确认必须明确提示“会直接提交上线”
- 微头条发布前必须完成查重、法律、事实三项预检；结论为「不建议发表」时禁止填入发布页，编辑内容后必须重新检查
- 「一键生成并填入发布页」（包括今日一键创作）只做到填入为止，不得在生成或检查后自动提交；没有应用内「确认发布」+ 二次确认就不点平台发布按钮
- 今日一键创作切换类型或换角度只改变本地选材，不会打开或操作任何平台页面；只有点主按钮且检查通过后才会打开发布窗口
- 点击确认后文章会直接提交上线，发布后可能只能删除/撤回，不能撤销
- 遇到验证码立即停止并提示用户手动处理，不绕过验证码
- 不保存头条密码
- 头条登录态只保存在本机 `%APPDATA%\ai-content-factory\toutiao-session.json`
- `toutiao-session.json` 已加入 `.gitignore`，**永远不要提交**
- 不要提交 API Key、Cookie、`last-publish.png`、`last-publish-result.png` 等本机数据

---

## 10. 已知坑 / 注意事项

1. **头条编辑器 DOM 会变**
   图片按钮、`.ProseMirror`、`textarea.pgc-img-caption-ipt` 都是按当前页面结构写的，头条改版后可能需要重新适配。

2. **正文配图会影响封面候选**
   正文有图时，头条默认“三图”封面会使用正文图。程序会切到“单图”并替换成主题封面。

3. **标题上限 30 字**
   `fillTitle` 会截断，标题生成时也应尽量控制在 30 字内。

4. **本地网关必须启动**
   没有 magpie（127.0.0.1:3425）时，文章生成和发布前检查都会失败。

5. **必须安装 Edge**
   `playwright-core` 不下载浏览器，代码使用系统 Edge（`channel: 'msedge'`）。

6. **生成的文章正文是纯文本**
   发布到头条后，标题层级、加粗需要在编辑器里补充；图片和封面是自动插入的。

7. **配图是本地绘制的原创插画，不是真实照片**
   上海本地稿会绘制外白渡桥、四行仓库、陆家嘴等地标插画；画面和图片说明都会标注“非实景照片”。没有使用第三方照片或图库素材。若需要真实照片，必须接入正版图库/授权照片并保留署名，不要直接抓取网图。

8. **发布测试会留下草稿**
   自动填入后头条会保存草稿，测试完可在头条后台丢弃。

9. **最终发布按钮依赖头条页面结构**
   `confirmPublish` 先点 `button.publish-btn-last`（文案「预览并发布」），再在弹窗/页面中查找「发布」「确认发布」「确认」等按钮。头条改版后需要重新检查选择器；找不到最终按钮时程序会停止，不会盲点。

10. **确认发布会直接上线**
   用户在应用内点「确认发布」并二次确认后，文章会直接提交到头条，发布后可能只能删除/撤回。确认前务必检查标题、正文、封面和配图。

11. **托盘依赖 Windows PowerShell**
   托盘由 `tray.ps1` 通过 `System.Windows.Forms.NotifyIcon` 创建，`start.js` 用 `-EncodedCommand` 启动它，避免中文乱码。托盘进程会监视父进程 PID，Node 退出后自动清理。若任务栏开启了自动隐藏，或图标被收进 `^` 溢出区，需要先展开/拖出任务栏才能看到。

12. **页面导航集中在 App.tsx 的 AppView**
   `view` 取 `daily` / `hot` / `idea` / `toutiao-hot` / `toutiao-micro` / `toutiao-local` / `toutiao-account`。左侧只有「今日 / 热榜 / 灵感 / 头条」四个入口，所有 `toutiao-*` 都归在「头条」模块下，通过 Header 里的标签切换；`lastToutiaoView` 记住上次打开的子页。新增头条子页时，把标签加进 `TOUTIAO_TABS` 并更新 `VIEW_META`。头条热榜固定用 `activePlatform = '头条'`，不要直接依赖 `platform` 状态。

13. **主题色由 CSS 变量驱动**
   `theme.tsx` 定义 4 套预设主题和 1 个自定义主题，`AppThemeProvider` 会写入 `--primary`、`--app-bg`、`--sidebar-bg`、`--primary-soft` 到 `document.documentElement`（浅色由 `color-mix` 从主色推导，自定义颜色也能自动配套）。自定义颜色保存在 `localStorage.cf_theme_custom`，当前主题保存在 `cf_theme`。自定义组件请优先使用这些变量和 `--surface` / `--border` / `--text-*`，不要写死白色或灰色，否则切换主题时会不协调。Ant Design 的主色通过 ConfigProvider 同步。

14. **微头条发布页结构**
   编辑器仍是 `.ProseMirror`，发布按钮是 `button.publish-content`（文案「发布」），页面没有标题输入框。微头条上限 2000 字，话题标签建议写成 `#话题#`；程序会把结尾整行的 `#标签` 规范化为 `#标签#`。头条改版后优先重新检查这两个选择器。

15. **文章和微头条发布窗口不能混用**
   `publishMode` 会记录当前窗口是 `article` 还是 `micro`；确认接口必须带 `mode`。用户先填文章、再填微头条后，文章页的「确认发布」会被拒绝并提示重新填入，避免误点。前端 `MicroPostWorkspace` 的草稿存在 `localStorage`（`cf_micro_*`），按当天日期重置；今日感悟题目存在 `cf_micro_insight_topic`，由 `pickDailyInsight()` 以本地日期为种子选择，同一天刷新不会变，跨天自动换题。

16. **今日一键创作的“不同角度”靠本地历史去重**
   `cf_daily_history_v1` 保存三类内容已经用过的角度（微头条存标题），`cf_daily_plan_v1` 保存当天选中的计划。`pickDailyPlan()` 会排除历史角度；微头条还会排除 `cf_micro_posts` 里最近的标题。历史为空时会预置三条已发布内容（`suzhou-creek` / `rent-first` / 「解决不了矛盾，就公开矛盾」），避免首日又推同一题。不要把这个去重改成纯随机，否则会连续推同一角度。

17. **微头条的发布检查是硬门槛**
   `MicroPostWorkspace` 只有在当前内容完成 `reviewMicroPost` 后才允许「填入头条发布页」；结论为「不建议发表」时按钮禁用。任何编辑或切换备选都会清空检查结果，必须重新检查。AI 网关不可用时 `review.ts` 会自动走 `localReview.ts` 的本地规则兜底，但本地查重只是文本特征预检，不能当作正式查重报告。

18. **正文配图按内容选场景**
   `articleIllustrator.js` 的 `SCENE_RULES` 用关键词给每个小标题打分，`pickSceneFor()` 选出场景，不再按图片序号轮换地标。新增场景只需加一条规则和对应的 `xxxSceneSvg()`；不要把上海地标改回固定顺序，否则会再次出现“租房文章配外白渡桥”。场景插画都是本地 SVG，没有调用图片生成模型，改样式不需要任何 API。

19. **本地投稿活动依赖活动 ID 和任务话题**
   「用心记录，从你的城市开始」活动 ID 为 `1882097351335948`，4 类任务话题见 `src/services/localActivity.ts`。文章发布页必须带 `activity_tag` 参数才会显示活动标签；正文还要带当前任务的独立话题，且一篇只能保留一个任务话题。活动时间、奖池和规则会调整，使用前以 `LOCAL_ACTIVITY.url` 的活动页为准。

---

## 11. 当前已完成功能

- 多平台热榜聚合
- 选题灵感 / 搜索联想 / 推荐选题
- 头条本地频道投稿
- 本地投稿活动「用心记录，从你的城市开始」：4 类任务可选，生成带活动话题的本地稿，发布时自动关联活动
- 本地 magpie 网关生成文章
- 日常口语写作，支持深度调查、热点快评、民生叙事、数据解读、轻松科普等风格
- 定时娱乐写稿
- 发布前查重、法律、事实风险检查
- 头条号扫码登录与绑定
- 主题封面生成、模板切换、下载
- 文章配图生成、预览、发布时自动插入
- 正文配图按小标题关键词匹配场景（租房、通勤、菜场、办公室、做饭、家人、公园、施工、雨天等），上海地标只在正文写到时出现
- 头条半自动发布（标题、正文、封面、配图）
- 应用内「确认发布」：用户检查后二次确认，程序才代点平台发布按钮
- 任务栏托盘：双击打开窗口、关闭窗口后台继续运行、右键退出
- 日常微头条：每天 3 个日常生活灵感，一次生成 3 条 100-250 字备选，口语随意，可编辑、复制、换灵感
- 今日生活感悟：普通人口吻，每天自动换一个成长/生活/心态题目并写一条大白话微头条；首日为「解决不了矛盾，就公开矛盾」
- 微头条一键流程：生成 → 查重 → 法律/事实检查 → 填入发布页一次完成，检查不通过会停在编辑区
- 微头条发布前检查：AI 查重（文本特征）+ 法律风险 + 事实风险，AI 不可用时本地规则兜底；不通过则不能填入发布页
- 微头条半自动发布：自动填入头条微头条发布页，应用内二次确认后才提交；支持文章/微头条发布窗口模式隔离
- 今日一键创作（默认首页）：记录当地变化 / 本地生活经验 / 今日微头条三类内容，按日期轮换类型和角度，一次点击完成生成、检查、封面配图、活动关联和填入发布页
- 今日角度去重：本机记录用过的角度，自动避开最近发布过的选题，也可手动「换一个角度」
- 今日流程同样受发布确认约束：填好后显示预览，只有应用内「确认发布」+ 二次确认才提交，「放弃本次」会关闭发布窗口
- 左侧图标导航：「今日」一键创作，「热榜」全网热榜，「灵感」选题灵感，「头条」一个模块集中头条热榜、微头条、本地投稿、账号与发布
- 头条模块：左侧只保留一个「头条」入口，模块内用标签切换四个子页，重新进入会回到上次看的子页
- 仿企业后台的卡片式布局：浅色背景、白色圆角卡片、图标侧栏
- 5 套主题：经典蓝、葡萄紫、薄荷绿、暖阳橙，以及可自由取色的「自定义」，设置内即时切换并持久化
- 头条运营集中管理：头条号登录、发布进度、定时写稿
- 文章页「头条发布」操作分组：发布检查、填入发布页、确认发布

---

## 12. 新会话建议开场

在新电脑开新会话时，可以直接说：

> 项目在 `content-factory-desktop`，分支 `master`。这是一个本地 AI 内容工厂，使用本地 magpie 网关，头条号半自动发布：自动填标题/正文/封面/配图，用户在应用内点「确认发布」后才代点平台发布。先读 `HANDOFF.md` 和 `content-factory-desktop/start.js`。

这样即使聊天记录没有同步，也能快速接上项目上下文。

---

## 13. 维护约定

本文件是跨设备恢复上下文的唯一入口，必须随代码一起维护：

1. **每次功能更新或修复后**，同步更新本文件，至少检查：
   - 第 11 节“当前已完成功能”
   - 第 4 节目录结构、第 5 节 API
   - 启动步骤、依赖、已知坑、安全边界
2. 更新顶部“最后更新”和“当前分支”；功能大改时更新“对应功能提交”。
3. 与代码一起 `commit + push`，或紧接着单独提交一个 `docs:` commit。
4. 不写入 API Key、Cookie、`toutiao-session.json`、`last-publish.png` 等敏感内容。
5. 新电脑拉取仓库后，先读本文件第 2、3、10、12 节再开始开发。