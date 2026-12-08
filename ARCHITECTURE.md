# 架构与仓库导览

一个离线运行的中文取名应用：从七种典籍原句里取词，每个名字给出出处、今译、读音、笔画与字形账目；可收藏、分组、对比、导出；完全无网络、无追踪，可装到手机（PWA）或打成单文件。

## 功能一览

| 功能 | 说明 | 入口 |
|---|---|---|
| 生成 | 填姓（可复姓、多音姓可选读音），出一页候选卡；换一批、分页不重不漏 | 生成页 |
| 组字 | 自己挑两字，引擎反查典籍原句与今译；查不到出处也给字形账目 | 组字页 |
| 卡片 | 读音声调、出处原句与今译、字义、笔画与部首、用字常见度、多音提示、性别倾向、旗标（同形／谐音／字序反转／拗口／生僻）、分数合计 | 每张候选卡 |
| 筛选 | 性别档、单双名、来源（典籍／真名／全部）、七种典籍、只看叠字、笔画上限、用字常见度上下限、指定字与禁用字、篇名、搜索、五档排序（分数／笔画／常见度／按书／独特度） | 高级筛选 |
| 独特度 | 每个名字一个 0–100 分（用字少常见越高）；打分加「独特度」项；「独特度」排序档；常见度上限筛选 | 引擎 + 筛选 |
| 收藏 | 本机存储（localStorage）；备注、分组（可改名可解散）、最多 3 条对比、按分数／笔画／常见度排序、按来源与性别档过滤、误操作撤销 | 收藏页 |
| 拉黑 | 一条被拉黑后生成页当场消失，可撤销 | 卡片按钮 |
| 分享 | 可分享链接（URL 编解码整个视图状态）、复制信息、画分享卡（Canvas＋本地二维码） | 卡片按钮 |
| 导出导入 | 候选全量 CSV／JSON（不只是当前一页）、收藏 CSV 按当前视图导出、导入覆盖或合并 | 收藏页 |
| 繁体输入 | 姓／搜索／篇名／指定字／禁用字打繁体也认，按一张简繁对照表归一 | 全部输入框 |
| 离线 | Service Worker 首访后同源 GET 走缓存；新版本就绪顶部提示 | PWA |

## 架构

三层加一套门禁，数据单向流动：

```
data/raw（语料与表，唯一真源）
   │  node scripts/build-data.mjs
   ▼
src/data/*.json（14 个进包产物：候选、单字、真名、字表、今译、meta…）
   │  构建期被门禁重算核对
   ▼
verify.mjs（数据门禁）＋ size-check.mjs（体积门禁）
   │
   ▼
src/engine（纯函数引擎）→ src/App ＋ src/ui（React 视图）→ localStorage／Service Worker
```

要点：

- **运行期零网络**。全部数据打包进应用（产物 gzip 约 430 KB，预算 458,752 B）。繁简归一、拼音（带调推导）、二维码都在本地，不联网。
- **引擎是纯函数**。`plan(姓, 选项, 批号, 读音)` → 候选结果，`scoreItem` 给分，`uniqueness`、`shapeTags`、`readings` 各司其职；无副作用，可整层单测。
- **判据进门禁，不靠自觉**。名句层（famous，语料相邻词频 90 分位，构建时 T=4）、同音去重（1660→1461，首读音分组留 1 条）、今译覆盖、独特度公式，都由 `verify.mjs` 从 `data/raw` **独立重算**（不读回产物自己跟自己比），两处不一致判红。
- **收藏存快照**。收藏条目除 id 外存一份出处快照：语料更新后 id 尾号可能指向别的名，靠快照找回。
- **单实例 PWA**。缓存名按构建产物算，版本来自 `package.json`，页脚、meta、SW 注册三处同源注入。

## 仓库结构

```
naming-app/
├─ src/
│  ├─ engine/   纯函数引擎：name（打分/筛选/谐音/独特度）、data（加载产物）、
│  │            tone（带调推导）、simplified（繁简归一）、types（契约类型）
│  ├─ ui/       React 组件：NameCard（卡片）、Controls（筛选）、Compose（组字）、
│  │            FavPage（收藏页）、TopNav、ThemeControl、ErrorBoundary
│  ├─ store/    local（收藏/拉黑/设置持久化）、transfer（导入导出与 URL 编解码）
│  ├─ lib/      share（下载/复制/分享卡/二维码）、candidates（候选全量导出）、pwa（离线与更新提示）
│  ├─ data/     构建产物（.gitignore 不入库，build 时生成）
│  ├─ App.tsx   根组件与全部视图状态（生成/组字/收藏三 tab）
│  └─ main.tsx  入口
├─ data/raw/    语料与表（唯一真源）：七种典籍 json、真实人名、line_gloss.tsv（今译 2,053 句）、
│               t2s-simplified.tsv（繁简 1,103 对）、GSC/unihan（笔画与部首）、jieba（词频）、
│               SHA256SUMS（指纹）与 LICENSES.md（许可声明）
├─ scripts/     build-data.mjs（构建产物）、verify.mjs（数据门禁 4a–4l）、size-check.mjs、
│               design-audit.mjs（设计体检）、screenshots.mjs、measure-*（口径调研脚本）
├─ tests/       e2e（Playwright 8 个 spec）、gates/（门禁自身的失败路径测试）
├─ docs/        user-guide/（11 篇用户文档）、gloss-*（今译过程档案）、name-sources-audit.md
├─ DESIGN.md    口径与决策记录（取词、性别、体积、版本与缓存）
├─ CHANGELOG.md 版本历史（只增不改）
├─ ANDROID.md   安卓分发说明
└─ public/      sw.js（离线壳）、manifest、sitemap、robots、图标
```

关键数字（当前语料）：候选池双名 1,461、单字名 226、成词层 463、真名档 5,159、进包今译 2,053 句、名用字白名单 2,904 字、繁简对照 1,103 对。这些数由 `meta.json` 与文档对账（verify 4l），改语料要同步改文档。

## 门禁体系

| 门禁 | 命令 | 拦什么 |
|---|---|---|
| 八关 build | `npm run build` | prettier → build:data → verify → tsc → eslint → 覆盖率 → vite → 体积 |
| 数据门禁 | `node scripts/verify.mjs` | 4a–4l：产物形状、同音唯一、名句层、今译覆盖、逐条比对、文档数字对账等 |
| 体积门禁 | `node scripts/size-check.mjs` | 站点 gzip 合计 ≤ 448 KiB（预算 458,752 B 含 CI 口径差） |
| 设计体检 | `npm run audit:design` | 46 组设计断言 |
| 端到端 | `npm run test:e2e` | Playwright 三档浏览器；CI 拦发布 |
| 门禁自测 | `tests/gates/` | 故意改坏生产代码，验证门禁真的会红 |

## 常用命令

```sh
npm run dev        # 本地开发（先 build:data 再 vite）
npm run build      # 八关全链
npm run check      # 八关 + e2e + 设计体检（发布前全量）
npm run build:single  # 单文件版（安卓/离线分发用）
```

## 文档索引

- `DESIGN.md`：口径与决策（取词起点、性别三档、体积预算、版本与缓存），与本文不一致以 DESIGN 为准。
- `docs/user-guide/`：面向使用者的 11 篇。
- `CHANGELOG.md`：版本记录与版本索引。
- `data/raw/LICENSES.md`：语料许可声明（门禁 4l 对账其中数字）。
- `docs/gloss-gaps.md`：今译缺口表（现在是空表；扩语料带进没译文的句子会自动重新列出）。
