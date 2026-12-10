type Weighted<T> = { value: T; weight: number };

export function pickWeighted<T>(items: Weighted<T>[]): T {
  const total = items.reduce((sum, it) => sum + it.weight, 0);
  let r = Math.random() * total;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it.value;
  }
  return items[items.length - 1]!.value;
}

export function randRange(a: number, b: number): number {
  return a + Math.random() * (b - a);
}
