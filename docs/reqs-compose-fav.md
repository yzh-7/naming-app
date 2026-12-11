# 0.26.0 需求：无出处组合也能收藏（自选页 #/compose）

本仓：`/home/zhyuan/naming-app`。本地 `main` = `origin/main` = `4e38eca`，`package.json` 版本 0.25.0。
部署站 `https://yzh-7.github.io/naming-app/`（`push main` 触发 `.github/workflows/deploy-pages.yml` 自动发布）。
本文档是 0.25.0 `docs/reqs-0.25.md` §2.2 里「保持现状、预计独立迭代（0.26.x）」那条限制的正式翻案：本迭代打通「无出处自由组合进收藏」。

## 一、动机与现状

### 1.1 现状（0.25.0，行号以 `4e38eca` 为准）

自选页对当前草稿（`src/ui/Compose.tsx:84-87`）：

```ts
const composed = ready ? composeName(sur, name, reading) : null;   // 事实核对：full/name/chars/readings/flags/known/allL0
const source = ready ? findCombo(name) : null;                     // 精确查典籍出处（双名→POOL、单名→SINGLES，name.ts:449-456）
const sourceItem = source ? findItem(source.id) : null;
const scored = sourceItem ? scoreItem(sur, sourceItem, opts, reading) : null;
```

收藏按钮只活在 `scored &&` 分支里（`Compose.tsx:407-415`），无出处时被一行硬提示拦死（`Compose.tsx:432`）：

```tsx
{!scored && <span className="text-meta text-ink-3">无出处的组合不进收藏（收藏按出处条目定位）</span>}
```

即：`findCombo(name)` 查无典籍出处的自由组合（`scored` 恒为 null）**无法收藏**。0.25.0 的设计文档（`docs/reqs-0.25.md:145-160`）明确记录了这个缺口并决定「0.25.0 先保持现状，估计 1 个独立迭代（0.26.x）」——本需求就是那个迭代。

### 1.2 收藏链路现状（行号级）

| 环节 | 位置 | 现状 |
| --- | --- | --- |
| 记录类型 `FavRecord` | `src/store/local.ts:8-19` | `{ id; from?: 'gen' \| 'compose'; note?; group?; ts; name?; book?: Book; title?; line? }` |
| 存储键 | `local.ts:30` | `K.fav = 'naming.favorites.v1'` |
| 快照截断 | `local.ts:25` | `SNAP = { name: 8, title: 30, line: 120 }` |
| 消毒/旧格式升级 | `local.ts:100-125` | `sanitizeFav`：旧 `string[]` → `{id: raw.slice(0,64), ts: index}`；`from` 白名单 `:114`；`book` 白名单 `:121-122`（七本典籍 `?? (r.book==='real'?'real':undefined)`） |
| 去重 | `local.ts:128-140`（load）/ `:147-151`（add） | 按 `id` 去重、`unshift` |
| 快照生成 | `src/App.tsx:32-38` | `favSnap(r: Result, from?) = { name, book, title, line, from }` |
| 回查配对 | `src/App.tsx:183-190` | `favPairs`：`resolveSaved(rec)` → 命中则 `scoreItem(sur, m.item, effective, reading)`，`stale = m.by === 'name'` |
| 回查落空 | `src/App.tsx:197-200` | `favLost`：配不上的记录拼 `sur + rec.name` 展示 |
| 解析 | `src/engine/name.ts:704-717` | `resolveSaved`：先按 `id`（`findItem`，`:396`，查 `ALL_ITEMS` `:344` = POOL+SINGLES+REAL）；查不到按 `name+book+title` 精确、再按 `name` 唯一回退；`by: 'id' \| 'name' \| null` |
| 收藏按钮 | `Compose.tsx:407-415` / `App.tsx:624-635`（compose 页 handler） | handler 对任意 `Result` 通用：`favIds.has(r.id)` → `addFavorite(r.id, favSnap(r,'compose'))` 或 `removeFavorite`，带撤销 Step |
| 收藏页展示 | `src/ui/FavPage.tsx` | `Pair = { rec, r: Result, stale }` `:13`；来源档 `FAV_SOURCE_LABEL = { gen:'生成页', compose:'自选页', none:'未记录' }` `:24-29`；from 筛选 `:108`；性别筛选用重算的 `r.gender.side` `:110`；搜索含 `r.title` `:113`（空串不命中，无碍）；卡片列表 `:281-309`；`favLost` 兜底块 `:311-337`；对比表出处/原句/今译三行 `:544-546` |
| 卡片 | `src/ui/NameCard.tsx` | 出处区 `:331-333` 恒渲染 `<Source r={r}/>`；`Source` 组件 `:140-187`（`real` 档有专属分支 `:142-154`）；成词 chip `:259-274`（`real` 档返回 null `:261`）；读音行 `r.readings.join(' ')` `:328` |
| 分享/复制 | `src/lib/share.ts` | `resultSummary` `:40-43`（已有 `!r.book` → 「自选组合」分支）；`renderShareCard` `:101-104`（`hasSource = book&&title&&line`，空 title/line 走「自选组合」）；`renderListCard` `:251`（**未守门**：逐条打印 `《BOOK_LABEL[r.book]·r.title》 r.line`） |
| CSV 导出 | `src/lib/candidates.ts` | `candidateRow` `:24-43`（`book = BOOK_LABEL[r.book]` `:30`，`altCount` 仅 `real` 守门 `:41`）；`candidateQuality` `:46-59`；`favoritesCsv` `:138-165`（来源列 `自选页` 已有） |
| 导入导出 | `src/store/transfer.ts:26-39, 66-73` | 双向都走 `FavRecord[]` + 同一套 `sanitizeFav`，新字段天然兼容 |

条目 id 命名空间（合成 id 不冲突的依据，`src/engine/data.ts`）：
- 典籍双名 `POOL`：`B<code>_<slug>_<ns>_<3位seq>`（`idOf` `data.ts:116-117`，`data.ts:226`）；
- 单字名 `SINGLES`：`S_B…`（`data.ts:276`）；
- 真实人名档 `REAL`：`RN_<name>`（`data.ts:499`，且 `book:'real'`、`title/line/seg:''`、`lg:-1`，`data.ts:501-512`）。

**没有任何语料 id 以 `c:` 开头** → `c:` 前缀可安全用作「自选合成条目」命名空间。

## 二、方案设计

### 2.1 合成 id：`composeFavId(name) = 'c:' + toSimplified(name)`

- 前缀 `c:`（compose）与三个语料命名空间（`B…` / `S_B…` / `RN_…`）互斥；`sanitizeFav` 的 64 字符截断对 ≤2 字名字无影响。
- **繁简归一、不做拼音归一**。理由：
  - 全名繁简变体（「婷婷」/「婷婷」）今天在全应用范围内已被归一（`composeName` 对姓 `toSimplified`，`name.ts:433`；收藏页搜索繁简归一，`FavPage.tsx:105`）——同一名字繁简两种写法应落到同一条收藏，否则同一名字收藏两次。
  - 拼音归一会把**不同写法的同音名**（「默默」≠「墨墨」）合并成同一个 id，`addFavorite` 按 id 去重会直接丢数据。不可取。
- 姓不进 id：与现有收藏口径一致（收藏按「名」定位，全名展示随当前姓重算——`favPairs` 对生成页收藏也是这么做的）。

### 2.2 `FavRecord` 不新增字段；`Book` 联合加 `'compose'`

- **不加 `readings` 字段**。收藏页的读音行来自回查后的 `r.readings`（`NameCard.tsx:328`），而 `r` 由 `scoreItem(sur, item, effective, reading)` 现算（`App.tsx:183-190`）——读音随当前姓与声调选择在展示时重算，和 0.22.0 起所有收藏条目同一口径。快照里再存一份 `readings` 会引入第二事实源（音韵数据升级后快照与重算打架），没有展示上的必要性：
  - 无出处条目缺的只有 `book/title/line`（展示时置空/守门），不缺读音；
  - 缺的全名由 `sur + rec.name`（`FavRecord.name` 快照，`local.ts:25` 的 8 字上限够 1-2 字名）补。
- 新增 `Book` 值 `'compose'`（合成条目挂在这上面，仿 `real` 档的「无典籍出处」先例）：
  - `src/engine/types.ts:4`：`export type Book = CorpusBook | 'real' | 'compose';`
  - `src/engine/types.ts:212-221` `BOOK_LABEL` 加 `compose: '自选组合'`；
  - `src/engine/types.ts:228` `bookOrdinal`：`b === 'real' || b === 'compose' ? BOOK_ORDER.length : …`（自选条目只出现在收藏页/对比表，永不进生成页候选池，排序语义上排在七本典籍之后即可，与 `real` 同档）。

### 2.3 引擎层（`src/engine/name.ts`）

1. 合成条目构造器（放在 `resolveSaved` 附近，`~:700`）：

```ts
// 无出处自选收藏：合成 id 与快照条目。id 命名空间 c: 与语料（B…/S_B…/RN_…）互斥。
export const composeFavId = (name: string) => `c:${toSimplified(name)}`;

export function composeFavItem(name: string): Named & { famous?: boolean; tier?: string } {
  // 字段形状仿真实人名档（data.ts:501-512）：空出处、lg -1。
  // tier 按 L0 事实给：全 L0 才 'B'（staticDeltas 才会给 +20「名用字表 L0」），否则 'C' 不给分——诚实。
  const allL0 = [...name].every((ch) => !!CHARS[ch]?.l0);
  return {
    id: composeFavId(name),
    name,
    book: 'compose',
    title: '', author: '', line: '', seg: '',
    foot: 0, gap: 0, strict: false, redup: false, lg: -1,
    tier: allL0 ? 'B' : 'C',
  };
}

// 给自选页用：无出处组合也拿到一个可展示的 Result（full/readings/total/gender），收藏按钮与 handler 不动类型
export const composeFavResult = (sur: string, c: Composed, opts: Opts, surReading: number): Result =>
  scoreItem(sur, composeFavItem(c.name), opts, surReading);
```

2. `resolveSaved`（`name.ts:705-717`）最前面加合成 id 分支，**不进语料回查、不进 `favLost`**：

```ts
export type SavedMatch = { item: … | null; by: 'id' | 'name' | 'compose' | null };  // :704 加 'compose'
export function resolveSaved(rec: …) {
  if (rec.id.startsWith('c:')) {
    // 合成条目按快照还原：name 快照缺了才落 favLost（旧数据/损坏记录的唯一兜底路径）
    return rec.name ? { item: composeFavItem(rec.name), by: 'compose' } : { item: null, by: null };
  }
  // …现有 byId / name 回退逻辑不动（:706-716）
}
```

- `stale = m.by === 'name'`（`App.tsx:183-190`）：`by:'compose'` 不标 stale——这是设计内的快照还原，不是「按名字对上的」漂移。
3. `scoreItem` 成词口径守门（`name.ts:371`）：`if (it.book !== 'real')` → `if (it.book !== 'real' && it.book !== 'compose')`。否则自选条目会吃 `wordBonus('none') = -6`（「未见成词依据」），但自选组合根本没有「原句取词」这件事，成词加减分对它不适用（同 `real` 档，见 `name.ts:369-370` 注释口径）。

自选条目的分数构成（诚实口径）：静态项（L0 +20 仅当全 L0；跨字取词不适用，gap=0）＋ 音韵项（声调起伏/双声叠韵等，`phonetics`）＋ 性别项（随 `opts.gender`）＋ 独特度（`uniqueness`）；**无**成词项、**无**原句名句项、**无**真实用名项（rn 缺失）。分数合计仍只用于排序、不构成对名字优劣的评价（`NameCard.tsx:298` 既有口径不变）。

### 2.4 App 层：handler 零改动

`src/App.tsx:624-635` 的 compose `onFav` 对任意 `Result` 是通用的（`favIds.has(r.id)` → `addFavorite(r.id, favSnap(r,'compose'))`）。`favSnap`（`:32-38`）拷 `name/book/title/line`，合成 `Result` 的 `book:'compose'`、`title/line:''` 原样进快照，`sanitizeFav` 白名单放行（§2.5）。**App.tsx 本迭代不改代码**（仅测试）。

### 2.5 `src/store/local.ts`

- `:121-122` `book` 白名单加一档：
  ```ts
  const book = BOOK_ORDER.find((b) => b === r.book) ?? (r.book === 'real' ? 'real' : r.book === 'compose' ? 'compose' : undefined);
  ```
- 其余不动：`c:` id 走 `rec.id.slice(0, 64)`（`:100-125` 现有路径）；旧 `string[]` 升级、按 id 去重、`from:'compose'` 白名单（`:114`）全部复用。
- `FavRecord` 类型（`:8-19`）不动——`book?: Book` 已含新值。

### 2.6 `src/ui/Compose.tsx`

- `:84-87` 派生区加一行（`composed && !scored` 时）：
  ```ts
  const composeFav = composed && !scored ? composeFavResult(sur, composed, opts, reading) : null;
  const favTarget = scored ?? composeFav;   // ready 时恒为 Result；!scored ⇔ 无出处（sourceItem 对语料 id 必命中）
  ```
- `:407-415` 收藏按钮从 `scored &&` 改为 `favTarget &&`（`ready` 即渲染），`onFav(favTarget)`、`fav.has(favTarget.id)`、`favTarget.id`；
- `:432` 删除硬拦提示行 `<span>无出处的组合不进收藏…</span>`；
- `:401-403`「{BOOK_COUNT} 本典籍里没有…」事实核对提示**保留**（它解释的是「无出处」，不是「不可收藏」）；
- `:418`/`:426` 分享/复制回退（`scored ?? { full, name, readings }`，`ShareName` 形状）不动；
- 随机区（`:437-459`）与搭配区（`:461-479`）只是把名字填回草稿，收藏仍走草稿行动作区，无新增按钮。

### 2.7 `src/ui/NameCard.tsx`

- `sourceLabel` `:60-64` 加分支：
  ```ts
  if (r.book === 'compose') return '自选组合 · 典籍未见此搭配（无原句可引）';
  ```
- `Source` 组件 `:140` 起、`real` 分支之后加 `compose` 分支（空 `line` 会走进 `at<0` 兜底分支渲染出 `取词段「」` 空壳，必须显式守门）：
  ```tsx
  if (r.book === 'compose') {
    return (
      <div>
        <p className="font-serif text-glyph leading-6 text-ink-2">自选组合 · {r.name}</p>
        <p className="mt-2 border-l-2 border-line pl-2 text-body leading-6 text-ink-2">
          这条在自选页收藏。{BOOK_COUNT} 本典籍里没有「{r.name}」这个搭配的原句，无出处可引；用字与读音仍按其他标签看。
        </p>
      </div>
    );
  }
  ```
  （`BOOK_COUNT` 需从 `engine/types` 导入。）
- `evChip` `:261`：`if (r.book === 'real' || r.book === 'compose') return null;`（成词标签对无原句条目不适用，同 `real` 档）。
- `useChip`（`:277-285`）依赖 `r.rn`，自选条目无 `rn` → 自动不渲染，不动。

### 2.8 `src/ui/FavPage.tsx`

- 来源档/筛选/搜索（`:24-29`、`:108-113`）不用动——`自选页` 档与 `from:'compose'` 在 0.22.0 已就位；自选条目 `rec.from` 由 App handler 写死 `'compose'`。
- 对比表 `:544-546` 三行守门（`p.r.book === 'compose'` 时）：
  - 出处行：`自选组合（无典籍出处）`（替代 `《BOOK_LABEL[p.r.book]·p.r.title》`）；
  - 原句行：`—`；今译行：`—`。
- 其余（列表 `:281-309`、`favLost` `:311-337`）对合成条目零改动：合成 id 永远能按快照还原（§2.3），`favLost` 命中面**不扩大**——这正是 0.25.0 顾虑 #2（「无出处收藏会扩大 favLost 分支命中范围」）的化解方式。

### 2.9 `src/lib/share.ts` 与 `src/lib/candidates.ts`

- `share.ts:43`：`!r.book` 改 `!r.book || r.book === 'compose'`——合成条目 `book` 为真值 `'compose'`，现有 `!r.book` 分支不会命中，「{BOOK_COUNT} 本典籍中未见此搭配（自选组合）」一行会静默丢失；
- `share.ts:251`（`renderListCard`）：`《${BOOK_LABEL[r.book]}·${r.title}》 ${r.line}` 加守门，`r.book === 'compose'` 时打印 `自选组合（无典籍出处）`；
- `share.ts:101-104`（`renderShareCard`）：空 `title/line` 已自然走「自选组合」分支，**不动**；
- `candidates.ts:41`：`altCount: r.book === 'real' || r.book === 'compose' ? '' : …`（无出处条目没有「另有出处」）；
- `candidates.ts:46-59` `candidateQuality`：`book === 'real' || 'compose'` 时 `word` 列写 `不适用（无典籍原句）` 而非 `未见依据`（顺手修掉 `real` 档既有的同款误导，一行改动；若求最小改动面可只守 `compose`，实现时二选一并写进 commit message）。

### 2.10 导入导出（`src/store/transfer.ts`）

零改动。导出侧 `buildState`（`:26/:39`）整包 `FavRecord[]`（含 `book:'compose'`、`c:` id）；导入侧 `parseState`（`:66-73`）逐条过同一个 `sanitizeFav`（§2.5 白名单放行后），按 id 去重、限量不变。旧版导出的 JSON（无 `c:` 记录）导入新版、新版导出导入旧版（`compose` book 被旧版白名单丢弃 → 条目退化为「名字＋未记录出处」的普通收藏，`id` 仍在、不丢记录），双向兼容。

### 2.11 逐文件改动清单

| 文件 | 行级落点 | 改动 |
| --- | --- | --- |
| `src/engine/types.ts` | `:4`、`:212-221`、`:228` | `Book` 加 `'compose'`；`BOOK_LABEL.compose = '自选组合'`；`bookOrdinal` 与 `'real'` 同档 |
| `src/engine/name.ts` | 新增于 `:700` 附近；改 `:371`、`:704-717` | `composeFavId` / `composeFavItem` / `composeFavResult`；`resolveSaved` 加 `c:` 分支（`by:'compose'`）；成词守门扩到 `compose` |
| `src/store/local.ts` | `:121-122` | `book` 白名单加 `'compose'` |
| `src/ui/Compose.tsx` | `:84-87`、`:407-415`、`:432` | `composeFav`/`favTarget` 派生；按钮恒渲染（`ready` 时）；删硬拦 span |
| `src/ui/NameCard.tsx` | `:60-64`、`:140` 后、`:261` | `sourceLabel`/`Source`/`evChip` 三处 `compose` 分支 |
| `src/ui/FavPage.tsx` | `:544-546` | 对比表出处/原句/今译三行 `compose` 守门 |
| `src/lib/share.ts` | `:43`、`:251` | 无出处文案条件补 `compose`；列表卡出处行守门 |
| `src/lib/candidates.ts` | `:41`、`:46-59` | `altCount`、`word` 列守门 |
| `src/App.tsx` | — | **零改动**（handler 对 `Result` 通用） |
| `src/store/transfer.ts` | — | **零改动**（同走 `sanitizeFav`） |
| `package.json` | `version` | `0.25.0 → 0.26.0`（发布前） |

## 三、取舍说明（对 0.25.0「不可收藏」限制的翻案理由）

1. **0.25.0 是「推迟」不是「否决」**：`docs/reqs-0.25.md:145-160` 明确写了「实现代价…估计 1 个独立迭代（0.26.x），不应挤进 0.25.0 搜索修复」。本需求即该独立迭代，且改动面比 0.25.0 预估的小——`自选页` 来源档、撤销、CSV、导入导出机制 0.22.0–0.24.0 已铺好，只需补「合成条目」这一类数据形态。
2. **`favLost` 不扩大**（0.25.0 顾虑 #2）：`c:` 条目走快照还原分支（§2.3），不进语料回查、不进 `favLost`；只有快照 `name` 都缺的损坏记录才落 `favLost`——与现有兜底完全同构，展示面不变。
3. **分数留白的顾虑（#3）部分成立、部分消解**：无出处条目确实没有「原句取词」类加减分，但音韵/性别/独特度/L0 事实分仍可重算且全部可解释（§2.3），卡片上的分数口径注释（「不构成对名字优劣的评价」）不变；成词/名句/真实用名三项对无出处条目**显式不适用**而非「未见依据」，不拿缺失当负分。
4. **拼音 id 被否决**：见 §2.1——同音异写合并会触发按 id 去重丢数据。
5. **`readings` 快照字段被否决**：见 §2.2——展示侧现算，与全部既有收藏同口径；避免双事实源。

## 四、验收测试点

### 4.1 单元（vitest，扩既有文件）

1. `src/engine/name.test.ts`：
   - `composeFavId`：繁简归一（`composeFavId('婷婷') === composeFavId('婷婷')`）；`c:` 前缀不撞语料 id（对 `POOL`/`SINGLES`/`REAL` 抽样断言）；
   - `composeFavItem`：全 L0 名 `tier:'B'`、含非 L0 字 `tier:'C'`；`book:'compose'`、空出处字段、`lg:-1`；
   - `composeFavResult`：`full`/`readings` 与 `composeName` 一致；`total` 无「未见成词依据 -6」、L0 字名有 +20、非 L0 字名无 +20；
   - `resolveSaved`：`c:` id 有 `name` → `{item, by:'compose'}`；无 `name` → `{item:null, by:null}`；**语料 id 路径回归**（`by:'id'`/`by:'name'` 行为不变）。
2. `src/store/local.test.ts`：`sanitizeFav` 接受 `book:'compose'` + `c:` id（字段原样保留、旧格式升级回归）；`addFavorite` 同 `c:` id 幂等去重。
3. `src/store/transfer.test.ts`：含 `c:` 收藏的 `buildState` → `parseState` 往返，`book`/`from`/`id` 不丢。
4. `src/ui/Compose.test.tsx`：无出处草稿渲染收藏按钮（非提示 span）、点击回调收到 `book:'compose'`、id 前缀 `c:`；有出处草稿按钮行为回归；`ready` 前不渲染。
5. `src/ui/NameCard.test.tsx`：`book:'compose'` 时 `Source` 文案分支、无成词 chip。
6. `src/App.test.tsx`：`favPairs` 含 `c:` 记录且 `stale === false`；`favLost` 不含可还原的 `c:` 记录；compose 页收藏 → 撤销（`afterFav` Step）回归。

### 4.2 E2E（新增 `tests/e2e/compose-fav.spec.ts`）

7. 无出处组合：自选页填一个典籍查无搭配的 1/2 字名（用例内先断言 `findCombo(name) === null` 口径，如「文安」——「文」不在 L0）→ 收藏按钮出现 → 点「收藏」→ 切到 `#/fav`，`自选页` 档下见 `姓+名` 全名与读音行，出处区为「自选组合」文案 → 点「取消收藏」→ 条目消失、可再收藏。
8. 有出处组合回归：填一个 `findCombo` 命中的名字 → 收藏 → `#/fav` 条目仍显示 `《书·篇》` 出处（行为与 0.25.0 一致，无漂移）。
9. 导出/导入：含无出处收藏时「导出」JSON/CSV → CSV 该行走 `book=自选组合`、`收藏来源=自选页`；JSON 重新导入后条目仍在且可回查。
10. `a11y.spec.ts`（既有）需继续绿：新按钮/文案的对比度与 44px 触控目标（`btn` 类已满足，跑一遍确认）。

### 4.3 全量门禁与发布

11. `npm run check` 全绿，即：
    - `npm run build` 八关：`format:check → build:data → verify → tsc --noEmit → lint → test:coverage → vite build → size-check`（size-check 关注新增代码的体积余量）；
    - `npx playwright test`（`tests/e2e/*`，含新增 compose-fav 用例）；
    - `node scripts/design-audit.mjs`（收藏页新 `Source` 文案在各视口/深浅色下无横向溢出、对比度达标）。
12. 发布：`package.json` 版本 `0.25.0 → 0.26.0`（连同 lockfile 根版本，见 `4e38eca` 的漂移修正先例）→ `git push origin main` → `.github/workflows/deploy-pages.yml` 自动构建发布到 `yzh-7.github.io/naming-app`；workflow 绿后线上为 0.26.0。

## 五、风险与回归面

- `resolveSaved` 的 `c:` 分支必须放在函数**最前**（早于 `findItem`/名字回退），否则 `name+book+title` 回退可能把同名的语料条目误配给自选条目（同名语料条目存在时 `by:'name'` 会「找回」一个带出处的条目，与「无出处」语义矛盾）。
- `staticDeltas` 的 +20 与 `redup +3` 依赖合成条目的 `tier`/`redup` 字段诚实（§2.3 构造器已按 L0 事实给 tier；自选叠字如「婷婷」不享受「典籍叠字 +3」——那是语料事实，不送）。
- `verify.mjs`（构建期数据门禁）不感知运行时的 `c:` id，无需改动；`build-data.mjs:831` 的 tier 全 B 自检同理不受影响（`compose` 是 `Book` 值不是条目 tier）。
- 旧版导入新版 / 新版导入旧版的兼容性见 §2.10：旧版白名单会丢弃 `book:'compose'`，条目保留但退化为无出处字段，无数据丢失。
