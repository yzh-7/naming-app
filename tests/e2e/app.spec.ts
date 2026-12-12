import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('首页可加载，填姓后有候选卡片', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /取名 · 典籍取词/ })).toBeVisible();
  await page.getByLabel('姓（可复姓）').fill('苏');
  await expect(page.locator('article').first()).toBeVisible();
});

test('收藏一个名字后能在收藏页搜到', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  const card = page.locator('article').first();
  await card.getByRole('button', { name: '收藏' }).click();
  await expect(card.getByRole('button', { name: '已收藏' })).toBeVisible();
  await page.getByRole('link', { name: /收藏 1/ }).click();
  // 收藏记下它是从生成页存下来的，收藏页每张卡上面写着来源与当时所属的性别档
  await expect(page.getByText(/^来自生成页 · /)).not.toHaveCount(0);
  await expect(page.getByRole('button', { name: '生成页' })).toBeVisible();
  await expect(page.getByLabel('搜索收藏')).toBeVisible();
  await page.getByLabel('搜索收藏').fill('zzz-不存在');
  await expect(page.getByText(/没有符合搜索/)).toBeVisible();
});

test('页头昼夜三档：切深色后 html 出现 dark，切浅色后去掉，自选页也有', async ({ page }) => {
  await page.goto('/');
  const group = page.getByRole('group', { name: '昼夜主题' });
  await expect(group).toBeVisible();
  await group.getByRole('button', { name: '深色主题' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await group.getByRole('button', { name: '浅色主题' }).click();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.goto('/#/compose');
  await expect(page.getByRole('group', { name: '昼夜主题' })).toBeVisible();
});

test('自选页：选字后给出出处与今译，无出处的组合明说没有', async ({ page }) => {
  await page.goto('/#/compose');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await page.getByLabel('选择第 1 字').click();
  await page.getByLabel('第 1 字搜索').fill('子');
  await page.locator('div.flex.max-h-56 button').first().click();
  await page.getByLabel('选择第 2 字').click();
  await page.getByLabel('第 2 字搜索').fill('归');
  await page.locator('div.flex.max-h-56 button').first().click();
  await expect(page.getByRole('heading', { name: '苏子归' })).toBeVisible();
  await expect(page.getByText(/江有汜，之子归/)).toBeVisible();
  await expect(page.getByText(/今译/)).toBeVisible();
  await expect(page.getByRole('button', { name: '收藏' })).toBeVisible();

  // 换一个典籍里没有的搭配
  await page.getByLabel('选择第 1 字').click();
  await page.getByLabel('第 1 字搜索').fill('龙凤');
  await page.getByRole('button', { name: '直接使用「龙凤」' }).click();
  await expect(page.getByText(/没有「龙凤」这个搭配的出处/)).toBeVisible();
  // 0.26.0：无出处的组合也能收藏（不再硬拦在收藏外），收藏入口照常给
  await expect(page.getByRole('button', { name: '收藏' })).toBeVisible();
  await expect(page.getByRole('button', { name: '分享卡' })).toBeVisible();
});

test('axe：自选页无 serious/critical 级可访问性问题', async ({ page }) => {
  await page.goto('/#/compose');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await page.getByLabel('选择第 1 字').click();
  await page.getByLabel('第 1 字搜索').fill('子');
  await page.locator('div.flex.max-h-56 button').first().click();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious, serious.map((v) => `${v.id}: ${v.help}`).join('\n')).toEqual([]);
});

test('axe：生成页无 serious/critical 级可访问性问题', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await expect(page.locator('article').first()).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious, serious.map((v) => `${v.id}: ${v.help}`).join('\n')).toEqual([]);
});

test('篇名筛选：卡片上的「同篇还有 N 条」收到这一篇，「不限篇名」回到全部', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await expect(page.locator('article').first()).toBeVisible();
  const jump = page.getByRole('button', { name: /^同篇还有 \d+ 条$/ }).first();
  await expect(jump).toBeVisible();
  const jumpTitle = (await jump.getAttribute('title')) ?? '';
  const want = /《(.+?)》/.exec(jumpTitle)?.[1];
  if (want === undefined) throw new Error(`跳转按钮的 title 里没有《篇名》：${jumpTitle}`);
  await jump.click();
  await expect(page.getByLabel('篇名（只看这一篇）')).toHaveValue(want);
  const arts = page.locator('article');
  const n = await arts.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(arts.nth(i), `第 ${i + 1} 张卡不在《${want}》`).toContainText(`·${want}》`);
  await page.getByRole('button', { name: '不限篇名' }).click();
  await expect(page.getByLabel('篇名（只看这一篇）')).toHaveValue('');
  await expect(arts.first()).toBeVisible();
});

test('卡片上的「按拼音看」把这张卡的拼音写进搜索框', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await expect(page.locator('article').first()).toBeVisible();
  const btn = page.getByRole('button', { name: '按拼音看' }).first();
  await expect(btn).toBeVisible();
  const card = btn.locator('xpath=ancestor::article');
  const full = (await card.getByRole('heading', { level: 3 }).textContent())!;
  await btn.click();
  const value = await page.getByLabel('搜索名字、拼音或篇名').inputValue();
  expect(value).toBeTruthy();
  expect(
    [...value].every((c) => /[a-z0-9 ]/.test(c)),
    value,
  ).toBe(true);
  expect(page.getByText(/按拼音「.+」搜索同音写法/)).toBeVisible();
  // 搜索框里的拼音是这张卡的名字去姓后的写法，结果里应当还能看见这张卡
  await expect(page.getByRole('heading', { name: full })).toBeVisible();
});

test('收藏页：分组可改名、可解散（解散不删收藏），导出 CSV 给出下载', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  const card = page.locator('article').first();
  await card.getByRole('button', { name: '收藏' }).click();
  await page.getByRole('link', { name: /收藏 1/ }).click();
  await page.getByLabel('分组').fill('备选');
  // 分组与备注只在失焦（或 Enter）时落盘：先触发 blur 把「备选」提交，chip 才会出现
  await page.getByLabel('分组').blur();
  await page.getByRole('button', { name: '备选' }).click();
  await page.getByRole('button', { name: '改组名' }).click();
  await page.getByLabel('分组「备选」的新名字').fill('终选');
  await page.getByRole('button', { name: '改名' }).click();
  await expect(page.getByText('分组「备选」已改名为「终选」')).toBeVisible();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出 CSV' }).click();
  const dl = await waiting;
  expect(dl.suggestedFilename()).toMatch(/^收藏-终选-\d{4}-\d{2}-\d{2}\.csv$/);
  const body = await dl.createReadStream().then(
    (rs) =>
      new Promise<string>((res) => {
        let t = '';
        rs.on('data', (c) => {
          t += c;
        });
        rs.on('end', () => res(t));
      }),
  );
  expect(body).toContain('分组');
  expect(body).toContain('终选');
  await page.getByRole('button', { name: '解散组' }).click();
  await expect(page.getByText(/分组「终选」已解散，1 条收藏回到未分组/)).toBeVisible();
  await expect(page.getByText('收藏 2')).toHaveCount(0);
  await expect(page.getByText('收藏 1')).toBeVisible();
});

test('名单图导出：说清二维码有没有画出来', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await page.locator('article').first().getByRole('button', { name: '收藏' }).click();
  await page.getByRole('link', { name: /收藏 1/ }).click();
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出名单图' }).click();
  const dl = await waiting;
  expect(dl.suggestedFilename()).toMatch(/^名单-\d{4}-\d{2}-\d{2}\.png$/);
  await expect(page.getByText(/名单图已生成（1 条），含扫码二维码/)).toBeVisible();
});

test('页脚给出应用版本与语料指纹，版本号与页面 meta 同源', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText(/应用版本 \d+\.\d+\.\d+ · 语料指纹 [0-9a-f]{12}（语料清单变化即变）/)).toBeVisible();
  const meta = await page.locator('meta[name="app-version"]').getAttribute('content');
  expect(meta, 'index.html 的 meta 应当被构建注入真实版本，不能留占位符').toMatch(/^\d+\.\d+\.\d+$/);
});

test('来源筛选：只看真实人名时卡片写「非典籍出处」，只看典籍时整档消失', async ({ page }) => {
  await page.goto('/?s=袁&src=real');
  await page.getByRole('button', { name: '高级筛选' }).click();
  await expect(page.getByRole('button', { name: '只看真实人名' })).toHaveAttribute('aria-pressed', 'true');
  const cards = page.locator('article.card');
  await expect(cards.first()).toContainText(/真实人名 · 语料里 \d+ 人用过（非典籍出处）/);
  await expect(cards.locator('text=《')).toHaveCount(0);

  await page.goto('/?s=袁&src=book');
  await page.getByRole('button', { name: '高级筛选' }).click();
  await expect(page.getByRole('button', { name: '只看典籍', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('article.card', { hasText: '非典籍出处' })).toHaveCount(0);
  await expect(cards.first()).toContainText('《');
});

test('真实用名标签：卡片写明这名字在 120 万真实姓名语料里出现过多少次', async ({ page }) => {
  await page.goto('/?s=袁&q=明明');
  const card = page.locator('article.card').first();
  await expect(card).toContainText('明明');
  await expect(card.locator('.chip', { hasText: '真名 · 314 人用过' })).toHaveCount(1);
  await expect(card.getByTitle(/真实姓名语料里这个名字出现过 314 次/)).toHaveCount(1);
  await expect(card.getByText(/真实用名 · 语料里 314 人用过/)).toHaveCount(1);
});

test('成词门槛：默认只给「典籍里本来就挨着」的名字；拼出来的「清婉」要关掉门槛才出现', async ({ page }) => {
  await page.goto('/?s=袁&q=清婉');
  const chip = page.getByRole('button', { name: '只看成词的名字' });
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  // 清婉 取自《野有蔓草》「有美一人，清扬婉兮」：清与婉之间隔着「扬」，语料里这两个字从没挨着过
  await expect(page.locator('article.card')).toHaveCount(0);
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('article.card')).toHaveCount(1);
  const card = page.locator('article.card').first();
  await expect(card).toContainText('清婉');
  await expect(card.locator('.chip', { hasText: '未见成词依据' })).toHaveCount(1);
  await expect(card.getByTitle(/拆词：原句里相邻的「清扬」被剪开/)).toHaveCount(1);
  // 分数明细里这条扣分也在：用户能顺着分数追到「为什么它排得靠后」
  await expect(card.getByText(/未见成词依据 · 这两个字在语料正文里从未相邻出现/)).toHaveCount(1);
});

test('性别三档互斥：选「中性」只见中性名，选「偏男」不见中性与偏女名；老链接里的 gw 被忽略', async ({ page }) => {
  await page.goto('/?s=袁&g=n');
  await expect(page.getByRole('button', { name: '中性' })).toHaveAttribute('aria-pressed', 'true');
  const neutral = page.locator('article.card:has-text("中性")');
  await expect(neutral).not.toHaveCount(0);
  await expect(page.locator('article.card:not(:has-text("中性"))')).toHaveCount(0);

  await page.goto('/?s=袁&g=m');
  await expect(page.getByRole('button', { name: '偏男' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('article.card')).not.toHaveCount(0);
  await expect(page.locator('article.card:has-text("中性")')).toHaveCount(0);
  await expect(page.locator('article.card:has-text("偏女")')).toHaveCount(0);

  // 0.3.1 的链接带 gw=1（那时还有「含疑似」开关）：参数按未知忽略，性别档仍按 g 生效
  await page.goto('/?s=苏&g=f&gw=1');
  await expect(page.getByRole('button', { name: '含「疑似偏女」' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '偏女' })).toHaveAttribute('aria-pressed', 'true');
});

test('链接里的越界参数回默认值（不是夹到边界、也不是忽略）', async ({ page }) => {
  await page.goto('/?s=苏&n=601&pf=999&sm=999&nm=0');
  // 每批条数越界 → 回默认 12：池内计数按 12 一页分页
  await expect(page.getByText(/12×\d+页·第1页/)).toBeVisible();
  await page.getByRole('button', { name: '高级筛选' }).click();
  await expect(page.getByLabel('整名笔画上限')).toHaveValue('0');
  await expect(page.getByLabel('用字常见度下限')).toHaveValue('0');
  await expect(page.getByRole('button', { name: '避开同结构' })).toHaveAttribute('aria-pressed', 'false');
});

test('service worker：缓存名按当前产物算出来（不再写死），且确实把 shell 存进了这个缓存', async ({ page }) => {
  await page.goto('/');
  const info = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    const sw = reg.active ?? reg.installing ?? reg.waiting;
    // 页面侧的 caches 与 worker 侧看到的是同一份缓存存储，从这里读比 worker 内部 API 稳
    const keys = await caches.keys();
    const mine = keys.find((k) => k.startsWith('naming-app-'));
    return {
      scriptURL: sw?.scriptURL ?? '',
      keys,
      hasShell: mine ? Boolean(await caches.match('./index.html')) : false,
    };
  });
  // 注册参数带版本号（pwa.ts 与页脚、构建注入同源）
  expect(info.scriptURL).toMatch(/sw\.js\?v=\d+\.\d+\.\d+$/);
  // 站点版有带 hash 的分包产物 → 缓存名取产物名指纹（base36，不含点号），不是 version 回退、也不是 unreleased
  expect(info.keys, JSON.stringify(info.keys)).toEqual([expect.stringMatching(/^naming-app-[0-9a-z]+$/)]);
  expect(info.hasShell, 'install 阶段应把 shell 写进解析出来的那个缓存').toBe(true);
});

test('生成页的禁用字（避讳字）：输入后卡片名字都不含它，「不限」回到原池', async ({ page }) => {
  await page.goto('/?s=苏');
  const arts = page.locator('article');
  await expect(arts.first()).toBeVisible();
  const summary = page.getByTitle('「换一批」往后翻，翻满页数看遍全部');
  const poolOf = async () => {
    const text = (await summary.textContent()) ?? '';
    const pool = /候选池 ([\d,]+) 条/.exec(text)?.[1];
    if (pool === undefined) throw new Error(`候选池摘要里读不出条数：${text}`);
    return Number(pool.replace(/,/g, ''));
  };
  const before = await poolOf();
  await page.getByLabel('禁用字（名里出现这些字的候选不出现）').fill('月');
  await expect(arts.first()).toBeVisible();
  const after = await poolOf();
  expect(after, '名里带「月」的搭配要整条出去').toBeLessThan(before);
  const n = await arts.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const full = (await arts.nth(i).getByRole('heading', { level: 3 }).textContent())!;
    expect(full, `第 ${i + 1} 张卡的名字含禁用字：${full}`).not.toContain('月');
  }
  await page.getByRole('button', { name: '清除禁用字' }).click();
  await expect(page.getByLabel('禁用字（名里出现这些字的候选不出现）')).toHaveValue('');
  expect(await poolOf()).toBe(before);
});

test('分享链接里的禁用字（ac）会带过来：打开时输入框已填好，结果里不含它', async ({ page }) => {
  await page.goto('/?s=苏&ac=' + encodeURIComponent('月'));
  await expect(page.getByLabel('禁用字（名里出现这些字的候选不出现）')).toHaveValue('月');
  const arts = page.locator('article');
  await expect(arts.first()).toBeVisible(); // 0.28.0：语料懒加载——先等结果区就位再数卡
  const n = await arts.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const full = (await arts.nth(i).getByRole('heading', { level: 3 }).textContent())!;
    expect(full, `链接带 ac=月 却出现了含月的名字：${full}`).not.toContain('月');
  }
});

test('禁用字只查名不查姓：姓自己带这个字，候选不受影响', async ({ page }) => {
  await page.goto('/?s=柳&ac=' + encodeURIComponent('柳'));
  await expect(page.getByLabel('禁用字（名里出现这些字的候选不出现）')).toHaveValue('柳');
  const arts = page.locator('article');
  await expect(arts.first()).toBeVisible(); // 0.28.0：语料懒加载——先等结果区就位再数卡
  const n = await arts.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const full = (await arts.nth(i).getByRole('heading', { level: 3 }).textContent())!;
    expect(full.startsWith('柳'), `第 ${i + 1} 张卡的姓丢了：${full}`).toBe(true);
    expect(full.slice(1), `名里还留着禁用字：${full}`).not.toContain('柳');
  }
});

test('禁用字是一个字一个字打出来的：后打的字不把先打的字顶掉', async ({ page }) => {
  // fill() 是一次性灌进去的，测不出「打字过程中输入框被重建」这类问题，所以这里逐字符输入
  await page.goto('/?s=苏');
  const box = page.getByLabel('禁用字（名里出现这些字的候选不出现）');
  const summary = page.getByTitle('「换一批」往后翻，翻满页数看遍全部');
  await expect(page.locator('article').first()).toBeVisible(); // 0.28.0：池子摘要要等语料加载完才有数
  const poolOf = async () => {
    const text = (await summary.textContent()) ?? '';
    const pool = /候选池 ([\d,]+) 条/.exec(text)?.[1];
    if (pool === undefined) throw new Error(`候选池摘要里读不出条数：${text}`);
    return Number(pool.replace(/,/g, ''));
  };
  const before = await poolOf();
  await box.click();
  await box.pressSequentially('月');
  await expect(box).toHaveValue('月');
  await box.pressSequentially('风');
  await expect(box, '打「风」的瞬间框里只剩「月」').toHaveValue('月风');
  await expect(page.getByText('已填 2/8 个字')).toBeVisible();
  const two = await poolOf();
  await box.fill('月');
  const one = await poolOf();
  expect(before, '填了「月」就该比不设时窄').toBeGreaterThan(one);
  expect(one, '第二个字没生效的话，两个字的池和一个是同一个数').toBeGreaterThan(two);
  const arts = page.locator('article');
  const n = await arts.count();
  for (let i = 0; i < n; i++) {
    const full = (await arts.nth(i).getByRole('heading', { level: 3 }).textContent())!;
    expect(full, `第 ${i + 1} 张卡带回了禁用字：${full}`).not.toContain('月');
  }
});

test('生成页：收藏过的那一条在名字那一行就标「已收藏」，来源筛选能把它单独找出来', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('袁');
  const card = page.locator('article').first();
  await expect(card.locator('.chip', { hasText: '已收藏' })).toHaveCount(0);
  await card.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(card.locator('.chip', { hasText: '已收藏' })).toBeVisible();
  await page.getByRole('link', { name: /收藏 1/ }).click();
  await page.getByRole('button', { name: '生成页', exact: true }).click();
  await expect(page.locator('article')).not.toHaveCount(0);
  // 这一档里没有旧记录时不该出现条目：能筛空才说明「生成页」这一档是真的按来源分的
  await page.getByRole('button', { name: '未记录', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(0);
});

test('卡片里的分数明细给的是实际数字，第一行就是总分', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  const details = page.locator('article').first().locator('details').filter({ hasText: '分数明细' }).first();
  await details.click();
  await expect(details.getByText('分数合计')).toBeVisible();
  const text = await details.innerText();
  expect(text).toMatch(/分数合计\s+\d+/);
  expect(text).toMatch(/[+−-]\d+/);
});

test('收藏页上拉黑一个名字，卡片按钮状态跟着变（原来在收藏页永远显示「拉黑」）', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await page.locator('article').first().getByRole('button', { name: '收藏', exact: true }).click();
  await page.getByRole('link', { name: /收藏 1/ }).click();
  const card = page.locator('article').first();
  await card.getByRole('button', { name: '拉黑', exact: true }).click();
  await expect(card.getByRole('button', { name: '已拉黑' })).toBeVisible();
  await page.getByRole('link', { name: /拉黑 1/ }).click();
  await expect(page.getByRole('button', { name: '已拉黑' })).toBeVisible();
});

test('收藏页：导出备份下载 JSON，同页导入备份（0.27.0）', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await page.locator('article').first().getByRole('button', { name: '收藏', exact: true }).click();
  await page.getByRole('link', { name: /收藏 1/ }).click();

  const [dl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出备份' }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(/^naming-\d{4}-\d{2}-\d{2}\.json$/);
  const p = await dl.path();
  if (!p) throw new Error('下载没落盘');

  // 导入备份入口同页：选文件出「导入方式」弹窗，合并（同一条 id 去重，收藏数不变）
  await page.locator('input[type="file"]').setInputFiles({
    name: 'naming-test.json',
    mimeType: 'application/json',
    buffer: readFileSync(p),
  });
  const dialog = page.getByRole('dialog', { name: '导入方式' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '合并' }).click();
  await expect(page.getByText(/已导入（合并）：收藏 1/)).toBeVisible();
});

test('语料懒加载：卡住数据块时结果区显示「语料加载中」，放行后候选出现（0.28.0）', async ({ page }) => {
  // 先把 sw.js 拦掉：worker 激活后数据块会走它自己的 fetch（cache-first），绕过 page.route 的拦截
  await page.route('**/sw.js', (route) => route.abort());
  // 放行器放在对象属性里：TS 的控制流分析不认「回调里才赋值的 let」，属性访问不窄化
  const gate: { release: (() => void) | null } = { release: null };
  await page.route('**/data-*.js', async (route) => {
    await new Promise<void>((r) => {
      gate.release = r;
    });
    await route.continue();
  });
  await page.goto('/');
  await page.getByLabel('姓（可复姓）').fill('苏');
  await expect(page.getByText(/语料加载中/)).toBeVisible();
  gate.release?.();
  await expect(page.locator('article').first()).toBeVisible({ timeout: 30_000 });
});
