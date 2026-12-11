# 0.25.0 需求：自选页搜索修复 + 收藏定稿并推送发布

本仓：`/home/zhyuan/naming-app`。本地 `main` 为 0.24.0，领先 `origin/main` 4 个提交；部署站 `https://yzh-7.github.io/naming-app/` 当前为 0.21.0（无收藏）。

0.25.0 目标拆成两块：
1. **自选页（`#/compose`）字选择器搜索修复**：当有搜索词时，覆盖全字表 8,105 字（拼音前缀匹配 + 汉字本身精确匹配），让大部分常用汉字搜得到；该覆盖行为与「仅名用字表」开关解耦。
2. **收藏功能定稿 + 推送发布**：本地 main（0.22.0–0.24.0）已有完整收藏实现，需按本需求确认缺口并处理；完成后 `push main` 触发 `.github/workflows/deploy-pages.yml` 自动构建发布到 GitHub Pages。

结论与数据均由可复现命令支撑（见「附录：可复现脚本」）。

---

## 一、自选页搜索修复

### 1.1 根因（文件 / 行号）

全部在 `src/ui/Compose.tsx`：

- **`src/ui/Compose.tsx:70`** —— `const [onlyL0, setOnlyL0] = useState(true);`。`onlyL0` 默认 `true`。
- **`src/ui/Compose.tsx:483–492`** —— 字选择器列表函数：
  ```ts
  function charList(q: string, onlyL0: boolean): string[] {
    const base = onlyL0 ? L0_CHARS : ALL_CHARS;   // 484
    const needle = q.trim().toLowerCase();
    if (!needle) return base;                       // 487 空搜索词：返回整张表
    if (CJK.test(needle)) return base.filter((ch) => ch === needle);  // 488 汉字精确匹配
    return base.filter((ch) =>                       // 489–491 拼音前缀匹配
      readings(ch).some((r) => r.syl.startsWith(needle) || r.mark.toLowerCase().startsWith(needle)),
    );
  }
  ```
  关键：`base` 是二选一。`onlyL0` 为 `true`（默认）时 `base = L0_CHARS`（名用字表，实测 310 字）；**任何有搜索词（汉字或拼音）的分支都在 `base` 内过滤**。因此默认状态下，搜索「文」「平」「林」等字，或搜拼音「wen / ping / lin」，都只在 310 字名用字表里找；这些常用字若不在名用字表，就搜不到。
- **`src/ui/Compose.tsx:295–314`** —— 兜底的手工补字按钮：
  - `295–302`：`CJK.test(q)` 时渲染「使用「X」」单字按钮（`q` 为单个 CJK 字符），把该字直接填入第 N 位；按钮文案在 `300` 行对不在名用字表的情况追加「（不在名用字表）」提示。
  - `303–314`：`q` 为 2 个汉字时渲染「直接使用「X」」整词按钮。
  这两个按钮是**逐个手工**补字的唯一通路——搜索网格（`327` 行 `charList(q, onlyL0)`）搜不到的字，只能靠这里一个字一个字加。这正是用户抱怨「常用字搜不到」的体感来源。

支撑常量定义（`src/ui/Compose.tsx:54`、`src/engine/name.ts:402–404`、`src/engine/data.ts:40–41`）：
- `ALL_CHARS`（`Compose.tsx:54`）= `Object.keys(CHARS)` 全 8,105 字，按用字频次 `gn` 降序。
- `L0_CHARS`（`name.ts:402`）= 名用字表，由 `src/data/whitelist-L0.json` 派生，实测 **310** 字。
- `readings(ch)`（`name.ts:36–40`）取 `CHARS[ch].py` 基音节与带调 `pm`；搜索按**基音节前缀**（`syl.startsWith`）与带调写法（`mark.toLowerCase().startsWith`）双路匹配。
- `src/data/chars.json` 共 **8,105** 字，**全部带拼音**（`py` 非空占比 100%）。

### 1.2 修复语义（开关解耦约定）

现状把「搜索范围」和「展示范围」绑死在 `onlyL0` 一个开关上。修复后约定：

- **有搜索词（`q` 非空）时**：搜索**始终在全字表 8,105 字**上执行（拼音前缀 + 汉字精确）。即「搜得到」不再受「仅名用字表」开关限制——`onlyL0` 关掉不关搜索覆盖。
- **「仅名用字表」开关（`onlyL0`）只管「无搜索词时**（`q` 为空）的默认展示档位**：开 = 展示名用字表 310 字；关 = 展示全字表 8,105 字**（均按 `gn` 频次降序）。
- 搜索命中结果里，对**不在名用字表**的字仍保留现有「（不在名用字表）/ 不在名用字表」提示（`300`、`349`、`392` 行逻辑不动），让用户知道该字字义/常见度可能留白。

落到 `charList` 的实现约定（供实现任务直接执行）：
```ts
function charList(q: string, onlyL0: boolean): string[] {
  const needle = q.trim().toLowerCase();
  // 有搜索词：永远在全字表上搜（拼音前缀 + 汉字精确）——与 onlyL0 解耦
  if (needle) {
    if (CJK.test(needle)) return ALL_CHARS.filter((ch) => ch === needle);
    return ALL_CHARS.filter((ch) =>
      readings(ch).some((r) => r.syl.startsWith(needle) || r.mark.toLowerCase().startsWith(needle)),
    );
  }
  // 无搜索词：onlyL0 决定默认展示档位
  return onlyL0 ? L0_CHARS : ALL_CHARS;
}
```
调用点 `Compose.tsx:315`、`327` 传参不变（仍 `charList(q, onlyL0)`）；`L0_CHARS` 仍被「随机自由组合」（`140` 行）等使用，保留。

顺带：`src/ui/Compose.tsx:483` 行注释「（293 字）」与实际 310 字不符（历史 stale），实现时一并改为「（名用字表）」或实测值。

### 1.3 覆盖率实测数据

复现命令（`/home/zhyuan/naming-app` 下）：
```bash
# 全字表带拼音占比
node -e 'const c=require("./src/data/chars.json");const k=Object.keys(c);console.log("total",k.length,"withPy",k.filter(x=>c[x].py&&c[x].py.length).length)'
# 通用规范汉字表一/二级 与 全字表、名用字表 的覆盖对照
node -e '<见附录 A 脚本>'
```

实测结论（脚本见附录 A）：

| 指标 | 数值 |
|---|---|
| `src/data/chars.json` 总字数 | **8,105**，其中带拼音（`py` 非空）**8,105（100%）** |
| 通用规范汉字表 **一级**（`data/raw/gsc_level_1.txt`） | 3,500 字，**全部**在 chars.json 且带拼音（3,500/3,500） |
| 通用规范汉字表 **二级**（`data/raw/gsc_level_2.txt`） | 3,000 字，**全部**在 chars.json 且带拼音（3,000/3,000） |
| 一/二级常用字合计（一级∪二级） | **6,500** 字，带拼音且可被全字表拼音搜索 **6,500（100%）** |
| 上述 6,500 字中**落在名用字表 L0（310 字）**内 | **305**，占 **4.7%**（一级 239/3,500=6.8%，二级 66/3,000=2.2%） |
| 上述 6,500 字中**不在 L0**（默认 `onlyL0=true` 时搜不到的缺口） | **6,195**，占 **95.3%** |

**结论数字：修复前，默认状态下约 95.3% 的通用规范汉字表一/二级常用字在自选页搜不到；修复后（全字表搜索）100% 可搜到。**

缺口样例（一级常用字、**不在名用字表**、修复前默认搜不到，括号内为用字频次 `gn`）：
文(33898)、晓(22068)、国(19615)、平(17809)、林(17493)、建(17268)、永(14741)、荣(13817)、新(12409)、成(12327)、秀(11281)、生(11024)、世(10592)、忠(9536)、佳(9107)、立(9059)、兰(8957)、兴(8610)、亚(8337)、宝(8200)、利(8165)、家(8104)、福(8025)、娟(7976)、学(7920)、鹏(7550)、振(7475)、少(7464)、元(7461)、正(7254)、大(7036)、民(6683)、安(6453)、昌(6138)、胜(6123)、长(5931)、阳(5664)、贵(5662)、刚(5639)、中(5635)。

这些字都是国民级高频字，但因「名用字表」是按「适合入名」人工筛选的 310 字白名单（非频次表），大量常用字被排除在外——这正是体感 bug。

### 1.4 验收测试点（含 ≥30 样例常用字可搜索清单）

**功能验收**（`src/ui/Compose.tsx`）：
1. 搜索框输入拼音前缀 `wen` → 命中「文」；输入 `ping` → 命中「平」；输入 `lin` → 命中「林」。默认 `onlyL0=true` 不关也能搜到（验证解耦）。
2. 搜索框输入汉字 `文` → 命中「文」（汉字精确路径也走全字表）。
3. 清空搜索词后：`onlyL0=true` 默认列出 310 字名用字表；点「仅名用字表」切到全表 8,105 字，两档均按 `gn` 频次降序。
4. 命中字不在名用字表时，展示「（不在名用字表）」/「不在名用字表」提示（沿用 `300`/`349` 逻辑）。
5. 多音字拼音仍双路匹配（如 `华` `py=["hua","hua","hua"]`，搜 `hua` 命中）。

**≥30 样例常用字可搜索清单**（均为一/二级常用字，带拼音；「修复前默认可搜」列 = 该字是否在名用字表 L0，`否` 即修复前的缺口；修复后**全部 40 字必须可搜到**）：

| 字 | 拼音 | 修复前默认(onlyL0)可搜 | 字 | 拼音 | 修复前默认(onlyL0)可搜 |
|---|---|---|---|---|---|
| 文 | wen | 否 | 丽 | li | 是 |
| 华 | hua | 是 | 云 | yun | 是 |
| 明 | ming | 是 | 英 | ying | 是 |
| 晓 | xiao | 否 | 金 | jin | 是 |
| 玉 | yu | 是 | 军 | jun | 是 |
| 国 | guo | 否 | 永 | yong | 否 |
| 海 | hai | 是 | 荣 | rong | 否 |
| 伟 | wei | 是 | 德 | de | 是 |
| 志 | zhi | 是 | 龙 | long | 是 |
| 红 | hong/gong | 是 | 东 | dong | 是 |
| 平 | ping | 否 | 芳 | fang | 是 |
| 林 | lin | 否 | 新 | xin | 否 |
| 春 | chun | 是 | 成 | cheng | 否 |
| 建 | jian | 否 | 杰 | jie | 是 |
| （补：辉 hui／秀 xiu／俊 jun／生 sheng／子 zi／玲 ling／梅 mei／清 qing／世 shi／艳 yan／光 guang／强 qiang，共 40 字） | | | | | |

回归验收：`npm run test` 与 `npm run build`（含 `verify`、`size-check`）全绿；构建门禁同 0.24.0。

---

## 二、收藏功能定稿 + 推送发布

### 2.1 现状确认（本地 main 0.24.0 vs 部署站 0.21.0）

**本地 main（0.24.0）已有完整收藏**：
- `src/ui/FavPage.tsx`（22 KB，582 行）：收藏页，按来源分档 `生成页 / 自选页 / 未记录`（`FavPage.tsx:24–29`，`favFrom` 筛 `rec.from`），支持搜索（含繁简归一，`FavPage.tsx:105`）、排序、分组、快速筛选、对比、导出 CSV（`131` 行）、撤销、备注分组失焦提交（见 0.22.0 提交 `2c5b232`）。
- `src/store/local.ts`：收藏存 `naming.favorites.v1`（`local.ts:30` `K.fav`），`loadFavorites`（128）/`addFavorite`（147）/`removeFavorite`（152）/`updateFavorite`（153）/`renameGroup`（158）/`FavRecord.from` 记录来源档（`114` 行 `from: gen|compose`），旧 `string[]` 格式自动升级、按 id 去重。
- 撤销快照在 App 侧（`FavPage.tsx:78` 注释：本页只发提示、不发撤销步，名单类改动在 App 记快照）。

**部署站（0.21.0）无收藏**：`git cat-file -e v0.21.0:src/ui/FavPage.tsx` 报错（该文件在 0.21.0 不存在）；`FavPage.tsx` 首次引入是 0.22.0 提交 `2c5b232`。故 0.21.0 无收藏页。

**发布通路**：`push main` 即触发 `.github/workflows/deploy-pages.yml`（`on: push: branches:[main]`），跑 `npm run build`（复用本地同一套门禁 `build:data → verify → tsc → lint → test → vite build → size-check`）并 `deploy-pages` 发布到 `https://yzh-7.github.io/naming-app/`。发布 0.25.0 = 把 0.25.0 提交推上 main 后等 workflow 绿。

### 2.2 缺口：自选页「无出处的组合」不可收藏

`src/ui/Compose.tsx:395–431`：
- 收藏按钮渲染在 `scored &&` 分支（`406–414`）：只有 `scored` 非空才出「收藏/已收藏」按钮。
- `scored` 的取值链（`84–87`）：`source = findCombo(name)`（精确查典籍出处）→ `sourceItem = source ? findItem(source.id)` → `scored = sourceItem ? scoreItem(...)`。**自由组合若典籍里没有「X」这个搭配的出处（`source` 为 null），`scored` 恒为 null**。
- `431` 行显式提示：`!scored && <span>无出处的组合不进收藏（收藏按出处条目定位）</span>`。

即：**自选页里「典籍查无出处」的自由组合（例如「苏文」，"文" 不在名用字表、"苏文" 无典籍句读）无法收藏**——因为收藏按**出处条目 id** 定位，无出处就没有条目可挂。这是 0.22.0–0.24.0 已实现收藏里遗留的最后一块设计限制。

**建议：0.25.0 先「保持现状」（不支持无出处收藏），不做新收藏类型。**

理由：
1. 无出处收藏需要引入一类**新收藏记录**（无 `id`/`book`/`title`，只存 `full` + `name` + `readings` + 可选 `group/note`），并打通 `FavPage` 的「生成页/自选页」来源档、导出 CSV、撤销快照、`favPairs/favLost` 配对逻辑（`FavPage.tsx:71–73`）——改动面横跨 `store/local.ts`（`sanitizeFav`、`FavRecord` 类型）与整个收藏页。
2. 收藏页现逻辑「找不回」的条目走 `favLost`（`FavPage.tsx:73`、69 行注释「收藏里找不回的名字要拼全展示」），本已为「记录与活条目对不上」做了兜底；无出处收藏会**扩大** `favLost` 分支命中范围，需要重新设计其展示与去重。
3. 无出处组合的「分数」本就留白（`scored` 为 null），收藏它等于收藏一个没有打分、没有出处的裸字串，价值密度低；且与 0.25.0「搜索修复」主目标正交。

实现代价（若将来要做）：`store/local.ts` 加一个无 id 记录形态 + `FavRecord` 类型扩字段；`FavPage` 识别该形态并挂进 `favLost`/新档；`Compose.tsx:406–431` 把「无出处」分支也出收藏按钮。估计 1 个独立迭代（0.26.x），不应挤进 0.25.0 搜索修复。

**0.25.0 对这条缺口的处理结论：维持现状，`431` 行提示文案保留；如需，把文案改得更明确（如「无出处组合暂不收藏」）。本需求不新增无出处收藏能力。**

---

## 三、涉及文件汇总

**0.25.0 实现任务改动范围（in-scope for 实现）**：
- `src/ui/Compose.tsx`（核心）：`charList()`（`483–492`）按 1.2 语义重构（搜索恒全字表、开关只管空搜索词展示档）；调用点 `315`/`327` 不变；`483` 行 stale 注释修正。
- 其余收藏/发布逻辑：**不改**（沿用 0.22.0–0.24.0 现实现，发布靠 `deploy-pages.yml`）。

**发布**：`git push origin main`（本地领先 4 提交）→ `.github/workflows/deploy-pages.yml` 自动构建发布到 `yzh-7.github.io/naming-app`，版本从 0.21.0 升到 0.25.0。

---

## 附录 A：可复现脚本（覆盖率实测）

在 `/home/zhyuan/naming-app` 下运行（Node 22）：
```bash
node -e '
const fs=require("fs");
const D="/home/zhyuan/naming-app/";
const c=require(D+"src/data/chars.json");
const wl=require(D+"src/data/whitelist-L0.json");
const L0=new Set(wl);
function parse(f){const o=[];for(const l of fs.readFileSync(D+f,"utf8").split("\n")){const m=l.trim().match(/^(\d+)\s+(.+)$/);if(m)o.push(m[2].trim());}return o;}
const L1=parse("data/raw/gsc_level_1.txt"), L2=parse("data/raw/gsc_level_2.txt");
console.log("chars.json total:",Object.keys(c).length,"withPy:",Object.keys(c).filter(k=>c[k].py&&c[k].py.length).length);
console.log("L0(name-table) count:",L0.size);
console.log("L1 in chars.json:",L1.filter(x=>c[x]).length,"/",L1.length);
console.log("L2 in chars.json:",L2.filter(x=>c[x]).length,"/",L2.length);
const U=new Set([...L1,...L2]);
const uL0=[...U].filter(x=>L0.has(x));
console.log("L1|L2 union:",U.size,"in L0:",uL0.length,"=",(uL0.length/U.size*100).toFixed(1)+"%","gap:",U.size-uL0.length,"=",(100-uL0.length/U.size*100).toFixed(1)+"%");
console.log("L1-in-L0:",L1.filter(x=>L0.has(x)).length,"/",L1.length,"  L2-in-L0:",L2.filter(x=>L0.has(x)).length,"/",L2.length);
'
```
预期输出：
```
chars.json total: 8105  withPy: 8105
L0(name-table) count: 310
L1 in chars.json: 3500 / 3500
L2 in chars.json: 3000 / 3000
L1|L2 union: 6500  in L0: 305 = 4.7%  gap: 6195 = 95.3%
L1-in-L0: 239 / 3500   L2-in-L0: 66 / 3000
```
