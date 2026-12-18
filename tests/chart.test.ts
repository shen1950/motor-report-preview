import assert from "node:assert/strict";
import test from "node:test";
import { renderChartCard, renderPeakChartSvg } from "../src/core/chart.ts";
import type { ChartSpec } from "../src/core/chart.ts";

const spec: ChartSpec = {
  title: "电流频谱峰值",
  subtitle: "按幅值排序",
  unit: "A",
  peaks: [
    { frequency_hz: 50, amplitude: 10, snr: 20000, rank: 1, highlight: false },
    { frequency_hz: 46.000091, amplitude: 1.5, snr: 3274, rank: 2, highlight: true },
  ],
};

test("renderPeakChartSvg 生成柱状图、高亮命中峰与提示信息", () => {
  const svg = renderPeakChartSvg(spec);
  assert.match(svg, /^<svg class="mr-chart" viewBox="0 0 760 250"/);
  assert.equal((svg.match(/<rect /g) ?? []).length, 2);
  assert.match(svg, /class="mr-bar"/);
  assert.match(svg, /class="mr-bar mr-bar-hit"/);
  assert.match(svg, /<title>频率 46 Hz · 幅值 1.5 A · SNR 3274<\/title>/);
  assert.match(svg, />46<\/text>/);
  assert.match(svg, />10<\/text>/);
  assert.match(svg, /aria-label="电流频谱峰值 峰值柱状图"/);
});

test("renderPeakChartSvg 过滤非法数据并限制柱数", () => {
  const many = Array.from({ length: 20 }, (_, i) => ({
    frequency_hz: i * 10,
    amplitude: i + 1,
  }));
  const svg = renderPeakChartSvg({
    title: "T",
    peaks: [
      { frequency_hz: NaN, amplitude: 1 },
      { frequency_hz: 10, amplitude: -1 },
      { frequency_hz: 20, amplitude: 2 },
      ...many,
    ],
  });
  assert.equal((svg.match(/<rect /g) ?? []).length, 12);
  assert.equal((svg.match(/<rect /g) ?? []).length > 0, true);
});

test("无可用峰值时返回空态文本", () => {
  const html = renderPeakChartSvg({ title: "空图", peaks: [] });
  assert.equal(html, `<div class="mr-chart-empty">空图：无可用峰值数据</div>`);
});

test("图表标题与副标题在 HTML 中转义", () => {
  const html = renderChartCard({
    title: `<img src=x onerror=alert(1)>`,
    subtitle: `"quoted" & <b>`,
    unit: "A",
    peaks: [{ frequency_hz: 1, amplitude: 1 }],
  });
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(html.includes("&quot;quoted&quot; &amp; &lt;b&gt;"));
});

test("极大幅值/零幅值不会产生 NaN 坐标", () => {
  const svg = renderPeakChartSvg({
    title: "零幅值",
    peaks: [
      { frequency_hz: 1, amplitude: 0 },
      { frequency_hz: 2, amplitude: 1e-12 },
    ],
  });
  assert.ok(!svg.includes("NaN"));
  assert.ok(!svg.includes("Infinity"));
});
