# 开发指南（CONTRIBUTING）

面向改代码与维护的人。用户文档在 `docs/user/`，实现口径在 `DESIGN.md`，仓库结构在 `docs/dev/05-代码结构.md`。

## 环境

- Node.js 22.19 或更高（`.nvmrc` 与 `package.json` 的 `engines` 约束；CI 覆盖 22 与 24）。
- 端到端与设计体检需要 Chromium，首次执行 `npx playwright install chromium`。

## 常用命令

| 命令 | 说明 |
|---|---|
| `npm install` | 装依赖 |
| `npm run build:data` | 把 `data/raw/` 固化为 `src/data/*.json` |
| `npm run verify` | 数据门禁：输入指纹、白名单账目、出处自洽、今译覆盖率与质量 |
| `npm run dev` | 生成数据后启动 Vite 开发服务器 |
| `npm test` | Vitest 单元与组件测试，不带覆盖率，日常开发用这条 |
| `npm run test:coverage` | 同一批用例带覆盖率并按阈值判定；`npm run build` 走的是这一条 |
| `npm run test:e2e` | Playwright 端到端＋axe 可访问性扫描；需先 `npm run build` |
| `npm run audit:design` | 设计体检；需先 `npm run build` |
| `npm run build` | 完整门禁链（下节），任何一环失败即构建失败 |
| `npm run build:single` / `npm run single` | 单文件构建（`SINGLE=1`）到 `dist-single/`，不发布，只用于体积核对 |
| `npm run serve` | 用 `python3 -m http.server` 静态伺服 `dist/`，端口 5178 |
| `npm run typecheck` / `lint` / `format` / `format:check` | 类型检查、ESLint、写 prettier 形态、只判定不改的形态检查（`build` 第一环） |
| `npm run check` | `build`＋`test:e2e`＋`audit:design` 连跑，交代码前执行 |

## `npm run build` 的八道关卡

```
format:check → build:data → verify → tsc --noEmit → eslint . → vitest run --coverage → vite build → size-check
```

各关把什么：

| 关卡 | 断言 |
|---|---|
| `prettier --check .` | 代码、脚本、CSS 与配置已是 prettier 形态。Markdown 文档、`data/raw/`、`src/data/*.json` 等不参与（`.prettierignore`） |
| `verify.mjs` | 原始数据指纹；白名单账目（`L0_size = L0_seed + L0_added`）；候选出处自洽；单字名覆盖；今译覆盖率（唯一原句数＝释义条数、一句一译）；今译四条质量口径（不许照抄原句、一律简体、不许重复、句末标点收尾）；候选编号前缀碰撞对账。种子版与扩表版走不同断言分支 |
| `tsc --noEmit` | `strict`＋`noUncheckedIndexedAccess`＋`noUnusedLocals`。不允许新增 `!`、`as`、`@ts-ignore`；判空必须走已有兜底分支，不改变判定 |
| `eslint .` | 覆盖 `src/`、`scripts/`、`tests/` 与 `public/sw.js`（按 Service Worker 全局）；不检查 `dist/`、`dist-single/` |
| `vitest run --coverage` | 覆盖率阈值：行 91%／语句 90%／函数 90%／分支 83%，任一条低于即失败。分母只算 `src/` 自撰可执行代码：`src/data/`、测试文件、`src/styles.css` 与 `scripts/`（被 spawn 的子进程，由 `tests/gates/` 从行为上测）不计 |
| `size-check.mjs` | 两条判定都按 gzip 计、都进退出码：非 HTML 资源合计 ≤ 448 KiB；HTML 按产物形态取预算（站点页面壳 400 KiB、单文件产物 512 KiB） |

CI 还有一条不在 `build` 里：`npm audit --audit-level=high`，只拦 high 与 critical。

## 数据纪律

- `data/raw/` 是唯一数据源；`src/data/` 全部是构建产物，不要手工编辑。
- 改动 `data/raw/` 任何文件后必须同步指纹并重跑构建：

  ```bash
  cd data/raw
  ls | grep -v -e SHA256SUMS -e LICENSES.md -e licenses -e l0-verdicts.txt | xargs sha256sum > SHA256SUMS
  npm run build
  ```

- **扩充名用字白名单**：`node scripts/l0-unlock.mjs` 生成待审表（`docs/internal/l0-待判表.md` 是同一份数据的文本形态）→ 人工逐字判定写进 `data/raw/l0-verdicts.txt` → `npm run build`。扩表后门禁切换为下界断言：已有候选不允许消失。
- **增加或替换典籍**需同时改五处：`data/raw/` 语料与 `SHA256SUMS`、`build-data.mjs` 的取词参数、`types.ts` 的 `BOOK_ORDER`、`verify.mjs` 的规模与出处断言、界面文案里的典籍计数。
- 不引入任何他人的现代译文（古典诗文属公共领域，许可风险在现代整理本的注释与译文上）。

## 测试

三层＋门禁自测：

| 层 | 命令 | 说明 |
|---|---|---|
| 单元与组件 | `npm test` | 取词口径、打分、音韵、谐音、字形、筛选、持久化、URL 编解码、CSV 转义、Service Worker、各屏组件 |
| 端到端 | `npm run test:e2e` | 本机跑 Chromium＋Firefox 两档；CI 三档（含 WebKit）一起拦发布。含 axe（WCAG 2 A/AA）与触控目标尺寸 |
| 设计体检 | `npm run audit:design` | 多视口 × 深浅主题 × 页面组合，查横向溢出、触控目标、对比度、页头遮挡。五条硬违规之一出现即退出码 1 |
| 门禁自身 | `tests/gates/` | 测 `verify.mjs` 与 `size-check.mjs` 的失败路径（改坏数据/口径要用例变红），随 `npm test` 跑 |

用例数与覆盖率数字以当前一次 `npm run check` 的输出为准，不写进文档。

## CI 与部署

| 工作流 | 说明 |
|---|---|
| `.github/workflows/ci.yml` | 构建矩阵（Node 22／24，含单文件构建与体积检查）、e2e＋axe 三档、设计体检。同一分支并发运行只保留最新一次；单 job 20 分钟超时；权限只给 `contents: read` |
| `.github/workflows/deploy-pages.yml` | 推 `main` 即构建并发布到 GitHub Pages |
| `.github/dependabot.yml` | 每周六 09:00（Asia/Shanghai）开 PR：npm 只提 minor／patch，major 留给人工；开放 PR 上限 5 |

新仓库首次配置 Pages：Settings → Pages → Build and deployment，Source 选 GitHub Actions（免费账户只能从公开仓库发布）。

## 版本规则

| 情形 | 版本号 |
|---|---|
| 语料口径变（`corpus_sha` 变） | 升 minor |
| 新增用户可见功能或改变输入口径 | 升 minor |
| 只修缺陷、收紧门禁或补许可与类型强度，但产物字节变 | 升 patch |
| 只动测试、门禁配置与文档，产物逐字节不变 | 不升，记在 CHANGELOG 对应版本下的 `Dev`／`Docs` 节 |

升版本时四件事一起做：改 `package.json` 的 `version`；在 `CHANGELOG.md` 顶部加条目；在该提交打注释标签 `vX.Y.Z`（锚点＝`version` 第一次取该值的提交）；推送后核对 CI 与 Deploy 两个 run 的结论。

## 代码风格

- 单引号、保留分号、行宽 120、尾逗号、箭头参数必带括号（`.prettierrc.json`）；改完代码先跑 `npm run format` 再提交（`format:check` 是 `build` 第一环）。
- 深色主题不用 `dark:` 前缀，由 `.dark` 覆盖 CSS 变量，组件只引用语义化令牌（`src/styles.css`）。
- 三条不可信输入路径（本机存储、导入 JSON、链接参数）共用 `store/local.ts` 与 `engine/types.ts` 里的一份收敛规则；新增筛选条件时按 `docs/dev/05-代码结构.md` 的对照表逐处补齐。
