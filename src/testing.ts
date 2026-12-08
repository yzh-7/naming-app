// 只给测试用的取值助手：noUncheckedIndexedAccess 下下标取值是 T | undefined，「这一条必须在」是用例前提，
// 取不到就立刻报错说清是哪一条，不让 undefined 溜进下一个断言变成看不出原因的 TypeError。
// 生产代码不用它：那里取不到走各自的兜底分支。
export function at<T>(items: ArrayLike<T>, i: number, what: string): T {
  const v = items[i];
  if (v === undefined) throw new Error(`用例前提不成立：${what} 的第 ${i + 1} 条不存在`);
  return v;
}

export function one<T>(items: ArrayLike<T>, what: string): T {
  return at(items, 0, what);
}
