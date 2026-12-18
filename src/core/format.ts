export function toFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "string") {
    const text = value.trim();
    if (text === "") return undefined;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

export function fmtSig(value: unknown, digits = 4): string {
  const n = toFiniteNumber(value);
  if (n === undefined) return "—";
  if (Object.is(n, -0) || n === 0) return "0";
  if (Number.isInteger(n)) return String(n);
  const abs = Math.abs(n);
  if (abs >= 1e6 || abs < 1e-4) {
    const exp = n.toExponential(Math.max(0, digits - 1));
    return exp.replace(/(\.\d*?)0+e/, "$1e").replace(/\.e/, "e");
  }
  const text = n.toPrecision(digits);
  return text.includes("e") ? text : String(parseFloat(text));
}

export function fmtInt(value: unknown): string {
  const n = toFiniteNumber(value);
  if (n === undefined) return "—";
  return Number.isInteger(n) ? String(n) : fmtSig(n, 6);
}

export function fmtHz(value: unknown, digits = 4): string {
  const n = toFiniteNumber(value);
  return n === undefined ? "—" : `${fmtSig(n, digits)} Hz`;
}

export function fmtPct(ratio: unknown, digits = 4): string {
  const n = toFiniteNumber(ratio);
  if (n === undefined) return "—";
  return `${fmtSig(n * 100, digits)}%`;
}

export function fmtNumPct(percent: unknown, digits = 4): string {
  const n = toFiniteNumber(percent);
  if (n === undefined) return "—";
  return `${fmtSig(n, digits)}%`;
}

export function fmtSignedHz(value: unknown, digits = 4): string {
  const n = toFiniteNumber(value);
  if (n === undefined) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${fmtSig(n, digits)} Hz`;
}

export function fmtValueUnit(value: unknown, unit: unknown, digits = 4): string {
  const text = fmtSig(value, digits);
  if (text === "—") return "—";
  const unitText = typeof unit === "string" && unit.trim() !== "" ? unit.trim() : "";
  return unitText ? `${text} ${unitText}` : text;
}

export function fmtBytes(size: unknown): string {
  const n = toFiniteNumber(size);
  if (n === undefined || n < 0) return "—";
  if (n < 1024) return `${fmtInt(n)} B`;
  if (n < 1024 * 1024) return `${fmtSig(n / 1024, 4)} KiB`;
  return `${fmtSig(n / (1024 * 1024), 4)} MiB`;
}
