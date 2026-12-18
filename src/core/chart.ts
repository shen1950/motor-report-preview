import { escapeHtml } from "./escape.ts";
import { fmtSig } from "./format.ts";

export interface ChartPeak {
  frequency_hz: number;
  amplitude: number;
  snr?: number;
  rank?: number;
  highlight?: boolean;
}

export interface ChartSpec {
  title: string;
  subtitle?: string;
  unit?: string;
  peaks: ChartPeak[];
}

const VIEW_W = 760;
const VIEW_H = 250;
const PAD_L = 54;
const PAD_R = 14;
const PAD_T = 30;
const PAD_B = 46;

export function renderPeakChartSvg(spec: ChartSpec): string {
  const peaks = spec.peaks
    .filter((p) => Number.isFinite(p.frequency_hz) && Number.isFinite(p.amplitude) && p.amplitude >= 0)
    .slice(0, 12);
  if (peaks.length === 0) {
    return `<div class="mr-chart-empty">${escapeHtml(spec.title)}：无可用峰值数据</div>`;
  }
  const maxAmp = Math.max(...peaks.map((p) => p.amplitude), 0);
  const scaleMax = maxAmp > 0 ? maxAmp : 1;
  const plotW = VIEW_W - PAD_L - PAD_R;
  const plotH = VIEW_H - PAD_T - PAD_B;
  const band = plotW / peaks.length;
  const barW = Math.min(46, Math.max(10, band * 0.58));
  const unit = typeof spec.unit === "string" && spec.unit.trim() !== "" ? spec.unit.trim() : "";

  const grid: string[] = [];
  for (const ratio of [0, 0.5, 1]) {
    const y = PAD_T + plotH - ratio * plotH;
    const value = scaleMax * ratio;
    grid.push(
      `<line class="mr-grid" x1="${PAD_L}" y1="${y.toFixed(2)}" x2="${VIEW_W - PAD_R}" y2="${y.toFixed(2)}"></line>`,
      `<text class="mr-axis" x="${PAD_L - 8}" y="${(y + 4).toFixed(2)}" text-anchor="end">${escapeHtml(fmtSig(value, 3))}</text>`,
    );
  }

  const bars: string[] = [];
  peaks.forEach((peak, index) => {
    const x = PAD_L + index * band + (band - barW) / 2;
    const h = Math.max(2, (peak.amplitude / scaleMax) * plotH);
    const y = PAD_T + plotH - h;
    const cls = peak.highlight ? "mr-bar mr-bar-hit" : "mr-bar";
    const tipParts = [
      `频率 ${fmtSig(peak.frequency_hz, 5)} Hz`,
      `幅值 ${fmtSig(peak.amplitude, 4)}${unit ? ` ${unit}` : ""}`,
    ];
    if (peak.snr !== undefined) tipParts.push(`SNR ${fmtSig(peak.snr, 4)}`);
    const tip = escapeHtml(tipParts.join(" · "));
    const centerX = (PAD_L + index * band + band / 2).toFixed(2);
    bars.push(
      `<g><title>${tip}</title>`,
      `<rect class="${cls}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${barW.toFixed(2)}" height="${h.toFixed(2)}" rx="2"></rect>`,
      `<text class="mr-value" x="${centerX}" y="${(y - 5).toFixed(2)}" text-anchor="middle">${escapeHtml(fmtSig(peak.amplitude, 3))}</text>`,
      `<text class="mr-axis" x="${centerX}" y="${VIEW_H - PAD_B + 18}" text-anchor="middle">${escapeHtml(fmtSig(peak.frequency_hz, 5))}</text>`,
      `<text class="mr-axis mr-axis-sub" x="${centerX}" y="${VIEW_H - PAD_B + 32}" text-anchor="middle">Hz</text>`,
      `</g>`,
    );
  });

  const aria = `${spec.title} 峰值柱状图`;
  return (
    `<svg class="mr-chart" viewBox="0 0 ${VIEW_W} ${VIEW_H}" role="img" aria-label="${escapeHtml(aria)}" preserveAspectRatio="xMidYMid meet">` +
    grid.join("") +
    bars.join("") +
    `</svg>`
  );
}

export function renderChartCard(spec: ChartSpec): string {
  const subtitle = spec.subtitle ? `<p class="mr-chart-sub">${escapeHtml(spec.subtitle)}</p>` : "";
  return (
    `<figure class="mr-chart-card">` +
    `<figcaption><h4>${escapeHtml(spec.title)}</h4>${subtitle}</figcaption>` +
    renderPeakChartSvg(spec) +
    `</figure>`
  );
}
