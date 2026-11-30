export function periodChange(currentValue: number, startingValue: number | undefined) {
  if (startingValue === undefined || startingValue === 0 || !Number.isFinite(startingValue))
    return null;
  const usd = currentValue - startingValue;
  return { usd, pct: (usd / Math.abs(startingValue)) * 100 };
}
