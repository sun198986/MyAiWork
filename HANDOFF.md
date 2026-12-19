# AI 内容工厂 · 交接说明（HANDOFF）

> 最后更新：2026-12-17<br>
> 当前分支：`feat/document-archive`<br>
> 对应功能提交：以 `git log -1 --oneline` 为准<br>
> 维护约定：每次功能/代码改动必须同步更新本文件，并放在同一个提交（见第 13 节）

这份文档用于在新电脑或新会话中快速恢复项目上下文。代码之外的关键约定、启动方式、数据位置和已知坑都写在下面。

---

## 1. 项目是什么

`content-factory-desktop` 是一个本地运行的 AI 内容创作桌面应用：

- 聚合头条、微博、抖音、知乎、B站热榜
- 头条本地频道投稿，并可直接参加「用心记录，从你的城市开始」本地投稿活动（4 类任务、自动关联活动话题）
- 选题灵感、本地投稿、娱乐热点一键写稿
- 调用本地 magpie 网关（百炼 Token Plan）生成文章
- 生成主题封面和正文配图；正文配图优先用本地 magpie 文生图生成写实照片底图，未登录或生成失败时自动回退本地 SVG 插画
- 发布前做查重、法律风险、事实风险预检
- **日常微头条**：每天随机 3 个日常生活灵感，AI 用口语、随意的语气生成 3 条 100-250 字微头条；发布前先做查重、法律、事实风险预检，再半自动填入发布页
- **今日生活感悟 · 一键生成**：以「深耕普通人生活感悟」的创作者口吻，每天按日期自动换一个题目（首日为「解决不了矛盾，就公开矛盾」），一键完成生成、查重、风险检查并填入微头条发布页；最终「确认发布」仍由用户在应用内手动完成
- **内容智能体（默认首页）**：三栏工作台承载每天固定 3 条内容——「记录当地变化」「本地生活经验」两篇文章 + 「今日微头条」一条，角度按日期固定并避开本机历史。左侧任务队列、中间执行计划与确认、右侧产物预览；定时关闭时点「生成并发布剩余 N 条」依次完成出稿、检查、封面/配图/活动关联和填入，已发布/待确认的跳过、失败的会重试
- **自动发布开关（默认关闭）**：在「设置 → 自动发布」里手动开启后，今日/定时任务会在生成、检查通过并填入发布页后自动点击头条发布按钮；遇到验证码或页面异常会停下并保留发布页，让用户手动确认。该开关只影响今日模块，手动文章/微头条流程仍然需要「确认发布」
- **今日定时发布（默认关闭，三条各自定时）**：记录当地变化 20:00、生活经验 21:00、微头条 22:00（可改）。每条到点独立执行；错过时间当天补发一次，每条每天最多一次。需要同时开启自动发布，并保持应用窗口打开（定时器在页面里，关窗不跑）。失败不会自动重试，发布页和待确认内容会保留
- **发布记录**：智能体右侧「记录」页签显示最近 20 条；包含平台、文章/微头条、属于哪一条（记录变化/生活经验/微头条）、标题、状态（待确认/已发布/失败）、来源（今日/定时）和时间。中间执行时间线显示当天真实事件
- **半自动发布到头条号**：程序打开发布页并填入标题、正文、封面、配图；默认由用户在应用内点「确认发布」后，程序才代点平台发布按钮
- **公众号模块**：按账号定位生成选题、写公众号长文、生成 900×383 首图 + 200×200 分享小图，支持复制排版、下载 HTML、保存本机草稿；个人订阅号不能认证，模块不自动群发，发布由用户在公众号后台完成
- **AI 视频模块**：文字分镜 → Wan 3.0 逐镜头生成 5 秒竖屏片段 → qwen TTS 配音 → FFmpeg 合成 1080×1920 MP4（烧字幕、混音、AI 角标）；后台任务队列，支持试跑 1 个镜头、取消和下载；不自动发布
- **剧本工坊**：上传 `.txt` / `.md` 剧本或写一个主题，AI 出初稿；用户可以持续写修改建议，AI 按建议反复打磨，旧版本自动留在历史版本；剧本可一键拆成视频分镜并跳到视频页；草稿同时存本机 localStorage 和 `workspace/documents/scripts/`，不自动发布
- **文档归档**：上传/生成的剧本、头条文章、公众号文章、微头条、评论草稿和视频分镜会自动写入 `workspace/documents/`，该目录故意不加入 `.gitignore`，随代码提交到 GitHub；视频/音频/图片/登录态仍不提交
- 启动后驻留 Windows 任务栏托盘；关闭应用窗口后服务继续在后台运行，可从托盘重新打开或退出
- 左侧图标导航：今日（今日一键创作）、热榜（全网热榜）、灵感（选题灵感）、头条（模块内标签：头条热榜、微头条、评论助手、本地投稿、账号与发布）、公众号（选题、写稿、封面、导出）、剧本（上传/初稿/打磨/拆分镜）、视频（AI 分镜、片段生成、配音合成）
- 5 套主题（经典蓝 / 葡萄紫 / 薄荷绿 / 暖阳橙 / 自定义取色），在「设置 → 界面主题」即时切换并保存在本机

技术栈：Vite 4 + React 18 + TypeScript + Ant Design 5；Node.js 负责本地静态服务和 API；Playwright Core + 系统 Edge 负责封面/配图渲染和头条发布。

---

## 2. 新电脑启动步骤

### 环境要求

- Node.js 16.18+（建议 18 或 20；视频模块已用 `node-fetch` + `AbortController` 兼容 Node 16）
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

### 语音与视频模型（2026-12-17 已接入 AI 视频模块）

- 语音合成：`bailian-token-plan/qwen-audio-3.0-tts-plus`
  - `/v1/models` 不会列出 speech 模型，但按精确 ID 查询存在，`kind: "speech"`，原生端点 `/v1/audio/speech`
  - 请求：`POST http://127.0.0.1:3425/v1/audio/speech`，body 至少 `{ model, input, response_format: "mp3" }`；不传 `voice` 使用默认音色
  - 已验证短中文返回 `200 audio/mpeg`，MP3 文件有效；`voice: Cherry/Serena/Ethan/longxiaochun` 都返回 400（`[cosyvoice:]Engine error [411]`），当前网关不支持切换音色
  - 多角色对话用每个镜头的 `voicePitch` 变调区分：0.7–1.3，`<1` 更低沉、`>1` 更亮；`synthesizeSpeech()` 用 ffmpeg `asetrate + atempo` 保持时长，失败自动回退原始配音
- 视频生成：`bailian-token-plan/wan3.0-video`（备选 `bailian-token-plan/happywan`）
  - 网关提供 OpenAI 风格异步接口：`POST /v1/videos`、`GET /v1/videos/{id}`、`GET /v1/videos/{id}/content`
  - 已烟测：body `{ model, prompt, size: "720x1280", seconds: "5" }` 返回 `status: queued` 和 `id`；轮询到 `completed` 后 `/content` 返回 MP4（720×1280、5 秒、24fps、H.264 + 空 AAC 音轨）
  - **图生视频字段是 `input_reference`（不是 `image`/`image_url`/`first_frame_image`）**：传 data URI 或 URL 即可锁住角色长相；`image` 等字段会被静默忽略。两个模型都实测支持 `input_reference`
  - `reference_images` 已验证（2026-12-19）：传 `[煤球图, 小满图]` 数组，顺序对应画面左右，两只狗同框且各自保持毛色、白胸口、项圈；提示词只写“参考图1/2里的狗”，不写毛色也能分开。`last_frame` 尚未验证
  - 双狗同框烟测：`wan3.0-video`、5 秒、720×1280，输出黑拉布拉多（左）+ 奶油金毛（右），两张参考图没有串味；测试片在 `chat-scratch/duo-ref-test-4c9a/duo.mp4`（不在仓库）
  - 15 秒双狗成片 `vmxu6x54h40b8`：3 个 5 秒镜头、`characterIds: ["meiqiu","xiaoman"]`、`captions: false`，TTS 三句对话，1080×1920、15.02 秒；成片副本在 `workspace/videos/samples/meiqiu-xiaoman-park-dialogue-15s.mp4`（gitignore）
  - `seconds` 必须是 ≥1 的整数（字符串可接受）；`size` 不严格校验，传非标准尺寸会被模型换成最近的合法尺寸
  - 视频模型只能选视频类模型：qwen4-max 等文本模型会返回 `can't make videos`
  - 网关没有取消接口（`DELETE`/`/cancel` 都是 404）；任务一旦提交就会继续跑，UI 的「取消」只停止后续镜头和合成，不能退已提交的远程任务
- 实现文件：`videoModule.js`（分镜、TTS、视频任务、FFmpeg）、`src/components/VideoPanel.tsx`、`src/services/video.ts`
- 链路：LLM 分镜 → 并行 TTS → 逐镜头 `/v1/videos` 异步轮询 → 下载片段 → FFmpeg 统一 1080×1920 → concat + ASS 字幕 + AAC 混音 → `final.mp4`
- 视频任务必须异步轮询，不能复用现有同步 `/api/llm` 代理；任务持久化在仓库根目录 `workspace\videos\jobs\`（已 gitignore），服务重启会把未完成任务标记为失败
- 可用 `CF_VIDEO_DIR` 覆盖视频数据目录；默认不放在 `%APPDATA%`，方便直接在 workspace 里查看片段和成片

### 剧本模块（2026-12-17）

- 文本模型与文章相同：`qwen4-max` / `deepseek-flash`，走本地 magpie `/v1/chat/completions`
- `scriptModule.js` 负责两件事：`draftScript`（主题 → 初稿）和 `polishScript`（现有剧本 + 用户建议 → 新版本）
- 初稿建议格式为 `场景 1｜地点/时间`、`画面：`、`声音：`、`台词/旁白：`；打磨只改表达，不改变事实和场景顺序
- 初稿 `max_tokens: 16000`、温度 0.85；打磨 `max_tokens: 32000`、温度 0.75。DeepSeek 的 reasoning 也计入 completion tokens，给少了会得到空正文或截断。JSON 解析失败时 `requestJson()` 会自动把 token 上限提高约 1.35 倍、降低温度并加严“只输出完整 JSON”的指令重试一次；仍失败才把错误返回给前端
- 拆视频分镜复用 `videoModule.generatePlanFromScript`，给 `max_tokens: 10000`；输出会经过 `normalizePlan()` 和 `cleanNarration()`，去掉“店员：”“他：”这类说话人标签和括号动作提示，避免 TTS 直接念出来

### 角色模块（2026-12-19）

- `characterModule.js` 管理固定角色：定妆照、形象描述、性格、常驻场景
- 内置两个角色：`meiqiu`（煤球，黑色拉布拉多幼犬、荧光绿项圈）和 `xiaoman`（小满，奶油色金毛寻回犬幼犬、细红项圈）；2026-12-19 从中华田园犬改成标准犬，旧图移到各自目录的 `legacy/`，整体备份在 `workspace/videos/character-backups/2026-12-19/`
- 参考图和角色卡存放在 `workspace/videos/characters/<id>/`，该目录在 gitignore 的 `workspace/videos/` 下，**图片不提交**
- 角色卡文件：`character.json`；参考图只接受 png/jpg/jpeg/webp，按固定文件名读取，ID 只允许小写字母/数字/下划线/短横线
- 定妆照由 `wan2.7-image-pro` 生成，默认 720×1280，正面/侧面/全身三视图；改完形象描述后可在角色页重新生成
- 视频接入：`/api/video/plan`、`/api/video/plan-from-script` 接受单个 `characterId`；`/api/video/jobs` 还接受 `characterIds` 数组（最多 2 个），服务端会把各角色 `appearance` 拼到每个镜头的 `visualPrompt` 开头；角色 ID 会写进 job，页面重开时能恢复
- 角色页：左侧「角色」导航 → `CharacterPanel.tsx`；可新建角色、预览定妆照、点缩略图换主参考、编辑形象描述、生成三视图、设为视频默认角色（`localStorage.cf_video_character`）
- 图生视频已接入：`runJob` 会把角色主参考图压成 720px JPEG，作为 `input_reference` 传给 `/v1/videos`；`videoModule.js` 的 `buildReferenceDataUri()` 负责转换，job 里的 `referenceImage` 可确认是否用上
- 双角色已接入：`/api/video/jobs` 可传 `characterIds: ["meiqiu","xiaoman"]`（最多 2 个），服务端把两张主图作为 `reference_images` 数组传给视频模型，按数组顺序对应参考图 1/2；`captions: false` 可只保留 AI 角标、不烧字幕
- 烟测任务 `vmxu5prbl2bb0`（新煤球，2 镜头）已验证：新角色形象、绿项圈、白胸口保持一致，嘴部有开合；仍有轻微“模型理想化”漂移，重要镜头建议一镜多出、挑最像的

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
├─ articleIllustrator.js    # 正文配图生成（小标题匹配场景 + AI/插画底图 + 叠字）
├─ aiImageBackground.js     # AI 写实底图（magpie 文生图，按 prompt 缓存，失败返回 null）
├─ wechatCover.js           # 公众号首图 900×383 + 分享小图 200×200（AI 底图/本地渐变兜底）
├─ commentExtractor.js      # 评论助手：读取头条正文、话题帖子和评论/点赞热度（只允许 toutiao.com）
├─ commentChecks.js         # 评论填入前本地检查：长度、广告/联系方式、重复历史
├─ commentPublisher.js      # 评论半自动填入：打开帖子、写进评论框、绝不点发送
├─ toutiaoPublisher.js      # 头条号登录、打开发布页、填内容、传封面/配图
├─ videoModule.js           # AI 视频：分镜、TTS、视频任务轮询、FFmpeg 合成、任务持久化；含剧本拆分镜
├─ scriptModule.js          # 剧本：主题写初稿、按建议反复打磨（只调用文本模型）
├─ documentModule.js        # 文档归档：把文字文档写入 workspace/documents，白名单类型、路径安全
├─ characterModule.js       # 角色：定妆照、形象描述、性格；给视频分镜注入固定角色
├─ src/
│  ├─ App.tsx               # 全局状态、生成流程、发布流程
│  ├─ theme.tsx             # 主题色、Ant Design ConfigProvider、CSS 变量
│  ├─ types.ts              # HotTopic / Article 等类型
│  ├─ components/
│  │  ├─ ArticlePanel.tsx   # 文章、封面、配图、发布前检查 UI
│  │  ├─ AgentWorkspace.tsx # 内容智能体：左侧任务队列、中间执行计划、右侧产物预览三栏工作台
│  │  ├─ MicroPostWorkspace.tsx # 日常微头条：今日生活感悟一键流、3 条备选、编辑与发布
│  │  ├─ CommentAssistantPanel.tsx # 评论助手：读文章/粘正文，生成草稿，检查后一键填入评论框（不发送）
│  │  ├─ WechatPanel.tsx    # 公众号：账号定位、选题、长文、封面、排版预览、复制/导出、本机草稿
│  │  ├─ VideoPanel.tsx     # AI 视频：主题/口吻/镜头数、分镜编辑、任务进度、成片预览与下载
│  │  ├─ ScriptPanel.tsx    # 剧本工坊：上传/主题初稿、继续打磨、历史版本、拆分镜并跳视频
│  │  ├─ CharacterPanel.tsx # 角色库：定妆照、主参考切换、编辑形象、生成三视图、设为视频角色
│  │  ├─ ToutiaoAccountPanel.tsx # 头条号登录、发布进度、定时写稿
│  │  ├─ HotTopicPanel.tsx
│  │  ├─ TopicIdeaPanel.tsx
│  │  ├─ LocalPanel.tsx     # 本地投稿
│  │  └─ ToutiaoAccountModal.tsx
│  └─ services/
│     ├─ hotTopics.ts
│     ├─ generator.ts       # 文章生成与 Markdown 解析
│     ├─ microPost.ts       # 日常灵感库、生活感悟题库、微头条生成与话题标签规范化
│     ├─ dailyPlan.ts       # 今日三条角度库、历史去重、cf_daily_batch_v1 持久化
│     ├─ dailyArtifacts.ts  # 今日生成正文预览缓存 cf_daily_artifacts_v1
│     ├─ dailyTimeline.ts   # 今日真实执行事件时间线 cf_daily_timeline_v1
│     ├─ dailySchedule.ts   # 今日三条各自的定时设置 cf_daily_schedule_v2
│     ├─ review.ts          # 文章/微头条发布前检查（查重、法律、事实）
│     ├─ cover.ts           # 封面 API 客户端
│     ├─ articleImages.ts   # 配图 API 客户端
│     ├─ commentDrafts.ts   # 评论助手：读取/生成/本地检查/语义检查/填入 API 客户端
│     ├─ wechat.ts          # 公众号选题/长文生成、账号定位与提示词
│     ├─ wechatCover.ts     # 公众号封面 API 客户端
│     ├─ video.ts           # AI 视频 API 客户端（分镜/任务/历史任务/取消/从剧本分镜）
│     ├─ script.ts          # 剧本 API 客户端 + localStorage 草稿/当前剧本
│     ├─ documents.ts       # 文档归档 API 客户端（自动写入 workspace/documents）
│     ├─ characters.ts      # 角色 API 客户端 + cf_video_character 记忆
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
| `POST /api/article-images/generate` | 生成正文配图（优先 AI 写实底图，失败自动回退本地插画） |
| `GET /api/article-images/file/<name>` | 读取配图 PNG |
| `POST /api/wechat-cover/generate` | 生成公众号首图 900×383 + 分享小图 200×200 |
| `GET /api/wechat-cover/file/<name>` | 读取公众号封面 PNG |
| `POST /api/documents/save` | 归档文字文档到 `workspace/documents/<kind>/`；只接受白名单类型和文本内容 |
| `GET /api/documents/list?kind=` | 列出已归档文档（路径、大小、更新时间） |
| `POST /api/script/draft` | 按主题/类型/时长生成剧本初稿（只调用文本模型） |
| `POST /api/script/polish` | 按当前剧本 + 用户建议打磨出新版本，返回改动说明 |
| `GET /api/characters` | 列出固定角色、参考图和当前主参考 |
| `POST /api/characters/create` | 新建角色；名字和形象描述必填，返回新角色 |
| `POST /api/characters/save` | 保存角色名字/性格/形象描述/场景/主参考图 |
| `POST /api/characters/generate` | 按当前形象描述生成正面/侧面/全身定妆照（生图计费） |
| `GET /api/characters/file/<id>/<name>` | 读取角色参考图；只允许白名单图片扩展名 |
| `POST /api/video/plan` | 生成视频分镜（只调用文本模型）；可带 `characterId` 注入固定角色 |
| `POST /api/video/plan-from-script` | 读取剧本内容，拆成视频分镜，走 `videoModule.generatePlanFromScript`；可带 `characterId` |
| `POST /api/video/jobs` | 创建 AI 视频任务，立即返回 job；可带 `characterId` 或 `characterIds`（最多 2 个）；`captions: false` 关闭字幕；每个镜头可带 `voicePitch`（0.7–1.3）做角色变调；后台执行 TTS/视频/合成 |
| `GET /api/video/jobs` | 最近 20 个视频任务（页面重开时恢复最近任务） |
| `GET /api/video/jobs/<id>` | 读取单个任务进度和片段地址 |
| `POST /api/video/jobs/<id>/cancel` | 标记取消；不撤销已提交的远程视频任务 |
| `GET /api/video/files/<jobId>/<name>` | 读取片段/音频/成片，支持 Range |
| `POST /api/comment/extract` | 读取头条正文/话题帖子，并补每条帖子的评论数、点赞数和热度；只接受 `toutiao.com` 链接 |
| `GET /api/comment/last` | 返回最近一次读取的评论链接，前端打开评论助手时自动预填 |
| `POST /api/comment/check` | 填入前本地检查：长度、联系方式/广告词、重复历史；不联网 |
| `POST /api/comment/prepare` | 打开单条帖子并只填入评论框，**不点发送**；拦截项返回 409 |
| `GET /api/comment/status` / `POST /api/comment/close` | 评论填入窗口状态 / 关闭窗口 |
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
│  └─ ai-backgrounds\      # AI 写实底图缓存（按 prompt 哈希，删除后会重新调用生图模型）
├─ wechat-covers\          # 公众号首图/分享小图 PNG
├─ toutiao-session.json    # 头条号登录态（敏感，仅本机）
├─ comment-history.json    # 已填入过的评论（仅本机，用于重复检查）
├─ last-publish.png        # 最近一次文章发布页截图
├─ last-publish-result.png # 文章确认发布后的截图
├─ last-micro-publish.png  # 最近一次微头条发布页截图
└─ last-micro-publish-result.png # 微头条确认发布后的截图
```

AI 视频生成物单独放在代码 workspace 下，不进 `%APPDATA%`，也不提交：

```
workspace\videos\
├─ jobs\<id>\              # job.json、clip-*.mp4、audio-*.mp3、final.mp4、work\
├─ characters\<id>\        # character.json + 定妆照 PNG（煤球 / 小满，仅本机）
└─ samples\                # 手动放进去的演示/检查用成片
```

文字文档统一归档到仓库内（**故意不 gitignore，随代码提交到 GitHub**）：

```
workspace\documents\
├─ README.md               # 归档说明和公开仓库提醒
├─ scripts\                # 上传/生成的剧本
├─ articles\               # 头条文章
├─ wechat\                 # 公众号文章
├─ micro-posts\            # 微头条
├─ comments\               # 评论助手草稿
└─ video-plans\            # 视频分镜方案
```

- 文件名默认用稳定 ID（剧本 ID、文章 `createdAt`、微头条 ID 等），重复编辑会覆盖同一份文档，不产生大量副本
- Markdown 文件带 frontmatter（`kind` / `id` / `title` / `updatedAt` / `meta.*`），正文在 frontmatter 之后
- 可用 `CF_DOCS_DIR` 覆盖归档目录；默认必须是仓库内路径才能随 Git 提交
- 剧本编辑器同时保留 localStorage，便于页面即时恢复：
  - `cf_scripts_v1`：剧本项目列表，每个项目最多保留 12 个历史版本
  - `cf_script_active`：当前选中的剧本 ID
  - `cf_script_current`：当前剧本标题和正文，视频页「从当前剧本生成分镜」直接读它

换电脑后 `workspace/documents/` 会随仓库拉取；剧本页的历史版本仍只在本机 localStorage，需保留历史时可下载 `.txt` 备份。

### 迁移时

- **随仓库走**：`workspace/documents/` 下的文字文档
- **可以复制**：`covers\`、`article-images\`（想保留已生成图片时）、`workspace\videos\`（想保留成片和任务时）
- **不建议复制**：`toutiao-session.json`。新电脑重新扫码登录更安全。
- **不会随仓库走**：上面的 `%APPDATA%` 数据目录、`workspace\videos\`、浏览器 localStorage 里的模型/风格/Token 设置和剧本历史版本。

---

## 7. 封面与配图

### 主题封面

- 文件：`coverDesigner.js`
- 尺寸：CSS 1200×935，2 倍输出 2400×1870
- 原因：头条单图封面实际裁切比例约 **1.284:1**（实测 1734×1350），用 16:9 会裁掉标题
- 模板：`news` / `tech` / `life` / `ent`，自动按标题、城市、文章风格选择
- **底图来源**：优先由 `aiImageBackground.js` 按标题匹配场景（社区医院、苏州河、四行仓库、陆家嘴、菜场、通勤等）生成 AI 写实底图；未登录、超时或失败时回退 `articleIllustrator.js` 的 `shanghaiSceneSvg` 原创插画
- 封面不再叠加「AI 生成图」「AI 生成示意图 · 非实景照片」或「AI 内容工厂」角标；只保留左上角城市/栏目名、右上角场景名和左下角话题标签
- 封面底图按 1280×1024（5:4）请求，按标题哈希选光线变体；生图请求带 `watermark: false`，关闭百炼自带的「AI生成」角标水印
- `CF_AI_COVER=0` 可关闭封面 AI 底图，强制使用本地插画
- 生成后由 `publishArticle` 自动上传到头条发布页

### 正文配图

- 文件：`articleIllustrator.js`
- 底图来源：优先由 `aiImageBackground.js` 调用本地 magpie 的百炼 `wan2.7-image-pro` 生成写实照片底图（只生成无文字画面，中文标题/摘要仍由 Edge 叠字），超时或接口异常时自动回退本地 SVG 插画
- 画面不加水印：不叠加「AI 生成示意图」「AI 内容工厂」等角标；右上角只保留场景名，左下角保留话题标签
- AI 底图按「场景 + 3 种光线变体 + 城市」缓存，同一组合只生成一次；缓存目录见第 6 节。删除缓存后会重新调用生图模型
- 环境变量：`CF_AI_IMAGES=0` 关闭 AI 底图；`CF_IMAGE_MODEL`（默认 `wan2.7-image-pro`）、`CF_IMAGE_SIZE`（默认 1280x720）、`CF_IMAGE_API_URL`、`CF_IMAGE_TOKEN`、`CF_IMAGE_TIMEOUT_MS`、`CF_IMAGE_FAILURE_COOLDOWN_MS`（默认 10 分钟）可覆盖默认值
- 百炼 `wan2.7-image-pro` 要求总像素在 589824–16777216 之间，当前正文 1280×720（921600）和封面 1280×1024（1310720）都满足；不要传 512×512 这类小尺寸，否则接口会返回 400
- 尺寸：1200×675，2 倍输出 2400×1350
- 按文章 `##` / `###` 小标题（或加粗小标题）提取 2–3 个段落；「还有一点 / 写在最后 / 小结 / 附」等收尾标题优先跳过，避免把免责声明做成配图
- 每张卡片包含：栏目名、序号、小标题、摘要、话题标签
- **按内容匹配场景**：`pickSceneFor()` 用当前小标题和段落里的关键词打分选场景，不是按第几张轮换。现有场景：社区医院、看房租房、搬家入住、合同账单、通勤路上、菜场烟火、办公室、厨房烟火、家里饭桌、公园散步、城市更新、雨天街头、城市街头兜底
- **上海地标只在正文真的写到对应地名时出现**：外白渡/苏州河/步道 → 桥景，四行仓库/普陀/长宁 → 仓库景，陆家嘴/东方明珠/浦东/外滩 → 天际线；租房、通勤、买菜等段落不会再硬配外白渡桥
- 同一篇里尽量不重复场景；场景重复时（如三节都在讲租房）`rentalSceneSvg(variant)` 会换一套天色和构图
- 非本地稿命中具体生活场景（加班、做饭、给爸妈打电话）也会用对应插画；没命中时回退到原来的模板装饰卡片
- 画面角标只使用实际场景名，如“看房租房”“合同账单”，不再追加“原创插画”或来源说明
- 插画由本地 SVG/CSS 绘制，AI 底图由本地 magpie 文生图模型生成；两种来源都不抓取第三方照片或图库素材；不含商标、人物肖像，公共建筑只做简化轮廓
- 生图请求带 `watermark: false`，不再依赖左上角径向暗角遮「AI生成」水印；暗角保留只为白色标题的可读性，不再作为去水印手段
- 图片本身不再带水印或来源角标；发布时是否需要向平台声明 AI 生成，由用户按平台规则自行决定
- 发布时按锚点插入到“小标题后的第一段”之后

### 评论助手

- 文件：`src/components/CommentAssistantPanel.tsx`、`src/services/commentDrafts.ts`、`commentExtractor.js`、`commentChecks.js`、`commentPublisher.js`
- 入口：头条模块 → 「评论助手」标签
- 输入：头条文章链接（用无头 Edge 读取正文）或直接粘贴正文；链接只允许 `toutiao.com`，视频页/抓取失败时提示直接粘贴
- 话题聚合页（如「你问我答」的 `m.toutiao.com/is/...` 短链）：从页面 `.thread` 的 React props 读取每条帖子的 `thread_id`、作者、正文和 `https://www.toutiao.com/w/<id>/` 原帖链接，按活动话题过滤后列出来，用户点选一条再生成
- 热度筛选：话题页的帖子会再打开一次详情页，从 `.detail-interaction-comment span` 读评论数、`.detail-like span` 读点赞数；热度 = 评论数 × 3 + 点赞数，按热度降序排列。详情页 4 并发读取，图片/视频/字体不加载，单次约 10-20 秒；热度结果在内存缓存 5 分钟，重复读取会快一些
- 只看提问：按问号、疑问词和长度粗略判断 `isQuestion`，前端默认只显示提问，隐藏「来了」「[赞]」这类非提问内容；没有热度数据时按提问质量分（`questionScore`）排序
- 输出：每次 3 条评论草稿，可编辑、单条复制、**一键填入评论框（只填不发送）**
- 半自动填入：`commentPublisher.js` 复用 `toutiao-session.json`，用有头 Edge 打开单条帖子 `https://www.toutiao.com/w/<id>/`，定位 `.comment-textarea` 后 `fill`，**不按 Enter、不点发送**；登录失效、验证码、找不到评论框都会停下并提示
- 填入前检查：
  - 本地（`commentChecks.js`，不联网）：长度、手机号/微信号/链接/二维码、广告导流词、金融违规词、重复历史；重复历史存在 `%APPDATA%\ai-content-factory\comment-history.json`
  - 语义（`commentDrafts.ts` 的 `checkCommentRelevance`）：用 LLM 判断是否跑题、是否空话/广告；LLM 不可用时标记为「跳过」，不影响其他检查
  - 拦截项（联系方式、链接、同帖重复）服务端始终拒绝，即使前端传 `confirm` 也不能填入；提醒项需要用户点「仍然填入」再继续
- 口吻：大白话、实在话，扣住文章里的具体细节；不喊口号、不上价值、不编经历、不冒充当事人；提示词在 `commentDrafts.ts` 的 `SYSTEM_PROMPT`
- 定位：帮用户把评论写得像自己说的，不替用户批量刷任务；每天先做 3 条优质评论，6/12/20 条不建议用脚本硬刷

### 公众号

- 文件：`src/components/WechatPanel.tsx`、`src/services/wechat.ts`、`src/services/wechatCover.ts`、`wechatCover.js`
- 入口：左侧导航「公众号」；页面分左右两栏，左边账号定位/选题池/本机草稿，右边写稿、封面、预览和导出
- 账号定位：公众号名称、定位、目标读者、说话方式、我的性格/日常说话、固定栏目、每篇目标字数，保存在 localStorage `cf_wechat_profile`；`personality` 会同时进入选题和写稿提示词，旧设置没有这个字段时自动用默认值
- 选题：按账号定位生成 6-8 个具体选题，输出栏目、文章类型、角度、开头钩子和推荐理由；可贴近期热点/读者问题作为参考，也可点「借热榜」拉头条+微博热榜后让模型只借题、不硬蹭
- 写稿：按「我的性格/日常说话」生成 1200-1800 字公众号文章（默认 1500），输出标题、40-80 字摘要和 Markdown 正文。固定**男性第一人称**：一个普通男生在说话，不装情圣、不站高处教人、不替所有男人说话；少长篇自我剖析，多写当时做了什么、没说什么、后来才想明白什么
- 结构：标题 12-22 字，带一点冲突、反差或具体数字；第一句直接抛对话/动作/数字，不写天气下班吃饭的铺垫；正文 3-4 段，每段用 `## 副标题` 开头（短、口语、有信息）；一篇只讲一个核心矛盾，每段必须往前推进，段尾的看法要和段首不同；每段至少一处对话和一个具体细节；全文至少一个“我原来想错了”的转折；结尾停在具体动作或一句话，留一点余味
- 选题：同样男性第一人称，一批选题至少覆盖 4 个不同场景（钱、家务、见家长、工作、朋友、家人、日常习惯），不要全是同一种矛盾；角度要有偏好和脾气，不写“双方都有道理”的万金油
- 允许写“我”的日常经历，但不得编造新闻、数据、专家、机构、真实姓名；不写成情感专栏，不喊口号、不空泛升华
- 封面：`wechatCover.js` 用无头 Edge 渲染两张图——首图 900×383（2 倍输出 1800×766）、分享小图 200×200（3 倍输出 600×600）；底图优先走本地 magpie 文生图（新增 `couple`、`home` 场景），失败回退本地渐变；AI 底图不加水印/来源角标，回退本地模板时标注「本地模板封面 · 非实景照片」
- 排版：正文预览使用内联样式的 Markdown 渲染；「复制排版」通过 Clipboard API 写入 `text/html`，可直接粘贴进公众号编辑器；「下载 HTML」导出可在浏览器打开后全选复制的文件
- 导出/草稿：支持复制 Markdown、下载首图/小图、保存本机草稿；草稿存在 localStorage `cf_wechat_drafts`，最多 20 篇
- 发布边界：个人订阅号不能微信认证，官方草稿/发布 API 不可用；模块**不自动群发**，只提供「打开公众号后台」链接，标题、正文、封面上传和最后一步群发都由用户手动完成
- 发布前检查：复用 `reviewArticle` 的查重/法律/事实预检；AI 不可用时自动降级为本地规则预检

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
8. 等待用户检查；用户主动点应用内「确认发布」并完成二次确认后，程序才点击平台的「预览并发布」及最终「发布/确认发布」按钮。只有用户已在设置里开启「自动发布」时，今日一键创作才会跳过这一步自动确认；其他入口不变
9. 确认发布后截图保存到 `%APPDATA%\ai-content-factory\last-publish-result.png`
10. **默认没有用户点「确认发布」就不会提交文章**；唯一例外是用户已在应用内开启「自动发布」，此时今日一键创作会在填入并检查通过后自动确认

### 微头条发布（日常微头条）

入口：`toutiaoPublisher.js` 的 `publishMicroPost({ content })` 和 `confirmPublish({ mode: 'micro' })`。

### 内容智能体 / 今日一键创作（默认首页）

`AgentWorkspace` + `src/services/dailyPlan.ts` 把三类内容收进一个入口，每天固定 3 条：

- **记录当地变化**（`change`）：城市里的新变化、新设施、老地方改造，写成本地观察文章，发布时自动关联「用心记录，从你的城市开始」活动
- **本地生活经验**（`experience`）：租房、通勤、看病、办事等本地生活经验文章，同样关联本地活动
- **今日微头条**（`micro`）：生活感悟类短内容，走微头条发布页

每天打开应用默认进入「智能体」，`pickDailyBatch()` 为三类各选一个当天角度，存在 `localStorage.cf_daily_batch_v1`：`{ dateKey, items: DailyPlan[] }`，同一天刷新不会变，跨天自动换一组。`cf_daily_history_v1` 记录本机用过的角度，选角度时排除历史。每条未发布或只有失败记录时可单独点「换一题」，只替换这一条并排除当前角度；已发布/待确认的条目按钮禁用，避免选题和发布记录对不上。

界面是三栏工作台：左侧「今日任务」队列（选中、状态、单独换题、单条生成/重试、定时开关与时间设置）；中间是今日目标、执行计划、真实执行时间线、运行进度、发布确认卡和指令框；右侧是「选题 / 检查 / 发布 / 记录」四页签，展示当前选题、最近检查、该条发布状态和最近 20 条发布记录。

单条执行：每条未开始/失败的卡片有播放按钮，选中后右侧也有「生成并发布这条 / 重试这条」。`handleRunOneDaily()` 仍会先弹危险确认，确认后只对当前一条走 `runDailyItems([plan])`，不会顺带处理其他条目；已发布/待确认的条目禁止重复执行。

正文持久化：`dailyArtifacts.ts` 把已生成的标题和正文写入 `localStorage.cf_daily_artifacts_v1`，按当天过滤读取；刷新/重开应用后右侧仍能预览，换题会删除该条缓存，跨天自动失效。内容过长或 localStorage 写满时只影响预览，不影响生成和发布。

执行时间线：`dailyTimeline.ts` 保存当天真实事件到 `localStorage.cf_daily_timeline_v1`，最多 100 条。事件覆盖新一轮开始、单条开始、正文生成、封面配图、发布前检查结论、填入发布页、自动发布/手动确认、放弃、失败和本轮结束；不写死进度，也不伪造素材读取数量。

指令框是原型：包含「发布/开始/继续/做完」触发整批今日流程，包含「生成」只触发当前条，包含「换/选题」换当前条，其他输入提示暂未接入自然语言执行。

**手动批量发布（定时关闭时）**：点「生成并发布剩余 N 条」，`handleRunAllDaily()` 先按 `latestDailyRecordFor()` 算出剩余条目（没有记录或上次「失败」的才发，已发布/待确认跳过），逐条串行执行：

- 文章分支：`generateArticle()` → 封面/正文配图 → `reviewArticle()` → 结论不是「不建议发表」才 `publishToToutiao()` 填入发布页
- 微头条分支：`generateInsightPost()` → `reviewMicroPost()` → 结论不是「不建议发表」才 `publishMicroPost()` 填入发布页
- 填入后：自动发布已开启则等待约 1.5 秒并 `confirmToutiaoPublish()`；未开启时弹确认框，用户同意后才临时开启自动发布并批量执行
- 单条失败（检查不建议、生成异常）写「失败」记录后继续下一条；登录失效、验证码、发布窗口异常则停止整批
- 自动确认失败会停在「待确认」，保留发布页和「确认发布 / 放弃本次」按钮；用户处理完再点按钮会继续发剩下的条目

#### 定时发布（20:00 / 21:00 / 22:00 各自独立，窗口常驻）

- 设置存在 `localStorage.cf_daily_schedule_v2`：`{ enabled, times: { change: '20:00', experience: '21:00', micro: '22:00' } }`。默认关闭，在 `AgentWorkspace` 左侧栏开启；开启时必须同时开启「自动发布」，关闭「自动发布」会同步关闭定时发布。三个时间在左侧「调整时间」面板里改，精确到分钟；定时关闭时也能先改好，立即保存在本机。
- 定时器每 30 秒检查一次：只挑 `isDailyKindDue()` 已到点、`hasDailyAttemptToday()` 今天还没尝试过、且（微头条或已设置城市）的条目，串行执行。三条各自最多尝试一次；电脑睡眠或应用没开导致错过，当天恢复后会按顺序补发。
- 开启定时时如果今天已有条目过点且没发过，会弹确认框提示将要补发哪几条。
- 失败（登录失效、验证码、检查不建议发表、填入失败、自动确认失败）不会自动重试；「不建议发表」和生成异常会写一条「失败」记录，自动确认失败保留「待确认」并附错误，发布页不关，等用户处理。
- **限制：定时器在渲染进程里，应用窗口/进程关闭后不会执行；到点会弹出头条发布窗口。** 服务端没有定时器，也没有把今日流程搬到 Node。
- 发布记录存在 `localStorage.cf_publish_records_v1`，由 `src/services/publishLog.ts` 维护，最多 100 条；字段：平台、类型、`dailyKind`、标题、状态（待确认 / 已发布 / 失败）、来源（今日 / 定时 / 手动）、时间、备注。`AgentWorkspace` 右侧「记录」页签显示最近 20 条，中间执行时间线显示当天真实事件。定时任务用当天记录当「尝试账本」，所以手动发过的条目不会被定时重复发。
- 记录只覆盖「今日」模块的手动和定时发布；独立文章页、独立微头条页的发布还没有接入记录。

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

- 默认只做用户确认后的发布：可以打开发布页、填标题/正文/封面/配图；**没有用户主动点「确认发布」并通过二次确认，不得点击平台最终发布按钮**
- 唯一例外是用户在本机应用设置里手动开启「自动发布」（`cf_auto_publish = '1'`）。开启后只允许今日一键创作在生成、检查通过、填入发布页后自动确认；不得在代码里默认开启或替用户开启
- 定时发布同样默认关闭（`cf_daily_schedule_v2.enabled = false`），必须以自动发布已开启为前提；关闭自动发布会同步关闭定时发布。三条内容各自最多触发一次，错过只做当天补发，失败不盲目重试
- 定时发布依赖应用窗口常驻；不得改成服务端静默定时或绕过发布页确认
- 自动确认遇到验证码、登录失效、找不到按钮或结果不确定时立即停止，保留发布页并提示用户手动处理；不绕过验证码
- 微头条没有预览步骤：发布就是最终「发布」，手动流程的二次确认必须明确提示“会直接提交上线”
- 微头条发布前必须完成查重、法律、事实三项预检；结论为「不建议发表」时禁止填入发布页，编辑内容后必须重新检查
- 今日模块的批量发布默认只做到填入发布页并停在「确认发布」；只有自动发布开关已开启时才允许自动确认
- 今日一键创作每条卡片上的「换一题」只改变该条本地选材，不影响另外两条，也不会打开或操作任何平台页面；只有点「一键发布今日 N 条」且检查通过后才会打开发布窗口。已有「已发布/待确认」记录时该条不能刷新，避免选题和发布记录对不上；失败记录可以换一题后重试
- 点击确认后文章会直接提交上线，发布后可能只能删除/撤回，不能撤销
- 遇到验证码立即停止并提示用户手动处理，不绕过验证码
- 不保存头条密码
- 头条登录态只保存在本机 `%APPDATA%\ai-content-factory\toutiao-session.json`
- `toutiao-session.json` 已加入 `.gitignore`，**永远不要提交**
- 不要提交 API Key、Cookie、`last-publish.png`、`last-publish-result.png` 等本机数据
- 评论助手可以生成、编辑、复制草稿，也可以**只填入评论框**；**不得点发送、不得批量刷评论**。`commentPublisher.js` 只允许填充，不包含任何发送/回车逻辑
- 评论填入前必须过检查：拦截项服务端 409，提醒项需用户二次确认；`/api/comment/prepare` 只接受 `https://www.toutiao.com/w/<数字>/` 单帖链接
- `/api/comment/extract` 只接受 `toutiao.com` 域名，防止被当成任意 URL 代理；`/api/comment/prepare` 同样只允许单条头条帖子
- AI 视频只生成、预览、下载，**不自动上传或发布到任何平台**；成片由用户手动发布
- 视频成片必须保留「AI 生成 · 非实景画面」角标（`aiLabel` 默认 true），不得默认关闭
- 视频和配音都是付费调用：UI 必须保留「试跑 1 个镜头」入口，完整生成前弹确认框；不要自动批量重试失败镜头
- 不提交 `workspace\videos\` 下的片段、音频、成片或任务 JSON（已在 `.gitignore`）
- 剧本工坊只能上传本机文本剧本（`.txt` / `.md`，前端限制 300KB、正文截取 16000 字）；不上传第三方受版权保护的剧本，不把剧本内容发到除本地 magpie 之外的任何服务
- 剧本打磨和「拆成视频分镜」会调用文本模型，按次计费；不自动生成视频、不自动发布，拆完分镜仍由用户确认后再试跑/生成成片
- 用户明确要求：上传/生成的**文字文档**必须归档到 `workspace/documents/`，该目录不加入 `.gitignore`，随代码提交、推送和 PR 到 GitHub
- 文档归档只接收白名单类型（剧本/文章/公众号/微头条/评论/分镜）和文本内容，按固定 ID 覆盖写入；不要把它扩展成任意路径写入或读取接口
- 归档 Markdown 时，如果正文本身已经以同名 `# 标题` 开头，`documentModule.js` 会先用 `stripLeadingTitle` 去掉，再补 frontmatter 后的 `# 标题`，避免标题重复两遍
- 这个 GitHub 仓库目前是公开仓库，`workspace/documents/` 里的内容可能被公开看到；不要把密码、Token、Cookie、手机号、身份证号等敏感信息写进文档
- 视频、音频、封面图、正文配图、任务 JSON、登录态仍然不提交；它们不是“文档”，继续由 `.gitignore` 排除
- 归档到磁盘不等于自动推送：应用只在本地写文件，用户说「提交代码」时再按约定提交、推送并发起 PR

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

7. **配图是 AI 写实底图或本地原创插画，都不是实景照片**
   AI 底图由本地 magpie 文生图模型生成，只做示意，画面不加水印/来源角标；未登录、超时或生成失败时回退本地 SVG 插画，同样没有水印。两种方式都不抓取第三方照片或图库素材。若需要真实照片，必须接入正版图库/授权照片并保留署名，不要直接抓取网图。

8. **发布测试会留下草稿**
   自动填入后头条会保存草稿，测试完可在头条后台丢弃。

9. **最终发布按钮依赖头条页面结构**
   `confirmPublish` 先点 `button.publish-btn-last`（文案「预览并发布」），再在弹窗/页面中查找「发布」「确认发布」「确认」等按钮。头条改版后需要重新检查选择器；找不到最终按钮时程序会停止，不会盲点。

10. **确认发布会直接上线**
   用户在应用内点「确认发布」并二次确认后，文章会直接提交到头条，发布后可能只能删除/撤回。确认前务必检查标题、正文、封面和配图。

11. **托盘依赖 Windows PowerShell**
   托盘由 `tray.ps1` 通过 `System.Windows.Forms.NotifyIcon` 创建，`start.js` 用 `-EncodedCommand` 启动它，避免中文乱码。托盘进程会监视父进程 PID，Node 退出后自动清理。若任务栏开启了自动隐藏，或图标被收进 `^` 溢出区，需要先展开/拖出任务栏才能看到。

12. **页面导航集中在 App.tsx 的 AppView**
   `view` 取 `daily` / `hot` / `idea` / `toutiao-*` / `wechat` / `script` / `video`。左侧入口依次是「今日 / 热榜 / 灵感 / 头条 / 公众号 / 剧本 / 视频」，所有 `toutiao-*` 都归在「头条」模块下，通过 Header 里的标签切换；`lastToutiaoView` 记住上次打开的子页。新增头条子页时，把标签加进 `TOUTIAO_TABS` 并更新 `VIEW_META`。新增一级页面时同时更新 `AppView`、`VIEW_META`、侧栏 `NavItem` 和渲染分支。头条热榜固定用 `activePlatform = '头条'`，不要直接依赖 `platform` 状态。

13. **视觉规范由 CSS 变量驱动**
   `theme.tsx` 定义 4 套预设主题和 1 个自定义主题，`AppThemeProvider` 会写入 `--primary`、`--primary-2`、`--primary-dark`、`--primary-ink`、`--primary-soft`、`--primary-soft-2`、`--primary-softer`、`--primary-shadow`、`--primary-shadow-soft`、`--app-bg`、`--bg-glow` 到 `document.documentElement`（浅色由 `color-mix` 从主色推导，自定义颜色也能自动配套）。自定义颜色保存在 `localStorage.cf_theme_custom`，当前主题保存在 `cf_theme`。Ant Design 的主色、字号、圆角和控件高度通过 ConfigProvider 同步。

   当前视觉基线：侧栏 66px 半透明白 + 毛玻璃，logo 34px，导航项 54px、选中态用浅蓝渐变；页头 `14px 16px 8px`，页面标题 17px/700，副标题 11px；内容区 `0 16px 14px`、间距 12px；卡片统一用 `.app-card`（白底、1px `--line`、14px 圆角、`--shadow-card`）；基础字号 13px。自定义组件优先使用 `--surface` / `--line` / `--text-*` / `--radius-card` / `--shadow-card`，不要重新写死旧的 `#3b6cf6`、16px 卡片圆角或 24px 页面标题。`toutiao-account` 是单列 720px 居中页面，不再复用右侧文章面板。

14. **微头条发布页结构**
   编辑器仍是 `.ProseMirror`，发布按钮是 `button.publish-content`（文案「发布」），页面没有标题输入框。微头条上限 2000 字，话题标签建议写成 `#话题#`；程序会把结尾整行的 `#标签` 规范化为 `#标签#`。头条改版后优先重新检查这两个选择器。

15. **文章和微头条发布窗口不能混用**
   `publishMode` 会记录当前窗口是 `article` 还是 `micro`；确认接口必须带 `mode`。用户先填文章、再填微头条后，文章页的「确认发布」会被拒绝并提示重新填入，避免误点。前端 `MicroPostWorkspace` 的草稿存在 `localStorage`（`cf_micro_*`），按当天日期重置；今日感悟题目存在 `cf_micro_insight_topic`，由 `pickDailyInsight()` 以本地日期为种子选择，同一天刷新不会变，跨天自动换题。

16. **今日一键创作的“不同角度”靠本地历史去重**
   `cf_daily_history_v1` 保存三类内容已经用过的角度（微头条存标题），`cf_daily_batch_v1` 保存当天三条计划。`pickDailyBatch()` 会为每类各排除历史角度；微头条还会排除 `cf_micro_posts` 里最近的标题。历史为空时会预置三条已发布内容（`suzhou-creek` / `rent-first` / 「解决不了矛盾，就公开矛盾」），避免首日又推同一题。不要把这个去重改成纯随机，否则会连续推同一角度。

17. **微头条的发布检查是硬门槛**
   `MicroPostWorkspace` 只有在当前内容完成 `reviewMicroPost` 后才允许「填入头条发布页」；结论为「不建议发表」时按钮禁用。任何编辑或切换备选都会清空检查结果，必须重新检查。AI 网关不可用时 `review.ts` 会自动走 `localReview.ts` 的本地规则兜底，但本地查重只是文本特征预检，不能当作正式查重报告。

18. **正文配图按内容选场景**
   `articleIllustrator.js` 的 `SCENE_RULES` 用关键词给每个小标题打分，`pickSceneFor()` 选出场景，不再按图片序号轮换地标。新增场景只需加一条规则和对应的 `xxxSceneSvg()`；不要把上海地标改回固定顺序，否则会再次出现“租房文章配外白渡桥”。场景插画都是本地 SVG，没有调用图片生成模型，改样式不需要任何 API。

19. **本地投稿活动依赖活动 ID 和任务话题**
   「用心记录，从你的城市开始」活动 ID 为 `1882097351335948`，4 类任务话题见 `src/services/localActivity.ts`。文章发布页必须带 `activity_tag` 参数才会显示活动标签；正文还要带当前任务的独立话题，且一篇只能保留一个任务话题。活动时间、奖池和规则会调整，使用前以 `LOCAL_ACTIVITY.url` 的活动页为准。

20. **自动发布开关默认关闭**
   开关值存在 `localStorage.cf_auto_publish`，只有用户在本机「设置 → 自动发布」里手动打开才为 `'1'`。代码不得默认开启、不得在测试或聊天指令里替用户打开。开启后只有今日模块的 `runDailyItem` 会调用自动确认，且必须已经通过发布检查并成功填入发布页；确认失败或遇到验证码保持 `dailyPreparedKind`，让用户能在应用内手动「确认发布」。手动文章页和独立微头条页不走自动确认。
   定时发布设置存在 `cf_daily_schedule_v2`，同样默认关闭，且只在 `cf_auto_publish='1'` 时执行；三条各自定时、各自最多尝试一次，错过当天补发，失败不自动重试。定时器在渲染进程里，应用窗口关闭就不执行；不要把它改成服务端静默发布。

21. **AI 配图 / 封面走百炼 wan2.7-image-pro**
   `aiImageBackground.js` 调用 magpie 的 `/v1/images/generations`，默认模型 `wan2.7-image-pro`，由 magpie 路由到百炼 token-plan，不再依赖「豆包工作」登录。请求体固定带 `watermark: false`，关闭百炼图片自带的角标水印。正文配图和封面都优先走 AI 写实底图；接口超时、返回非 2xx 或没有图片数据时只打印 `[AI配图] 底图生成失败，回退本地插画`，并默认冷却 10 分钟不再尝试（`CF_IMAGE_FAILURE_COOLDOWN_MS` 可调），配图和封面仍会正常生成，不会让整个流程失败。不要把 AI 生图改成强依赖。单张实测约 20–30 秒，随网络和队列波动；封面按 1280×1024 请求（5:4，贴近头条封面比例），正文配图默认 1280×720，二者都满足 wan2.7 的最小像素要求。

22. **AI 底图有缓存，删缓存会产生新调用**
   底图按 `模型|尺寸|nowm|prompt` 的 SHA1 存在 `%APPDATA%\ai-content-factory\article-images\ai-backgrounds\`（`nowm` 表示关闭水印后的新缓存代次）。每个场景最多 3 种光线变体，同城同场景复用；手动删除缓存后，下次生成配图会重新调用生图模型（可能产生费用/耗时）。缓存 key 包含模型名，所以从 seedream 切到 wan2.7 后不会复用旧图；旧缓存文件仍留在目录里，切回旧模型时才会命中。`CF_AI_IMAGES=0` 可整体关闭 AI 底图。

23. **服务端 Node 16 需要 node-fetch 兜底**
   项目运行时是 Node v16，没有全局 `fetch`。`aiImageBackground.js` 顶部用 `globalThis.fetch || require('node-fetch')` 兜底，`node-fetch` 2.7 已随依赖安装。新增服务端 fetch 调用时不要直接假设全局 `fetch` 存在，否则会静默回退本地插画并打印 `fetch is not defined`。

24. **评论助手只生成草稿，抓取链接限制在头条域名**
   `/api/comment/extract` 只接受 `toutiao.com` / `*.toutiao.com`，其他域名一律拒绝，避免本地服务被当成任意 URL 代理。头条视频页（`/video/...`）没有文字正文，会直接提示粘贴；正文选择器优先 `<article>`，其次 `.article-content` 等，最后回退 `<p>` 和 `body`。
   「你问我答」等话题聚合页返回 `posts` 数组，依赖 `.thread` 元素上的 React fiber props（`thread_id`、`content`、`user.screen_name`、`publish_time`）。话题页后面会混入推荐内容，代码按 `#...你问我答#` 过滤；活动话题改名时要同步过滤正则。头条前端升级后如果 `posts` 为空，先检查 `.thread` 类名和这些字段。评论生成走 `/api/llm/chat/completions`，默认 3 条，温度 0.85；生成结果不会自动发送，只有用户点「填入评论」并在检查弹窗确认后才写入评论框。

25. **评论填入依赖头条帖子页 DOM**
   评论填入只支持单条微头条 `https://www.toutiao.com/w/<id>/`，不支持文章页、视频页和话题聚合页。当前评论框是 `.comment-textarea`（contenteditable DIV），外层 `.ttp-comment-input`；代码按 `.ttp-comment-input .comment-textarea` → `.comment-textarea` → `[contenteditable="true"]` 逐级查找可见元素。头条改版后如果找不到评论框，先检查这几个选择器和 `.ttp-comment-block`。填入用 Playwright `fill`，已验证不会触发发送；页面弹窗遮挡导致点击失败时，会提示手动复制。登录态复用头条号扫码 session，`www.toutiao.com` 登录失效时需重新扫码。
   热度读取依赖同一个帖子页的 `.detail-side-interaction`：`.detail-like span` 是点赞数，`.detail-interaction-comment span` 是评论数。改版后如果所有帖子热度都是 0，先检查这两个选择器；话题页本身不返回单帖热度，必须逐条打开详情页。
   头条的「评论」按钮由 React 状态控制，单纯 `locator.fill()` 只改 DOM，按钮会一直是灰的。填入后必须在末尾输入一个空格再退格，触发真实输入事件，按钮才会变亮；代码随后检查 `.submit-btn` 是否还有 `disable` 类，若仍是灰的就在返回里带 `submitEnabled: false`，提示登录状态或账号评论权限有问题。整个过程不按 Enter、不点发送。

26. **豆包工作插件 0.1.27 的已知 Bug（仅旧 seedream 路由相关）**
   默认生图已切到百炼 `wan2.7-image-pro`，不再经过这个插件；只有手动把 `CF_IMAGE_MODEL` 设回 `doubao-work/seedream` 时才需要看这一条。该插件 `doubao.mjs` 中 `LEVELS = ["低","中","高","极高","最高"]` 缺少 `"自动"`，而生图路径 `draw()` 会以 `model: "auto"` 调用，推理强度校验始终读不到 `"自动"`，最终报 `豆包设置推理强度失败：推理强度 stayed` 并返回 502。本地已把 `"自动"` 加进 `LEVELS`，补丁文件位于：
   - `~/.config/magpie/plugins/node_modules/@magpie-community/opencode-doubao-work-auth/doubao.mjs`
   - `~/.cache/magpie/bun/install-cache/.../doubao.mjs`（同版本缓存，已同步）
   每处均留有 `doubao.mjs.bak` 备份。修改后需结束 `magpie-bun.exe`（magpie 会按需重启插件宿主，不要结束 `magpie.exe` 网关），首次调用可能提示「豆包没有登录」，等桌面端恢复会话后重试即可。插件升级/重装后若 502 复发，先检查 `LEVELS` 是否又被覆盖。

27. **服务端 HTTP body 必须按 Buffer 拼接后统一解码**
    `start.js` 里所有请求/响应体（`readJsonBody`、`/api/llm` 代理、热榜代理、`httpsJson`）都先把 chunk 收进数组，再用 `Buffer.concat(chunks).toString('utf8')` 一次性解码。不要写回 `body += chunk`：Buffer 与字符串相加会逐 chunk 调用 `toString()`，中文/emoji 正好被 TCP 分包切开时会产生 U+FFFD，文章里显示为黑色问号菱形，并会被写进配图。2026-12-16 已修复，并在 `articleIllustrator.js` / `coverDesigner.js` / `wechatCover.js` 的 `escapeHtml` 里额外清掉残留的 U+FFFD，旧草稿重新生成配图时也不会再显示。若再次看到黑色问号，先检查是否有人新写了逐 chunk 拼接的代码。

28. **公众号模块只做到「生成 + 排版 + 导出」，不自动发布**
   个人订阅号不能微信认证，官方「草稿箱/发布」接口只对认证的订阅号和服务号开放，所以本模块没有自动群发能力。`WechatPanel` 只调用本地 LLM 和 `/api/wechat-cover/*`，不会登录公众号后台、不会点群发；「复制排版」依赖浏览器 Clipboard API，Edge 拒绝剪贴板权限时改用「下载 HTML」。
   公众号封面尺寸按微信后台建议：首图 900×383，分享小图 200×200；实际输出 2 倍/3 倍图，上传后由微信压缩。AI 底图复用 `aiImageBackground.js` 缓存，新增 `couple`/`home` 场景；如果封面主体和文章不搭，先在 `wechatCover.js` 的 `pickWechatScene()` 调整关键词，或临时设 `CF_AI_COVER=0` 用本地渐变。
   账号定位和本机草稿只存在浏览器 localStorage（`cf_wechat_profile`、`cf_wechat_drafts`），换电脑不会同步；不要把公众号密码、Cookie、AppSecret 写进仓库。

29. **DeepSeek V4.1 Flash 的 reasoning 也占 completion_tokens**
   网关返回的 `reasoning_content` 计入 `completion_tokens`。公众号选题如果只给 2600 tokens，JSON 会在 `"content"` 中间被截断（`finish_reason: "length"`），前端只报「AI 返回的选题格式不对」；正文同理。当前选题给 `max_tokens: 8000`、120 秒超时，正文给 `20000`、180 秒超时。遇到「格式不对 / 正文太短」时先看 `finish_reason` 和 `reasoning_content` 长度，不要先改提示词。

30. **AI 视频是完整付费链路，不要自动重试**
   `/api/video/jobs` 创建后会立即在后台跑：每个镜头 1 次 TTS + 1 次视频模型，最后 1 次 FFmpeg。视频模型一次 5 秒片段约几十秒到几分钟；失败时 `runJob` 会标记失败并保留已生成片段，但**不会自动重试**，以免重复扣费。UI 的「取消」只能阻止后续镜头/合成，网关没有远程取消接口，已提交的视频任务仍会跑完。完整生成前必须弹出费用确认；默认建议先「试跑 1 个镜头」。

31. **视频接口参数与返回**
   `POST /v1/videos` 实测接受 `{ model, prompt, size: "720x1280", seconds: "5" }`，返回 `{ id, status: "queued", progress }`；轮询 `GET /v1/videos/{id}`，完成状态是 `completed`，进度可能长时间停在 0，完成后直接到 100；下载走 `GET /v1/videos/{id}/content`。不要传 `n: 0` 或非标准 `size`（网关不校验，但模型会产出别的尺寸，合成时会被裁切）。文本模型不能用于视频，网关会返回 `can't make videos`。`wan3.0-video` 和 `happywan` 都验证可用。图生视频必须用 `input_reference` 字段；`image`、`image_url`、`img_url`、`first_frame_image` 都会被静默忽略，看起来“模型不读图”，实际是字段名错了。

32. **FFmpeg / ffprobe 由 npm 静态包提供**
   `ffmpeg-static` 和 `ffprobe-static` 已加入依赖，不要假设系统 PATH 里有 ffmpeg。Windows 路径分别是 `node_modules/ffmpeg-static/ffmpeg.exe` 和 `node_modules/ffprobe-static/bin/win32/x64/ffprobe.exe`。若以后打包 Electron，需要把这两个二进制从 asar 解包（`asarUnpack`），否则子进程无法执行。合成时统一用 `cwd: job.dir` + 相对文件名，避免 Windows 中文路径和盘符冒号导致 `subtitles`/`concat` 滤镜解析失败。

33. **字幕用 ASS，不用 SRT + force_style**
   `videoModule.js` 动态生成 `captions.ass`，显式写 `PlayResX: 1080 / PlayResY: 1920`，字号和边距按像素控制，中文用 `Microsoft YaHei`。改字幕样式时改 `buildAss()` 的 Style 行；不要把 `FontSize` 当成 SRT 的 force_style 字号来理解。AI 角标是左上角 Label 样式，`aiLabel !== false` 时写入；字号/透明度调整要保持可读。

34. **视频任务只持久化公开字段**
   `job.json` 用 `publicJob()` 写入，会剥掉 `audioPath` / `videoPath` / `taskId`，因此服务重启后只能看到已完成文件和状态，不能从中断点续跑；启动时 `loadJobs()` 会把 running/queued/composing 的任务改成「服务重启，任务已中断」。`saveJob` 已按 jobId 串行写，避免多个轮询回调同时写坏 JSON；不要改回无队列的 `writeFile`。视频文件路由支持 Range，静态文件服务器本身不支持，所以必须走 `/api/video/files/...`。

35. **剧本类 JSON 输出要给足 token，并准备重试**
   `generatePlanFromScript` 的输出是完整分镜 JSON，每个镜头还带较长的 `visualPrompt`，剧本初稿/打磨的输出也可能很长。DeepSeek V4.1 Flash 的 reasoning 也计入 completion tokens；实测只给 4000 时，网关报 `an empty reply ... whole output spent on reasoning`，HTTP 400。现在 `videoModule.callLlm` 支持传入 `maxTokens`，剧本拆分镜固定 `10000`；改小之前先看 `finish_reason` 和 `reasoning_content`，不要先反复改提示词。
   `scriptModule.js` 的初稿给 `16000`、打磨给 `32000`；`extractJson()` 用括号配对扫描而不是 `lastIndexOf('}')`，能处理 JSON 后面还跟解释文字的情况。若模型仍返回截断/非 JSON，`requestJson()` 会自动重试一次（token 上限 ×1.35、温度降低、提示词更严格），并在服务端日志打印 `finish_reason`。前端若看到“生成初稿失败 / 打磨剧本失败：模型返回的 JSON 不完整”，先看服务端这条日志；不要只让用户反复点按钮。

36. **分镜 narration 会直接进 TTS**
   `normalizePlan()` 对每个镜头的 `narration` 调用 `cleanNarration()`，去掉括号里的动作/表情提示，以及句子开头的“店员：”“他：”“旁白：”等说话人标签；提示词也明确要求把对白改写成自然口播。否则 TTS 会把标签念出来。改分镜提示词或 `normalizePlan()` 后，用 `/api/video/plan-from-script` 跑一段带对白的剧本，检查 `narration` 中是否还有冒号标签。

37. **剧本同时写 localStorage 和文档归档**
   `ScriptPanel` 每 500ms 自动把当前标题/正文/主题/类型/时长写入 `cf_scripts_v1`，并同步 `cf_script_current` 给视频页读取；每个项目最多保留 12 个历史版本。上传只接受 `.txt` / `.md`，前端 300KB 上限、正文截取 16000 字；服务端打磨/拆分镜接受 20–16000 字。`saveScriptProjects()` 遇到 localStorage 容量不足时，会先保留当前项目、清掉旧项目的历史版本再重试；不要静默丢掉当前正文。`persistCurrent()` 同时把最新正文归档到 `workspace/documents/scripts/<剧本ID>.md`；历史版本仍只在 localStorage，删除浏览器数据会丢历史，重要剧本先「下载」备份。

38. **文档归档不是自动推送**
   `documentModule.js` 只负责把文字文档写到 `workspace/documents/`，不会执行 git commit/push。文件按稳定 ID 覆盖写入：剧本用剧本 ID，文章和公众号用 `createdAt`，微头条/评论用原始 ID，视频分镜用标题；重复编辑不会产生大量副本。`/api/documents/save` 只接受 `scripts` / `articles` / `wechat` / `micro-posts` / `comments` / `video-plans` 六类白名单和 `.md/.txt/.json/.html/.csv`，ID 会做路径安全处理，不要扩展成任意路径读写。这个目录故意不 gitignore，但只有用户说「提交代码」（按约定 = 提交 + 推送 + PR）时才会上 GitHub；不要把自动归档改成后台自动 push。

39. **角色形象描述会拼进每个镜头，注意别重复**
   `videoModule.withCharacter()` 会把 `character.appearance` 加到 `visualPrompt` 开头；如果提示词里已经出现这段的前 12 个字，就不再重复。改角色注入逻辑时，拿 `/api/video/plan` 带 `characterId` 跑一次，检查每个镜头的 `visualPrompt` 只出现一次形象描述。切换角色后旧分镜不会自动变，必须重新生成分镜；`VideoPanel` 用 `planCharacterId` 保证任务只带生成该分镜时的角色。

40. **角色图只在本机，别提交**
   参考图、角色卡在 `workspace/videos/characters/`，该目录随 `workspace/videos/` 一起 gitignore。`characterModule.js` 的 ID 只允许小写字母/数字/下划线/短横线，图片只允许 png/jpg/jpeg/webp；`/api/characters/file/...` 会拒绝 `..` 和带路径的文件名。重新生成三视图会调用 `wan2.7-image-pro` 三次，属于付费调用，UI 必须保留确认框。当前已接入图生视频：`runJob` 会把 `primaryImage` 压成 720px JPEG，作为 `input_reference` 传给视频模型；旧版“纯文字生成”的说明已过期。改角色主图后，新任务自动生效，旧任务不追溯。

41. **ffmpeg-static 的 exe 可能下载不完整**
   如果合成阶段报 `spawn UNKNOWN`，先检查 `node_modules/ffmpeg-static/ffmpeg.exe` 的大小和能否直接运行。正常 Windows 构建约 80MB；只有几 MB 或 `cmd` 报「拒绝访问」说明下载被截断，不是路径或权限问题。可临时用 npm 的 `@ffmpeg-installer/win32-x64` 里的 `ffmpeg.exe` 替换，或用 `@ffmpeg-installer/ffmpeg` 作为回退；替换后不用改 `videoModule.js`，重启服务即可。不要把二进制提交进仓库。

42. **TTS 只有默认音色，多角色靠 voicePitch**
   网关的 `qwen-audio-3.0-tts-plus` 不支持 `voice` 参数，传 `Cherry` / `Serena` / `Ethan` / `longxiaochun` 都会 400（`[cosyvoice:]Engine error [411]`）；不要在前端加“音色选择”假功能。多角色对话只在 `createJob` 的每个镜头上传 `voicePitch`，范围 0.7–1.3：小满用 1.12、煤球用 0.86，`synthesizeSpeech()` 会先出默认配音，再用 ffmpeg `asetrate + atempo` 变调并保持时长。变调失败会回退原音，不会让任务失败。这是“听起来像两个角色”的临时方案，不是真正的多音色 TTS。

---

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
- 主题封面生成、模板切换、下载；封面同样优先用 AI 写实底图，失败回退本地插画
- 文章配图生成、预览、发布时自动插入
- 文章配图 AI 写实底图：本地 magpie 文生图按场景生成照片感背景，Edge 叠中文标题/摘要；未登录或失败自动回退本地 SVG 插画；画面不加水印或来源角标
- 正文配图按小标题关键词匹配场景（社区医院、租房、通勤、菜场、办公室、做饭、家人、公园、施工、雨天等），上海地标只在正文写到时出现
- 生图请求带 `watermark: false`，关闭百炼自带的「AI生成」角标；配图压暗只为标题可读性
- 头条半自动发布（标题、正文、封面、配图）
- 应用内「确认发布」：用户检查后二次确认，程序才代点平台发布按钮
- 任务栏托盘：双击打开窗口、关闭窗口后台继续运行、右键退出
- 日常微头条：每天 3 个日常生活灵感，一次生成 3 条 100-250 字备选，口语随意，可编辑、复制、换灵感
- 今日生活感悟：普通人口吻，每天自动换一个成长/生活/心态题目并写一条大白话微头条；首日为「解决不了矛盾，就公开矛盾」
- 微头条一键流程：生成 → 查重 → 法律/事实检查 → 填入发布页一次完成，检查不通过会停在编辑区
- 微头条发布前检查：AI 查重（文本特征）+ 法律风险 + 事实风险，AI 不可用时本地规则兜底；不通过则不能填入发布页
- 微头条半自动发布：自动填入头条微头条发布页，应用内二次确认后才提交；支持文章/微头条发布窗口模式隔离
- 评论助手：粘贴头条文章链接或正文，按「大白话、实在话」口吻生成 3 条评论草稿，可编辑、复制；「你问我答」话题页会按评论/点赞热度排序，并可只看提问；可一键填入评论框，填入前做长度/广告词/重复/跑题检查，**只填入、不发送**
- 公众号模块：按账号定位和「我的性格/日常说话」生成男性第一人称、聊家常式选题和 1200-1800 字分段文章（`## 副标题`），生成 900×383 首图和 200×200 分享小图；支持发布前检查、复制排版、复制 Markdown、下载 HTML、下载封面、保存本机草稿
- 公众号发布边界：个人订阅号不能认证，模块不自动群发；只提供「打开公众号后台」入口，标题、正文、封面上传和最终群发由用户手动完成
- AI 视频：输入主题/口吻/镜头数，生成 3-6 个镜头分镜，可逐个修改口播、字幕和画面描述
- AI 视频任务：TTS 配音 + Wan 3.0 逐镜头生成 5 秒竖屏片段，服务端异步轮询，支持进度、取消、试跑 1 个镜头
- AI 视频合成：FFmpeg 统一 1080×1920、拼接片段、烧录 ASS 字幕、混入配音、加「AI 生成 · 非实景画面」角标，输出 MP4
- AI 视频导出：成片和单镜头片段可在页面预览/下载；页面重开时恢复最近后台任务或 24 小时内的成片
- AI 视频边界：不自动发布、不上传平台、不自动重试失败镜头；任务数据和生成物只存在本机
- 剧本工坊：上传 `.txt` / `.md` 剧本，或写主题让 AI 出初稿；支持类型/时长选择、编辑、复制、下载、本机保存
- 剧本打磨：可以针对开头、台词、节奏等写修改建议，AI 按建议继续改；每次打磨前自动存历史版本，可恢复
- 剧本拆分镜：一键把当前剧本拆成 4 个视频镜头并跳到「视频」页，视频页也可以随时「从当前剧本生成分镜」； narration 会清理说话人标签，避免 TTS 念出“店员：”
- 剧本边界：草稿同时存 localStorage 和 `workspace/documents/scripts/`，不上传平台、不自动生成视频；拆分镜和后续视频生成仍按次计费，由用户确认
- 角色库：内置煤球（黑色拉布拉多幼犬、荧光绿项圈）和小满（奶油色金毛幼犬、细红项圈），展示定妆照、缩略图换主参考、编辑形象描述/性格/场景、按新描述生成三视图
- 角色接入视频：视频页可选固定角色，分镜和任务会把形象描述拼进每个镜头，并把角色主图作为 `input_reference` 锁住长相；`characterId` 随任务保存，重开可恢复；参考图只存本机，不提交
- 对话样例：支持双角色一问一答的分镜写法，每个镜头可带 `voicePitch` 变调区分角色；双角色任务可同框（两张参考图），已产出 15 秒样片 `vmxu6x54h40b8`；嘴部由视频模型按提示词生成开合，仍不是逐字口型同步
- 文档归档：上传/生成的剧本、头条文章、公众号文章、微头条、评论草稿、视频分镜自动写入 `workspace/documents/<kind>/`，Markdown 带元数据，随代码提交到 GitHub
- 文档目录故意不 gitignore；视频/音频/图片/任务 JSON/登录态仍忽略，归档接口不做任意路径读写，也不后台自动 push
- 内容智能体（默认首页）：三栏工作台承载每天固定 3 条（记录当地变化 / 本地生活经验 / 今日微头条），按钮依次完成生成、检查、封面配图、活动关联和填入发布页；左侧任务队列、中间执行与确认、右侧产物预览
- 今日角度去重：本机记录用过的角度，自动避开最近发布过的选题；每条未发布或只有失败记录时可单独「换一题」，已发布/待确认的条目保持不变
- 今日流程默认受发布确认约束：填好后显示「确认发布」，只有应用内二次确认才提交，「放弃本次」会关闭发布窗口
- 自动发布开关（默认关闭）：用户手动开启后，今日/定时任务在生成、检查通过、填入发布页后自动点击头条发布；验证码或异常会停下并保留手动确认入口
- 自动发布只影响今日模块；手动文章页、独立微头条页仍需应用内「确认发布」
- 今日定时发布（默认关闭，三条各自 20:00 / 21:00 / 22:00 可调，错过当天补发；需开启自动发布并保持应用窗口打开）
- 手动批量发布：定时关闭时一个按钮发 3 条；已发布/待确认跳过，失败的可在单条卡片上重试
- 单条执行：未开始/失败的任务卡可单独生成/重试，仍要走应用内危险确认
- 执行时间线：记录当天真实的开始、生成、检查、填入、发布、失败和本轮结束事件，持久化到本机
- 正文预览：生成后的标题和正文按当天缓存，刷新/重开仍可查看；换题或跨天失效
- 发布记录：平台、类型、属于哪一条、标题、状态、来源、时间，最近 20 条
- 左侧图标导航：「智能体」内容工作台，「热榜」全网热榜，「灵感」选题灵感，「头条」一个模块集中头条热榜、微头条、评论助手、本地投稿、账号与发布，「公众号」长文与封面，「剧本」初稿/打磨/拆分镜，「角色」定妆照与固定形象，「视频」AI 分镜与成片
- 头条模块：左侧只保留一个「头条」入口，模块内用标签切换五个子页，重新进入会回到上次看的子页
- 仿企业后台的卡片式布局：浅色背景、白色圆角卡片、图标侧栏
- 5 套主题：经典蓝、葡萄紫、薄荷绿、暖阳橙，以及可自由取色的「自定义」，设置内即时切换并持久化
- 头条运营集中管理：头条号登录、发布进度、定时写稿
- 文章页「头条发布」操作分组：发布检查、填入发布页、确认发布

---

## 12. 新会话建议开场

在新电脑开新会话时，可以直接说：

> 项目在 `content-factory-desktop`，当前分支 `master`。这是一个本地 AI 内容工厂，使用本地 magpie 网关，头条号默认半自动发布：自动填标题/正文/封面/配图，用户在应用内点「确认发布」后才代点平台发布；只有用户手动开启「自动发布」开关后，今日一键创作才会自动提交。剧本工坊支持上传/主题初稿、按建议反复打磨，并可一键拆成视频分镜；所有上传/生成的文字文档自动归档到 `workspace/documents/`，该目录不 gitignore，随代码提交到 GitHub。AI 视频模块走「分镜 → Wan 3.0 片段 → TTS → FFmpeg 合成」，只导出不发布；角色库内置煤球和小满，可编辑形象描述、重生成定妆照，并把固定角色接进视频分镜。先读 `HANDOFF.md`、`content-factory-desktop/start.js`、`scriptModule.js`、`documentModule.js`、`characterModule.js` 和 `videoModule.js`。

这样即使聊天记录没有同步，也能快速接上项目上下文。

---

## 13. 维护约定

本文件是跨设备恢复上下文的唯一入口，必须随代码一起维护：

1. **每次功能/代码改动必须同步更新本文件**，至少检查：
   - 第 11 节“当前已完成功能”
   - 第 4 节目录结构、第 5 节 API
   - 启动步骤、依赖、模型、已知坑、安全边界
2. 更新顶部“最后更新”和“当前分支”；功能大改时更新“对应功能提交”。
3. 与代码放在**同一个 commit**，不要等最后再补。纯探索/烟测没有代码改动时，也要把已验证的结论补进对应章节。
4. 不写入 API Key、Cookie、`toutiao-session.json`、`last-publish.png`、测试音频/视频等运行数据。`workspace/documents/` 下的文字文档例外：按用户要求随仓库提交，但提交前检查没有敏感信息。
5. 新电脑拉取仓库后，先读本文件第 2、3、10、12 节再开始开发。