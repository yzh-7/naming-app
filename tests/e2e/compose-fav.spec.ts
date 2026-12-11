import { test, expect } from '@playwright/test';

// 0.26.0：自选页的「无出处组合」也能收藏。
// 链路：自选页挑一个典籍里没有的搭配 → 点「收藏」→ 收藏页按「自选页」档列出，
// 出处写「自选组合（无典籍出处）」、原句与今译给「—」，并能在对比表里和其它收藏并排。
// 龙凤（全 L0）与文安（非 L0）都是典籍里查无搭配的组合，用作两个稳定的无出处样本。

const Surname = '苏';

async function addComposeFav(page: import('@playwright/test').Page, name: string) {
  await page.goto('/#/compose');
  await page.getByLabel('姓（可复姓）').fill(Surname);
  await page.getByLabel('选择第 1 字').click();
  await page.getByLabel('第 1 字搜索').fill(name);
  await page.getByRole('button', { name: `直接使用「${name}」` }).click();
  await expect(page.getByRole('heading', { name: `${Surname}${name}` })).toBeVisible();
  // 前置：这一组确实在典籍里查无搭配（这是本用例的立足点）
  await expect(page.getByText(new RegExp(`没有「${name}」这个搭配的出处`))).toBeVisible();
  // 无出处现在也给收藏入口（0.26.0 打通）：点了立刻翻成「已收藏」。
  // 用 exact：上一条收藏的「撤销」toast（按钮文字含「收藏」）不能撞进来。
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(page.getByRole('button', { name: '已收藏', exact: true })).toBeVisible();
}

test('无出处组合能收藏，收藏页按「自选页」档列出并写「自选组合（无典籍出处）」', async ({ page }) => {
  await addComposeFav(page, '龙凤');
  await addComposeFav(page, '文安');
  await page.getByRole('link', { name: /收藏 2/ }).click();

  const cards = page.locator('article');
  await expect(cards).toHaveCount(2);
  // 两条都来自「自选页」档（from: 'compose'，区别于生成页／未记录）
  await expect(page.getByText(/来自自选页/)).toHaveCount(2);
  // 名字行与出处区写明这是自选组合、典籍里没有原句可引
  await expect(page.getByText('自选组合 · 龙凤')).toBeVisible();
  await expect(page.getByText('自选组合 · 文安')).toBeVisible();
  await expect(page.getByText(/无出处可引/)).toHaveCount(2);

  // 来源快筛「自选页」只列自选收藏（这条 chip 在收藏页是按钮，与生成页那个“自选页”链接不撞）
  await page.getByRole('button', { name: '自选页' }).click();
  await expect(cards).toHaveCount(2);

  // 勾两条进对比表：出处列给「自选组合（无典籍出处）」。
  // 桌面档 CardFoot 默认展开（open = !narrow），对比 checkbox 直接就位，无需点「分组／对比」切换。
  const checks = page.locator('input[type="checkbox"]');
  await expect(checks).toHaveCount(2);
  await checks.nth(0).check();
  await checks.nth(1).check();
  await expect(page.getByText('自选组合（无典籍出处）')).toHaveCount(2);
});
