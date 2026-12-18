import type { ChartPeak, ChartSpec } from "./chart.ts";
import {
  fmtBytes,
  fmtHz,
  fmtInt,
  fmtNumPct,
  fmtPct,
  fmtSig,
  fmtValueUnit,
  toFiniteNumber,
} from "./format.ts";

export type Rec = Record<string, unknown>;

export function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rec(value: unknown): Rec {
  return isRecord(value) ? value : {};
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string | undefined {
  if (typeof value === "string") {
    const text = value.trim();
    return text === "" ? undefined : text;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function strList(value: unknown): string[] {
  const out: string[] = [];
  for (const item of arr(value)) {
    if (typeof item === "string") {
      const text = item.trim();
      if (text !== "") out.push(text);
      continue;
    }
    const asStr = str(item);
    if (asStr !== undefined) out.push(asStr);
  }
  return out;
}

function uniqueStrings(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (!seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

export type MetricTone = "default" | "good" | "warn" | "danger";

export interface Metric {
  label: string;
  value: string;
  hint?: string;
  tone?: MetricTone;
}

export interface NoteItem {
  label: string;
  text: string;
}

export interface OperatingInfo {
  motorTypeZh?: string;
  polePairs?: number;
  f1Hz?: number;
  rotorSpeedRpm?: number;
  syncSpeedRpm?: number;
  slip?: number;
  rotorMechHz?: number;
  slipHz?: number;
}

export interface EvidenceModel {
  featureId?: string;
  label: string;
  domain?: string;
  expectedHz?: number;
  peakHz?: number;
  errorHz?: number;
  amplitude?: number;
  unit?: string;
  ratio?: number;
  ratioRefLabel?: string;
  snr?: number;
  hit: boolean;
  core: boolean;
  method?: string;
}

export interface CandidateModel {
  rank?: number;
  faultId?: string;
  faultZh: string;
  score?: number;
  level?: string;
  levelTone: "strong" | "medium" | "weak" | "unknown";
  summary?: string;
  hitCount?: number;
  totalCount?: number;
  evidence: EvidenceModel[];
  caveats: string[];
}

export interface ChannelModel {
  index: number;
  name: string;
  unit?: string;
  metaChips: string[];
  metrics: Metric[];
  charts: ChartSpec[];
  candidates: CandidateModel[];
  notes: NoteItem[];
}

export interface DiagnosticReport {
  fileName: string;
  schemaVersion?: string;
  tool?: string;
  status?: string;
  signalType?: string;
  signalLabel: string;
  unit?: string;
  inputFile?: string;
  symptom?: string;
  operating: OperatingInfo;
  overview: Metric[];
  channels: ChannelModel[];
  warnings: string[];
  topNotes: NoteItem[];
  limitations: string[];
}

export interface FreqRow {
  id?: string;
  label: string;
  valueHz?: number;
  category?: string;
  formula?: string;
  notes?: string;
}

export interface FreqReport {
  fileName: string;
  tool?: string;
  status?: string;
  operating: OperatingInfo;
  overview: Metric[];
  rows: FreqRow[];
  warnings: string[];
  notComputed: NoteItem[];
}

export interface SniffInfo {
  keys: string[];
  byteSize?: number;
  truncated?: boolean;
  valueKind: string;
}

export type ParsedContent =
  | { kind: "empty"; fileName: string; byteSize?: number }
  | { kind: "invalid-json"; fileName: string; message: string; truncated?: boolean; byteSize?: number }
  | { kind: "non-motor"; fileName: string; info: SniffInfo }
  | {
      kind: "error-result";
      fileName: string;
      error: string;
      tool?: string;
      missing: string[];
      conflicts: string[];
    }
  | { kind: "fault-frequencies"; fileName: string; model: FreqReport }
  | { kind: "diagnostic"; fileName: string; model: DiagnosticReport };

export interface ParseMeta {
  fileName: string;
  byteSize?: number;
  truncated?: boolean;
}

const SIGNAL_ZH: Record<string, string> = {
  current: "电流",
  vibration: "振动",
  torque: "转矩",
  voltage: "电压",
};

export function signalLabel(type?: string): string {
  if (!type) return "未知信号";
  return SIGNAL_ZH[type] ?? type;
}

export const REFERENCE_ZH: Record<string, string> = {
  fundamental_amplitude: "基频幅值",
  abs_mean_torque: "平均转矩绝对值",
  ripple_rms: "转矩波动 RMS",
  raw_ac_rms: "原始振动 AC RMS",
  raw_max_peak_amplitude: "原始谱最大峰",
  envelope_spectrum_max_amplitude: "包络谱最大峰",
};

const ASSESSMENT_ZH: Record<string, string> = {
  not_determined: "未判定",
  not_evaluated: "未评估",
  requires_more_data: "需补充数据",
};

function pushMetric(
  list: Metric[],
  label: string,
  value: string | undefined,
  hint?: string,
  tone?: MetricTone,
): void {
  if (value === undefined || value === "" || value === "—") return;
  const metric: Metric = { label, value };
  if (hint) metric.hint = hint;
  if (tone) metric.tone = tone;
  list.push(metric);
}

function buildOperating(motorRaw: unknown): OperatingInfo {
  const motor = rec(motorRaw);
  const op = rec(motor.operating_point);
  const inputs = rec(motor.inputs);
  const motorType = str(op.motor_type) ?? str(inputs.motor_type) ?? str(motor.motor_type);
  const motorTypeZh =
    str(op.motor_type_zh) ??
    (motorType === "induction"
      ? "感应电机（笼型异步电机）"
      : motorType === "pmsm"
        ? "永磁同步电机（PMSM）"
        : motorType);
  const info: OperatingInfo = {
    motorTypeZh,
    polePairs: toFiniteNumber(op.pole_pairs ?? inputs.pole_pairs),
    f1Hz: toFiniteNumber(op.f1_hz ?? inputs.f1_hz),
    rotorSpeedRpm: toFiniteNumber(op.rotor_speed_rpm ?? inputs.speed_rpm),
    syncSpeedRpm: toFiniteNumber(op.sync_speed_rpm),
    slip: toFiniteNumber(op.slip),
    rotorMechHz: toFiniteNumber(op.rotor_mechanical_frequency_hz),
    slipHz: toFiniteNumber(op.slip_frequency_hz),
  };
  return info;
}

function operatingMetrics(info: OperatingInfo, extra: Metric[] = []): Metric[] {
  const metrics: Metric[] = [...extra];
  pushMetric(metrics, "电机类型", info.motorTypeZh);
  if (info.polePairs !== undefined) pushMetric(metrics, "极对数", fmtSig(info.polePairs));
  if (info.rotorSpeedRpm !== undefined) pushMetric(metrics, "转速", `${fmtSig(info.rotorSpeedRpm)} rpm`);
  if (info.syncSpeedRpm !== undefined && info.syncSpeedRpm !== info.rotorSpeedRpm) {
    pushMetric(metrics, "同步转速", `${fmtSig(info.syncSpeedRpm)} rpm`);
  }
  if (info.f1Hz !== undefined) pushMetric(metrics, "基频 f1", fmtHz(info.f1Hz, 5));
  if (info.slip !== undefined) {
    pushMetric(metrics, "转差 s", fmtSig(info.slip, 4), `${fmtPct(info.slip, 4)}`);
  }
  if (info.rotorMechHz !== undefined) pushMetric(metrics, "机械转频 f_r", fmtHz(info.rotorMechHz, 4));
  return metrics;
}

function toEvidence(raw: unknown): EvidenceModel | null {
  if (!isRecord(raw)) return null;
  const featureId = str(raw.feature_id);
  const label = str(raw.label_zh) ?? featureId ?? "特征";
  const out: EvidenceModel = {
    label,
    hit: raw.hit === true,
    core: raw.core === true,
  };
  if (featureId) out.featureId = featureId;
  const domain = str(raw.domain);
  if (domain) out.domain = domain;
  const expectedHz = toFiniteNumber(raw.expected_hz);
  if (expectedHz !== undefined) out.expectedHz = expectedHz;
  const peakHz = toFiniteNumber(raw.peak_freq_hz);
  if (peakHz !== undefined) out.peakHz = peakHz;
  const errorHz = toFiniteNumber(raw.frequency_error_hz);
  if (errorHz !== undefined) out.errorHz = errorHz;
  const amplitude = toFiniteNumber(raw.amplitude);
  if (amplitude !== undefined) out.amplitude = amplitude;
  const unit = str(raw.amplitude_unit);
  if (unit) out.unit = unit;
  const ratio = toFiniteNumber(raw.ratio);
  if (ratio !== undefined) out.ratio = ratio;
  const ref = str(raw.ratio_reference);
  if (ref) out.ratioRefLabel = REFERENCE_ZH[ref] ?? ref;
  const snr = toFiniteNumber(raw.snr);
  if (snr !== undefined) out.snr = snr;
  const method = str(raw.measurement_method);
  if (method) out.method = method;
  return out;
}

function levelTone(level?: string): CandidateModel["levelTone"] {
  if (!level) return "unknown";
  if (level.includes("强")) return "strong";
  if (level.includes("中")) return "medium";
  if (level.includes("弱")) return "weak";
  return "unknown";
}

function toCandidate(raw: unknown): CandidateModel | null {
  if (!isRecord(raw)) return null;
  const faultId = str(raw.fault_id);
  const faultZh = str(raw.fault_zh) ?? faultId;
  if (!faultZh) return null;
  const evidence = arr(raw.evidence)
    .map(toEvidence)
    .filter((e): e is EvidenceModel => e !== null);
  const countRaw = rec(raw.evidence_count);
  let hitCount = toFiniteNumber(countRaw.hit);
  let totalCount = toFiniteNumber(countRaw.total);
  if (hitCount === undefined && evidence.length > 0) {
    hitCount = evidence.filter((e) => e.hit).length;
  }
  if (totalCount === undefined && evidence.length > 0) totalCount = evidence.length;
  const level = str(raw.level);
  const candidate: CandidateModel = {
    faultZh,
    levelTone: levelTone(level),
    evidence,
    caveats: strList(raw.caveats),
  };
  const rank = toFiniteNumber(raw.rank);
  if (rank !== undefined) candidate.rank = rank;
  if (faultId) candidate.faultId = faultId;
  const score = toFiniteNumber(raw.score);
  if (score !== undefined) candidate.score = score;
  if (level) candidate.level = level;
  const summary = str(raw.summary_zh);
  if (summary) candidate.summary = summary;
  if (hitCount !== undefined) candidate.hitCount = hitCount;
  if (totalCount !== undefined) candidate.totalCount = totalCount;
  return candidate;
}

function toChartPeaks(rawList: unknown, hitFreqs: number[]): ChartPeak[] {
  const peaks: ChartPeak[] = [];
  for (const item of arr(rawList)) {
    if (!isRecord(item)) continue;
    const freq = toFiniteNumber(item.frequency_hz ?? item.frequency ?? item.freq_hz);
    const amp = toFiniteNumber(item.amplitude ?? item.amp);
    if (freq === undefined || amp === undefined || amp < 0) continue;
    const peak: ChartPeak = { frequency_hz: freq, amplitude: amp };
    const snr = toFiniteNumber(item.snr);
    if (snr !== undefined) peak.snr = snr;
    const rank = toFiniteNumber(item.rank);
    if (rank !== undefined) peak.rank = rank;
    peak.highlight = hitFreqs.some((hf) => Math.abs(hf - freq) <= Math.max(0.05, Math.abs(hf) * 1e-4));
    peaks.push(peak);
  }
  const ordered = peaks.every((p) => p.rank !== undefined)
    ? [...peaks].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
    : [...peaks].sort((a, b) => b.amplitude - a.amplitude);
  return ordered.slice(0, 12);
}

function ordersAsPeaks(ordersRaw: unknown): unknown[] {
  return arr(ordersRaw)
    .filter(isRecord)
    .filter((o) => {
      const f = toFiniteNumber(o.frequency_hz);
      const a = toFiniteNumber(o.amplitude);
      return f !== undefined && a !== undefined && a > 0;
    })
    .sort((a, b) => (toFiniteNumber(b.amplitude) ?? 0) - (toFiniteNumber(a.amplitude) ?? 0))
    .slice(0, 10);
}

function noteList(raw: unknown, label: string): NoteItem[] {
  const out: NoteItem[] = [];
  for (const item of arr(raw)) {
    if (typeof item === "string") {
      const text = item.trim();
      if (text !== "") out.push({ label, text });
      continue;
    }
    if (!isRecord(item)) continue;
    const id = str(item.fault_id) ?? str(item.item) ?? str(item.id);
    const reason = str(item.reason) ?? str(item.text) ?? "";
    const zh = str(item.fault_zh);
    const assessRaw = str(item.assessment);
    const assess = assessRaw ? (ASSESSMENT_ZH[assessRaw] ?? assessRaw) : undefined;
    const head = [zh, id ? `（${id}）` : ""].filter(Boolean).join("");
    const text = [assess ? `[${assess}]` : "", reason].filter(Boolean).join(" ");
    if (head !== "" || text !== "") {
      out.push({ label, text: `${head}${head !== "" && text !== "" ? "：" : ""}${text}` });
    }
  }
  return out;
}

function dedupeNotes(notes: NoteItem[]): NoteItem[] {
  const seen = new Set<string>();
  const out: NoteItem[] = [];
  for (const note of notes) {
    const key = `${note.label}|${note.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(note);
  }
  return out;
}

function channelMetaChips(ch: Rec, sampling: Rec, toleranceHz?: number, unit?: string): string[] {
  const chips: string[] = [];
  if (unit) chips.push(`单位 ${unit}`);
  const fs = toFiniteNumber(sampling.fs_hz);
  if (fs !== undefined) chips.push(`采样率 ${fmtHz(fs, 5)}`);
  const n = toFiniteNumber(sampling.n_samples);
  if (n !== undefined) chips.push(`点数 ${fmtInt(n)}`);
  const dur = toFiniteNumber(sampling.duration_s);
  if (dur !== undefined) chips.push(`时长 ${fmtSig(dur, 4)} s`);
  const ray = toFiniteNumber(sampling.rayleigh_resolution_hz);
  if (ray !== undefined) chips.push(`Rayleigh ${fmtHz(ray, 4)}`);
  if (toleranceHz !== undefined) chips.push(`容差 ±${fmtSig(toleranceHz, 4)} Hz`);
  if (sampling.time_uniform === false) chips.push("时间列非均匀");
  const fsSource = str(sampling.fs_source);
  if (fsSource === "time_column") chips.push("采样率由 time 列推断");
  void ch;
  return chips;
}

function channelMetrics(ch: Rec, analysis: Rec, signalType: string | undefined, unit: string | undefined): Metric[] {
  const metrics: Metric[] = [];
  const raw = rec(ch.raw_stats);
  pushMetric(metrics, "信号 RMS", fmtValueUnit(raw.rms, unit));
  pushMetric(metrics, "去均值前平均值", fmtValueUnit(raw.mean, unit));

  if (signalType === "current") {
    const fund = rec(analysis.fundamental);
    pushMetric(metrics, "基频幅值", fmtValueUnit(fund.amplitude, fund.amplitude_unit ?? unit));
    pushMetric(metrics, "基频 SNR", fmtSig(fund.snr));
    if (typeof fund.reliable === "boolean") {
      pushMetric(metrics, "基频可信", fund.reliable ? "是" : "否", fund.reliable ? undefined : "基频分量未达可信阈值");
    }
    const zoc = rec(analysis.zero_offset_check);
    if ("raw_mean" in zoc) pushMetric(metrics, "零偏: 原始均值", fmtValueUnit(zoc.raw_mean, unit));
    if ("offset_ratio" in zoc) pushMetric(metrics, "零偏比", fmtPct(zoc.offset_ratio));
    if (typeof zoc.flagged === "boolean") {
      pushMetric(
        metrics,
        "零偏检查",
        zoc.flagged ? "触发，需复核" : "未触发",
        zoc.flagged ? "非零均值可能来自传感器偏置，也可能来自真实直流分量或窗口截断" : undefined,
        zoc.flagged ? "warn" : "good",
      );
    }
  } else if (signalType === "vibration") {
    const rawSpec = rec(analysis.raw_spectrum);
    const env = rec(analysis.envelope_analysis);
    pushMetric(
      metrics,
      "原始振动 AC RMS",
      fmtValueUnit(rawSpec.raw_ac_rms ?? rawSpec.reference_amplitude, unit),
    );
    pushMetric(metrics, "包络 RMS", fmtValueUnit(env.envelope_rms, unit));
    pushMetric(metrics, "包络参考幅值", fmtValueUnit(env.reference_amplitude, unit));
    if (Array.isArray(env.band_hz)) {
      const band = env.band_hz.map((x) => toFiniteNumber(x)).filter((x): x is number => x !== undefined);
      if (band.length === 2) {
        pushMetric(metrics, "包络频带", `${fmtSig(band[0], 4)}–${fmtSig(band[1], 4)} Hz`);
      }
    } else if ("band_hz" in env && env.band_hz === null) {
      pushMetric(metrics, "包络频带", "全频带", "未指定带通频带，使用全频带 Hilbert 包络");
    }
    pushMetric(metrics, "包络分析上限", fmtHz(env.max_frequency_hz));
  } else if (signalType === "torque") {
    const ts = rec(analysis.torque_stats);
    pushMetric(metrics, "转矩波动 RMS", fmtValueUnit(ts.ripple_rms, ts.amplitude_unit ?? unit));
    if ("ripple_rate_pct" in ts) pushMetric(metrics, "转矩波动率", fmtNumPct(ts.ripple_rate_pct));
    const elec = rec(analysis.electrical_orders);
    if ("thd_pct" in elec) {
      const isNull = elec.thd_pct === null || elec.thd_pct === undefined;
      pushMetric(
        metrics,
        "电频率 THD",
        isNull ? "未计算" : fmtNumPct(elec.thd_pct),
        isNull ? "1× 分量未达可信阈值，THD 无意义" : str(elec.base_label),
      );
    }
    const mech = rec(analysis.mechanical_orders);
    if ("thd_pct" in mech) {
      const isNull = mech.thd_pct === null || mech.thd_pct === undefined;
      pushMetric(
        metrics,
        "机械阶次 THD",
        isNull ? "未计算" : fmtNumPct(mech.thd_pct),
        isNull ? "1× 分量未达可信阈值，THD 无意义" : str(mech.base_label),
      );
    }
  } else if (signalType === "voltage") {
    const harm = rec(analysis.harmonics);
    if ("thd_pct" in harm) {
      const isNull = harm.thd_pct === null || harm.thd_pct === undefined;
      pushMetric(metrics, "电压谐波 THD", isNull ? "未计算" : fmtNumPct(harm.thd_pct), str(harm.thd_note));
    }
    pushMetric(metrics, "谐波基频", fmtHz(harm.base_frequency_hz));
    const computed = toFiniteNumber(harm.max_order_computed);
    if (computed !== undefined) {
      pushMetric(
        metrics,
        "谐波阶次",
        `${fmtSig(computed)} 阶`,
        harm.nyquist_limited === true ? "受 Nyquist 频率限制" : undefined,
      );
    }
  }
  return metrics;
}

function channelCharts(ch: Rec, analysis: Rec, signalType: string | undefined, label: string, unit: string | undefined, hitFreqs: number[]): ChartSpec[] {
  const charts: ChartSpec[] = [];
  if (signalType === "vibration") {
    const rawSpec = rec(analysis.raw_spectrum);
    const rawPeaksList = arr(rawSpec.top_peaks).length > 0 ? rawSpec.top_peaks : ch.top_peaks;
    const rawPeaks = toChartPeaks(rawPeaksList, hitFreqs);
    charts.push({
      title: "原始谱峰值",
      subtitle: "按幅值排序；命中候选证据的峰以强调色标出",
      unit,
      peaks: rawPeaks,
    });
    const env = rec(analysis.envelope_analysis);
    const envPeaks = toChartPeaks(env.top_peaks, hitFreqs);
    if (envPeaks.length > 0) {
      let bandText = "全频带 Hilbert 包络";
      if (Array.isArray(env.band_hz)) {
        const band = env.band_hz.map((x) => toFiniteNumber(x)).filter((x): x is number => x !== undefined);
        if (band.length === 2) bandText = `带通 ${fmtSig(band[0], 4)}–${fmtSig(band[1], 4)} Hz`;
      }
      const maxF = toFiniteNumber(env.max_frequency_hz);
      charts.push({
        title: "包络谱峰值",
        subtitle: `${bandText}${maxF !== undefined ? ` · 分析上限 ${fmtSig(maxF, 4)} Hz` : ""}`,
        unit,
        peaks: envPeaks,
      });
    }
    return charts;
  }

  let peaksList: unknown[] = arr(ch.top_peaks);
  if (peaksList.length === 0) {
    const harmonics = rec(analysis.harmonics);
    const elec = rec(analysis.electrical_orders);
    const mech = rec(analysis.mechanical_orders);
    if (arr(harmonics.orders).length > 0) peaksList = ordersAsPeaks(harmonics.orders);
    else if (arr(elec.orders).length > 0) peaksList = ordersAsPeaks(elec.orders);
    else if (arr(mech.orders).length > 0) peaksList = ordersAsPeaks(mech.orders);
  }
  charts.push({
    title: `${label}频谱峰值`,
    subtitle: "按幅值排序；命中候选证据的峰以强调色标出",
    unit,
    peaks: toChartPeaks(peaksList, hitFreqs),
  });
  return charts;
}

function buildChannel(raw: unknown, index: number, signalType: string | undefined, topUnit: string | undefined): ChannelModel | null {
  if (!isRecord(raw)) return null;
  const ch = raw;
  const analysis = rec(ch.analysis);
  const sampling = rec(ch.sampling);
  const unit = str(ch.unit) ?? topUnit;
  const name = str(ch.name) ?? `通道 ${index + 1}`;
  const toleranceHz = toFiniteNumber(ch.tolerance_hz);

  const candidateModels: CandidateModel[] = [];
  arr(ch.candidates).forEach((item) => {
    const model = toCandidate(item);
    if (model) candidateModels.push(model);
  });
  candidateModels.sort((a, b) => {
    if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank;
    const scoreDiff = (b.score ?? -Infinity) - (a.score ?? -Infinity);
    return scoreDiff;
  });
  candidateModels.forEach((c, i) => {
    if (c.rank === undefined) c.rank = i + 1;
  });

  const hitFreqs: number[] = [];
  for (const cand of candidateModels) {
    for (const ev of cand.evidence) {
      if (ev.hit && ev.peakHz !== undefined) hitFreqs.push(ev.peakHz);
    }
  }

  const notes: NoteItem[] = dedupeNotes([
    ...noteList(ch.not_evaluated, "未评估"),
    ...noteList(analysis.not_evaluated, "未评估"),
    ...noteList(analysis.non_frequency_faults, "非频率类故障"),
    ...noteList(ch.observations, "说明"),
  ]);

  return {
    index,
    name,
    unit,
    metaChips: channelMetaChips(ch, sampling, toleranceHz, unit),
    metrics: channelMetrics(ch, analysis, signalType, unit),
    charts: channelCharts(ch, analysis, signalType, signalLabel(signalType).replace("信号", ""), unit, hitFreqs),
    candidates: candidateModels,
    notes,
  };
}

function buildDiagnostic(data: Rec, meta: ParseMeta): DiagnosticReport {
  const fileName = meta.fileName;
  const signalType = str(data.signal_type);
  const unit = str(data.unit);
  const motor = rec(data.motor);
  const operating = buildOperating(motor);
  const channelsRaw = arr(data.channels);
  const channels: ChannelModel[] = [];
  channelsRaw.forEach((item, index) => {
    const model = buildChannel(item, index, signalType, unit);
    if (model) channels.push(model);
  });

  const overview = operatingMetrics(operating, [
    { label: "通道数", value: fmtInt(channels.length) },
  ]);
  pushMetric(overview, "信号类型", signalLabel(signalType), signalType);
  if (unit) pushMetric(overview, "幅值单位", unit);

  const warnings = uniqueStrings([
    ...strList(data.warnings),
    ...strList(motor.warnings),
  ]);
  const topNotes: NoteItem[] = dedupeNotes([
    ...noteList(motor.not_computed, "特征频率未计算"),
    ...strList(data.missing_inputs).map((text) => ({ label: "缺失输入", text })),
  ]);

  const limitations = uniqueStrings([
    ...strList(data.limitations),
    ...channelsRaw.flatMap((ch) => (isRecord(ch) ? strList(ch.limitations) : [])),
  ]);

  const report: DiagnosticReport = {
    fileName,
    signalLabel: signalLabel(signalType),
    operating,
    overview,
    channels,
    warnings,
    topNotes,
    limitations,
  };
  const schemaVersion = str(data.schema_version);
  if (schemaVersion) report.schemaVersion = schemaVersion;
  const tool = str(data.tool);
  if (tool) report.tool = tool;
  const status = str(data.status);
  if (status) report.status = status;
  if (signalType) report.signalType = signalType;
  if (unit) report.unit = unit;
  const inputFile = str(data.input_file);
  if (inputFile) report.inputFile = inputFile;
  const symptom = str(data.symptom);
  if (symptom) report.symptom = symptom;
  return report;
}

function buildFreqReport(data: Rec, meta: ParseMeta): FreqReport {
  const operating = buildOperating({
    operating_point: data.operating_point,
    inputs: data.inputs,
    motor_type: rec(data.inputs).motor_type,
  });
  const rows: FreqRow[] = [];
  for (const item of arr(data.characteristic_frequencies)) {
    if (!isRecord(item)) continue;
    const id = str(item.id);
    const label = str(item.label_zh) ?? id;
    if (!label) continue;
    const row: FreqRow = { label };
    if (id) row.id = id;
    const valueHz = toFiniteNumber(item.value_hz);
    if (valueHz !== undefined) row.valueHz = valueHz;
    const category = str(item.category);
    if (category) row.category = category;
    const formula = str(item.formula);
    if (formula) row.formula = formula;
    const notes = str(item.notes);
    if (notes) row.notes = notes;
    rows.push(row);
  }
  const overview = operatingMetrics(operating, [{ label: "特征频率条目", value: fmtInt(rows.length) }]);
  const warnings = uniqueStrings([...strList(data.warnings), ...strList(rec(data.motor).warnings)]);
  const notComputed = dedupeNotes([
    ...noteList(data.not_computed, "未计算"),
    ...noteList(rec(data.motor).not_computed, "未计算"),
  ]);
  const report: FreqReport = {
    fileName: meta.fileName,
    operating,
    overview,
    rows,
    warnings,
    notComputed,
  };
  const tool = str(data.tool);
  if (tool) report.tool = tool;
  const status = str(data.status);
  if (status) report.status = status;
  return report;
}

function valueKind(value: unknown): string {
  if (Array.isArray(value)) return "数组";
  if (value === null) return "null";
  return typeof value === "object" ? "对象" : typeof value;
}

export function parseContent(text: string, meta: ParseMeta): ParsedContent {
  const fileName = meta.fileName;
  const base = meta.byteSize !== undefined ? { byteSize: meta.byteSize } : {};
  if (text.trim() === "") {
    return { kind: "empty", fileName, ...base };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const result: ParsedContent = { kind: "invalid-json", fileName, message, ...base };
    if (meta.truncated) result.truncated = true;
    return result;
  }

  if (!isRecord(parsed)) {
    return {
      kind: "non-motor",
      fileName,
      info: { keys: [], valueKind: valueKind(parsed), ...base, truncated: meta.truncated },
    };
  }

  const data = parsed;
  const tool = str(data.tool) ?? "";
  const status = str(data.status);

  if (
    status === "error" &&
    (tool.includes("motor-test-diagnostics") || "error" in data || "missing_inputs" in data || "conflicts" in data)
  ) {
    const errOut: ParsedContent = {
      kind: "error-result",
      fileName,
      error: str(data.error) ?? "诊断脚本返回错误（未提供错误信息）",
      missing: strList(data.missing_inputs),
      conflicts: strList(data.conflicts),
    };
    if (tool) (errOut as Extract<ParsedContent, { kind: "error-result" }>).tool = tool;
    return errOut;
  }

  const hasChannels = Array.isArray(data.channels);
  const looksDiagnostic =
    tool.includes("spectrum_analyze") ||
    (hasChannels &&
      (str(data.signal_type) !== undefined ||
        tool.includes("motor-test-diagnostics") ||
        "parameters" in data ||
        "schema_version" in data));
  if (looksDiagnostic) {
    return { kind: "diagnostic", fileName, model: buildDiagnostic(data, meta) };
  }

  if (tool.includes("fault_frequencies") || Array.isArray(data.characteristic_frequencies)) {
    return { kind: "fault-frequencies", fileName, model: buildFreqReport(data, meta) };
  }

  return {
    kind: "non-motor",
    fileName,
    info: {
      keys: Object.keys(data).slice(0, 24),
      valueKind: "对象",
      ...base,
      truncated: meta.truncated,
    },
  };
}

export function formatFileSizeHint(info: SniffInfo): string {
  if (info.byteSize === undefined) return "";
  return fmtBytes(info.byteSize);
}
