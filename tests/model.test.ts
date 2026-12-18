import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseContent, signalLabel } from "../src/core/model.ts";
import type { DiagnosticReport, ParsedContent } from "../src/core/model.ts";

async function loadSample(name: string): Promise<string> {
  return readFile(new URL(`../samples/data/${name}.json`, import.meta.url), "utf8");
}

function diagnosticOf(parsed: ParsedContent): DiagnosticReport {
  assert.equal(parsed.kind, "diagnostic");
  if (parsed.kind !== "diagnostic") throw new Error("unreachable");
  return parsed.model;
}

test("signalLabel 中文映射与未知类型回退", () => {
  assert.equal(signalLabel("current"), "电流");
  assert.equal(signalLabel("vibration"), "振动");
  assert.equal(signalLabel("torque"), "转矩");
  assert.equal(signalLabel("voltage"), "电压");
  assert.equal(signalLabel("flux"), "flux");
  assert.equal(signalLabel(undefined), "未知信号");
});

test("电流样例：解析通道、指标、候选故障与非频率类故障说明", async () => {
  const text = await loadSample("current-broken-bar");
  const parsed = parseContent(text, { fileName: "example_current_result.json", byteSize: text.length });
  const model = diagnosticOf(parsed);
  assert.equal(model.signalLabel, "电流");
  assert.equal(model.status, "ok");
  assert.equal(model.tool, "motor-test-diagnostics/spectrum_analyze.py");
  assert.equal(model.schemaVersion, "1.0");
  assert.match(model.symptom ?? "", /断条边频/);
  assert.equal(model.channels.length, 1);

  const ch = model.channels[0];
  assert.equal(ch.name, "signal");
  assert.ok(ch.metaChips.some((c) => c.includes("采样率 4000 Hz")));
  assert.ok(ch.metaChips.some((c) => c.includes("容差 ±1 Hz")));
  const labels = ch.metrics.map((m) => m.label);
  for (const label of ["基频幅值", "基频 SNR", "零偏检查", "信号 RMS"]) {
    assert.ok(labels.includes(label), `缺少指标 ${label}`);
  }
  assert.equal(ch.charts.length, 1);
  assert.equal(ch.charts[0].title, "电流频谱峰值");
  assert.equal(ch.charts[0].peaks.length, 10);
  assert.ok(ch.charts[0].peaks.some((p) => p.highlight), "应标出命中候选证据的峰");

  assert.equal(ch.candidates.length, 1);
  const cand = ch.candidates[0];
  assert.equal(cand.faultId, "broken_rotor_bar");
  assert.equal(cand.score, 0.9169);
  assert.equal(cand.level, "强提示");
  assert.equal(cand.levelTone, "strong");
  assert.equal(cand.evidence.length, 2);
  assert.equal(cand.evidence[0].hit, true);
  assert.equal(cand.evidence[0].ratioRefLabel, "基频幅值");
  assert.ok(ch.notes.some((n) => n.label === "非频率类故障" && n.text.includes("stator_itsc")));
  assert.ok(ch.notes.some((n) => n.label === "非频率类故障" && n.text.includes("永磁体退磁")));

  assert.ok(model.limitations.length >= 7);
  assert.ok(model.limitations.some((l) => l.includes("匹配分为证据加权排序")));
  assert.ok(model.topNotes.some((n) => n.label === "特征频率未计算" && n.text.includes("gear_mesh_frequency")));
  assert.equal(model.operating.rotorSpeedRpm, 1440);
  assert.equal(model.operating.polePairs, 2);
});

test("振动样例：原始谱与包络谱双图，候选为轴承外圈", async () => {
  const text = await loadSample("vibration-bpfo");
  const model = diagnosticOf(parseContent(text, { fileName: "vibration.json" }));
  assert.equal(model.signalLabel, "振动");
  const ch = model.channels[0];
  assert.equal(ch.charts.length, 2);
  assert.equal(ch.charts[0].title, "原始谱峰值");
  assert.equal(ch.charts[1].title, "包络谱峰值");
  assert.match(ch.charts[1].subtitle ?? "", /全频带 Hilbert 包络/);
  assert.ok(ch.metrics.some((m) => m.label === "原始振动 AC RMS"));
  assert.ok(ch.metrics.some((m) => m.label === "包络 RMS"));
  const cand = ch.candidates[0];
  assert.equal(cand.faultId, "bearing_outer_race");
  assert.equal(cand.evidence.length, 3);
  assert.ok(cand.evidence.some((e) => e.core));
  assert.ok(ch.notes.some((n) => n.label === "未评估" && n.text.includes("gear_fault")));
  assert.ok(ch.notes.some((n) => n.label === "说明" && n.text.includes("Hilbert")));
});

test("转矩样例：多候选按 rank 排序，THD 为空时显示未计算", async () => {
  const text = await loadSample("torque-6x");
  const model = diagnosticOf(parseContent(text, { fileName: "torque.json" }));
  assert.equal(model.signalLabel, "转矩");
  const ch = model.channels[0];
  assert.deepEqual(
    ch.candidates.map((c) => c.rank),
    [1, 2, 3],
  );
  assert.equal(ch.candidates[0].faultId, "torque_ripple_6x_electrical");
  assert.equal(ch.candidates[0].levelTone, "strong");
  assert.equal(ch.candidates[1].levelTone, "medium");
  const thdMetric = ch.metrics.find((m) => m.label === "电频率 THD");
  assert.ok(thdMetric, "应保留 THD 指标位");
  assert.equal(thdMetric?.value, "未计算");
  const mechThd = ch.metrics.find((m) => m.label === "机械阶次 THD");
  assert.ok(mechThd?.value.endsWith("%"));
  assert.ok(ch.notes.some((n) => n.label === "未评估" && n.text.includes("cogging_torque_2x")));
  assert.ok(model.limitations.some((l) => l.includes("转矩")));
});

test("理论特征频率样例被识别为特征频率表", async () => {
  const text = await loadSample("fault-frequencies");
  const parsed = parseContent(text, { fileName: "freq.json" });
  assert.equal(parsed.kind, "fault-frequencies");
  if (parsed.kind !== "fault-frequencies") throw new Error("unreachable");
  assert.equal(parsed.model.rows.length, 21);
  assert.ok(parsed.model.rows.some((r) => r.label.includes("断条")));
  assert.ok(parsed.model.rows.every((r) => r.formula !== undefined));
  assert.equal(parsed.model.status, "ok");
});

test("status=error 的结果被识别为错误结果", async () => {
  const text = await loadSample("error-result");
  const parsed = parseContent(text, { fileName: "err.json" });
  assert.equal(parsed.kind, "error-result");
  if (parsed.kind !== "error-result") throw new Error("unreachable");
  assert.match(parsed.error, /--fs/);
  assert.deepEqual(parsed.missing, ["--fs"]);
  assert.deepEqual(parsed.conflicts, []);
});

test("非诊断 JSON 返回降级信息并列出顶层字段", async () => {
  const text = await loadSample("other-json");
  const parsed = parseContent(text, { fileName: "other_config.json", byteSize: text.length });
  assert.equal(parsed.kind, "non-motor");
  if (parsed.kind !== "non-motor") throw new Error("unreachable");
  assert.ok(parsed.info.keys.includes("features"));
  assert.equal(parsed.info.valueKind, "对象");
  assert.equal(parsed.info.byteSize, text.length);
});

test("空文件、非法 JSON、非对象 JSON 分别降级", () => {
  const empty = parseContent("  \n", { fileName: "empty.json" });
  assert.equal(empty.kind, "empty");

  const bad = parseContent("{\"status\": ", { fileName: "bad.json" });
  assert.equal(bad.kind, "invalid-json");
  if (bad.kind === "invalid-json") assert.ok(bad.message.length > 0);

  const truncated = parseContent("{\"status\": ", { fileName: "big.json", truncated: true, byteSize: 5_000_000 });
  assert.equal(truncated.kind, "invalid-json");
  if (truncated.kind === "invalid-json") assert.equal(truncated.truncated, true);

  const list = parseContent("[1,2,3]", { fileName: "list.json" });
  assert.equal(list.kind, "non-motor");
  if (list.kind === "non-motor") assert.equal(list.info.valueKind, "数组");

  const scalar = parseContent("\"hello\"", { fileName: "s.json" });
  assert.equal(scalar.kind, "non-motor");
  if (scalar.kind === "non-motor") assert.equal(scalar.info.valueKind, "string");
});

test("缺字段与旧版/变形结构不抛异常并友好降级", () => {
  const crafted = JSON.stringify({
    tool: "motor-test-diagnostics/spectrum_analyze.py",
    signal_type: "current",
    channels: [
      {
        name: "sig",
        unit: "A",
        sampling: { fs_hz: "1000", n_samples: "2048" },
        raw_stats: { rms: "2.5" },
        top_peaks: [{ frequency_hz: "50", amplitude: "1.2" }, { frequency_hz: "bad", amplitude: 1 }],
        candidates: [
          { fault_zh: "测试故障", score: "0.5", evidence: [{ label_zh: "特征 A", expected_hz: "10", peak_freq_hz: 10.2, hit: "yes" }] },
          { fault_id: "no_zh", score: 0.7 },
          "not-an-object",
        ],
        not_evaluated: [{ fault_id: "x" }, "plain note"],
        limitations: ["通道级局限"],
      },
    ],
    limitations: "not-an-array",
    warnings: ["w1", 123, null],
  });
  const model = diagnosticOf(parseContent(crafted, { fileName: "deformed.json" }));
  assert.equal(model.channels.length, 1);
  assert.deepEqual(model.limitations, ["通道级局限"]);
  assert.deepEqual(model.warnings, ["w1", "123"]);
  const ch = model.channels[0];
  assert.ok(ch.metaChips.some((c) => c.includes("采样率 1000 Hz")));
  assert.equal(ch.candidates.length, 2);
  assert.equal(ch.candidates[0].faultZh, "no_zh");
  assert.equal(ch.candidates[0].score, 0.7);
  assert.equal(ch.candidates[1].faultZh, "测试故障");
  assert.equal(ch.candidates[1].score, 0.5);
  assert.equal(ch.candidates[1].evidence[0].hit, false);
  assert.ok(ch.notes.some((n) => n.text.includes("x")));
  assert.ok(ch.notes.some((n) => n.text === "plain note"));

  const noChannels = diagnosticOf(
    parseContent(JSON.stringify({ tool: "motor-test-diagnostics/spectrum_analyze.py", status: "ok" }), { fileName: "old.json" }),
  );
  assert.equal(noChannels.channels.length, 0);
  assert.equal(noChannels.signalLabel, "未知信号");
});

test("缺失 rank 的候选按 score 降序，证据计数可从 evidence 推导", () => {
  const crafted = JSON.stringify({
    tool: "motor-test-diagnostics/spectrum_analyze.py",
    signal_type: "torque",
    channels: [
      {
        name: "t",
        candidates: [
          { fault_id: "a", score: 0.2, evidence: [{ hit: true }, { hit: false }] },
          { fault_id: "b", score: 0.8, evidence: [{ hit: true }] },
        ],
      },
    ],
  });
  const ch = diagnosticOf(parseContent(crafted, { fileName: "rank.json" })).channels[0];
  assert.deepEqual(
    ch.candidates.map((c) => c.faultId),
    ["b", "a"],
  );
  assert.equal(ch.candidates[0].hitCount, 1);
  assert.equal(ch.candidates[0].totalCount, 1);
  assert.equal(ch.candidates[1].hitCount, 1);
  assert.equal(ch.candidates[1].totalCount, 2);
});
