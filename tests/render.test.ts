import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseContent } from "../src/core/model.ts";
import {
  describeReadFailure,
  renderLoadingHtml,
  renderParsedHtml,
  renderReadErrorHtml,
  renderUnsupportedRequestHtml,
  safeColor,
} from "../src/core/render.ts";

async function renderSample(name: string, fileName = `${name}.json`): Promise<string> {
  const text = await readFile(new URL(`../samples/data/${name}.json`, import.meta.url), "utf8");
  return renderParsedHtml(parseContent(text, { fileName, byteSize: text.length }));
}

test("诊断报告 HTML 包含概览、图表、候选卡片、证据与醒目的局限声明", async () => {
  const html = await renderSample("current-broken-bar", "example_current_result.json");
  assert.ok(html.includes('data-kind="diagnostic"'));
  assert.ok(html.includes("诊断辅助声明"));
  assert.ok(html.includes("不替代标准试验"));
  assert.ok(html.includes("电机诊断报告预览"));
  assert.ok(html.includes("example_current_result.json"));
  assert.ok(html.includes("转子断条（笼条/端环回路异常）"));
  assert.ok(html.includes("0.9169"));
  assert.ok(html.includes("证据 2/2"));
  assert.ok(html.includes("理论 46 Hz → 实测 46.0001 Hz"));
  assert.ok(html.includes("占比 15%"));
  assert.ok(html.includes("参考：基频幅值"));
  assert.ok(html.includes("核心特征"));
  assert.ok(html.includes("<svg"));
  assert.ok(html.includes("局限与免责声明"));
  assert.ok(html.includes("单通道频谱不能评估三相不平衡"));
  assert.ok(html.includes("非频率类故障"));
  assert.ok(html.includes("未评估项与缺失输入"));
});

test("振动报告渲染双图与包络说明", async () => {
  const html = await renderSample("vibration-bpfo");
  assert.ok(html.includes("原始谱峰值"));
  assert.ok(html.includes("包络谱峰值"));
  assert.ok(html.includes("全频带 Hilbert 包络"));
  assert.ok(html.includes("轴承外圈故障"));
});

test("候选为空时显示空态且不暗示设备正常", async () => {
  const text = JSON.stringify({
    tool: "motor-test-diagnostics/spectrum_analyze.py",
    signal_type: "current",
    status: "ok",
    channels: [{ name: "sig", unit: "A", candidates: [], top_peaks: [{ frequency_hz: 50, amplitude: 1 }] }],
  });
  const html = renderParsedHtml(parseContent(text, { fileName: "nocand.json" }));
  assert.ok(html.includes("候选故障（0）"));
  assert.ok(html.includes("这不表示设备正常"));
});

test("缺失 channels 的诊断结果不会白屏", () => {
  const text = JSON.stringify({ tool: "motor-test-diagnostics/spectrum_analyze.py", status: "ok", signal_type: "voltage" });
  const html = renderParsedHtml(parseContent(text, { fileName: "nochan.json" }));
  assert.ok(html.includes("未找到通道数据"));
  assert.ok(html.includes("局限与免责声明"));
});

test("所有来自 JSON 的文本都被转义（XSS 防护）", () => {
  const payload = `<script>alert("x")</script>`;
  const crafted = JSON.stringify({
    tool: `motor-test-diagnostics/spectrum_analyze.py`,
    schema_version: `1.0" onmouseover="alert(1)`,
    signal_type: "current",
    status: "ok",
    symptom: payload,
    input_file: `"><img src=x onerror=alert(1)>`,
    channels: [
      {
        name: payload,
        unit: `A"><svg onload=alert(1)>`,
        sampling: { fs_hz: 4000 },
        top_peaks: [{ frequency_hz: 50, amplitude: 1 }],
        candidates: [
          {
            rank: 1,
            fault_id: `x"><script>`,
            fault_zh: payload,
            level: `<b>强提示</b>`,
            summary_zh: payload,
            score: 0.9,
            evidence: [{ label_zh: payload, feature_id: `<img src=x>`, hit: true }],
            caveats: [payload],
          },
        ],
        not_evaluated: [{ fault_id: `<b>x</b>`, reason: payload }],
        limitations: [payload],
      },
    ],
    warnings: [payload],
  });
  const html = renderParsedHtml(parseContent(crafted, { fileName: `evil"<script>.json` }));
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<svg onload"));
  assert.ok(!html.includes("<b>"));
  assert.ok(html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;"));
  assert.ok(html.includes("evil&quot;&lt;script&gt;.json"));
  assert.ok(html.includes("&lt;b&gt;强提示&lt;/b&gt;"));
});

test("错误结果、非诊断 JSON、非法 JSON、空文件都有降级页面且转义", async () => {
  const errHtml = await renderSample("error-result");
  assert.ok(errHtml.includes('data-kind="error-result"'));
  assert.ok(errHtml.includes("分析失败"));
  assert.ok(errHtml.includes("缺失：--fs"));

  const otherHtml = await renderSample("other-json", "other_config.json");
  assert.ok(otherHtml.includes('data-kind="non-motor"'));
  assert.ok(otherHtml.includes("该 JSON 不是电机诊断结果"));
  assert.ok(otherHtml.includes("features"));

  const freqHtml = await renderSample("fault-frequencies", "freq.json");
  assert.ok(freqHtml.includes('data-kind="fault-frequencies"'));
  assert.equal((freqHtml.match(/class="mr-freq-row"/g) ?? []).length, 21);
  assert.ok(freqHtml.includes("理论计算"));

  const bad = renderParsedHtml(parseContent("{oops", { fileName: "<b>bad</b>.json", truncated: true }));
  assert.ok(bad.includes('data-kind="invalid-json"'));
  assert.ok(bad.includes("&lt;b&gt;bad&lt;/b&gt;.json"));
  assert.ok(bad.includes("读取被截断"));

  const empty = renderParsedHtml(parseContent("", { fileName: "e.json" }));
  assert.ok(empty.includes('data-kind="empty"'));
  assert.ok(empty.includes("文件为空"));

  const nonObj = renderParsedHtml(parseContent("[1,2]", { fileName: "arr.json" }));
  assert.ok(nonObj.includes('data-kind="non-motor"'));
  assert.ok(nonObj.includes("数组"));
});

test("读取错误、加载态与不支持请求的 HTML 与原因映射", () => {
  assert.match(describeReadFailure("permission-denied"), /权限/);
  assert.match(describeReadFailure("resource-limit"), /额度|限制/);
  assert.match(describeReadFailure("revision-conflict"), /发生了变化/);
  assert.match(describeReadFailure("weird-code"), /无法读取/);

  const loading = renderLoadingHtml(`<img src=x>.json`);
  assert.ok(loading.includes('data-kind="loading"'));
  assert.ok(!loading.includes("<img"));
  assert.ok(loading.includes("&lt;img src=x&gt;.json"));

  const denied = renderReadErrorHtml({ fileName: "a.json", reason: "permission-denied", retryable: false });
  assert.ok(denied.includes('data-kind="read-error"'));
  assert.ok(denied.includes("permission-denied"));
  assert.ok(!denied.includes("data-mr-action=\"retry\""));

  const retry = renderReadErrorHtml({ fileName: "a.json", reason: "timeout", message: "<b>慢</b>", retryable: true, canRetry: true });
  assert.ok(retry.includes('data-mr-action="retry"'));
  assert.ok(retry.includes("&lt;b&gt;慢&lt;/b&gt;"));

  const unsupported = renderUnsupportedRequestHtml("非 file-preview <x>");
  assert.ok(unsupported.includes('data-kind="unsupported"'));
  assert.ok(unsupported.includes("&lt;x&gt;"));
});

test("safeColor 仅接受合法颜色值，拒绝 CSS 注入", () => {
  assert.equal(safeColor("#0b6bcb", "#fff"), "#0b6bcb");
  assert.equal(safeColor("#abc", "#fff"), "#abc");
  assert.equal(safeColor("rgba(10, 20, 30, 0.5)", "#fff"), "rgba(10, 20, 30, 0.5)");
  assert.equal(safeColor("white", "#fff"), "white");
  assert.equal(safeColor("red; background:url(//evil)", "#fff"), "#fff");
  assert.equal(safeColor("url(javascript:alert(1))", "#fff"), "#fff");
  assert.equal(safeColor("expression(alert(1))", "#fff"), "#fff");
  assert.equal(safeColor(42, "#fff"), "#fff");
  assert.equal(safeColor(undefined, "#fff"), "#fff");
});
