import { renderChartCard } from "./chart.ts";
import { escapeHtml } from "./escape.ts";
import { clamp01, fmtBytes, fmtHz, fmtPct, fmtSig, fmtSignedHz, fmtValueUnit } from "./format.ts";
import type {
  CandidateModel,
  ChannelModel,
  DiagnosticReport,
  FreqReport,
  Metric,
  NoteItem,
  ParsedContent,
} from "./model.ts";

export const WIDGET_VERSION = "0.1.0";

export function safeColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const text = value.trim();
  if (text === "" || text.length > 64) return fallback;
  if (/^#[0-9a-fA-F]{3,8}$/.test(text)) return text;
  if (/^[a-zA-Z]{3,24}$/.test(text)) return text;
  if (/^rgba?\(\s*[\d.]+%?\s*(,\s*[\d.]+%?\s*){2,3}\)$/.test(text)) return text;
  if (/^hsla?\(\s*[\d.]+(?:deg)?\s*(,\s*[\d.]+%?\s*){2,3}\)$/.test(text)) return text;
  return fallback;
}

export function describeReadFailure(reason: string): string {
  switch (reason) {
    case "permission-denied":
      return "当前预览没有获得读取该文件的权限（files.read）。";
    case "resource-limit":
      return "读取请求超出宿主授予的额度或大小限制。";
    case "timeout":
      return "读取文件超时。";
    case "unsupported":
      return "当前宿主不支持读取该文件。";
    case "invalid-reference":
      return "文件引用无效或已失效，请重新打开该文件。";
    case "revision-conflict":
      return "文件在读取过程中发生了变化，请重新打开预览。";
    case "internal-error":
      return "宿主内部错误导致读取失败。";
    case "render-state-error":
      return "宿主未能准备该文件的预览请求。";
    case "invalid-encoding":
      return "文件内容编码异常，无法解码为文本。";
    case "exception":
      return "读取文件时发生异常。";
    default:
      return "无法读取文件内容。";
  }
}

export interface ReadErrorInfo {
  fileName?: string;
  reason: string;
  message?: string;
  retryable?: boolean;
  canRetry?: boolean;
}

const DEFAULT_DISCLAIMER =
  "诊断辅助声明：本页仅把诊断结果 JSON 渲染为可视化报告，匹配分是证据加权排序而非故障概率；结果仅作辅助分析，不替代标准试验、解体检查与专家结论。";

const FIXED_LIMITATION =
  "本工具仅辅助分析，不替代标准试验、解体检查与专家结论；请遵守现场电气与旋转机械安全规程。";

export const WIDGET_CSS = `
* { box-sizing: border-box; }
html, body { height: 100%; min-height: 0; margin: 0; }
body { font-family: system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; overflow: hidden; background: var(--mr-bg, #ffffff); color: var(--mr-fg, #17212b); }
.mr-root { height: 100%; min-height: 0; min-width: 0; overflow: auto; background: var(--mr-bg, #ffffff); color: var(--mr-fg, #17212b); }
.mr-root button { font: inherit; }
.mr { max-width: 1000px; margin: 0 auto; padding: 16px 18px 28px; display: flex; flex-direction: column; gap: 14px; line-height: 1.55; font-size: 14px; }
.mr h1, .mr h2, .mr h3, .mr h4, .mr p { margin: 0; }
.mr code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; background: rgba(127, 127, 127, 0.14); border-radius: 4px; padding: 1px 5px; word-break: break-all; }
.mr-muted { color: var(--mr-muted-fg, #5b6673); }
.mr-head { display: flex; flex-direction: column; gap: 8px; }
.mr-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.mr-file { font-size: 19px; font-weight: 650; word-break: break-all; }
.mr-badge { display: inline-block; font-size: 12px; font-weight: 600; padding: 2px 9px; border-radius: 999px; background: rgba(37, 99, 235, 0.13); color: inherit; border: 1px solid rgba(37, 99, 235, 0.35); white-space: nowrap; }
.mr-badge-muted { background: rgba(127, 127, 127, 0.12); border-color: var(--mr-border, #dbe1e8); }
.mr-badge-danger { background: rgba(192, 57, 43, 0.14); border-color: rgba(192, 57, 43, 0.45); }
.mr-symptom { color: var(--mr-fg, #17212b); }
.mr-meta { display: flex; flex-wrap: wrap; gap: 6px; font-size: 12px; color: var(--mr-muted-fg, #5b6673); }
.mr-disclaimer { border: 1px solid rgba(217, 119, 6, 0.5); background: rgba(217, 119, 6, 0.12); border-radius: 10px; padding: 10px 14px; font-size: 13px; }
.mr-card { border: 1px solid var(--mr-border, #dbe1e8); border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.mr-card-danger { border-color: rgba(192, 57, 43, 0.55); background: rgba(192, 57, 43, 0.08); }
.mr-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 10px; }
.mr-metric { border: 1px solid var(--mr-border, #dbe1e8); border-radius: 10px; padding: 9px 12px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.mr-metric-label { font-size: 11.5px; color: var(--mr-muted-fg, #5b6673); }
.mr-metric-value { font-size: 16px; font-weight: 650; word-break: break-word; }
.mr-metric-hint { font-size: 11px; color: var(--mr-muted-fg, #5b6673); word-break: break-word; }
.mr-metric-warn { border-color: rgba(217, 119, 6, 0.55); background: rgba(217, 119, 6, 0.08); }
.mr-metric-good { border-color: rgba(22, 163, 74, 0.45); }
.mr-metric-danger { border-color: rgba(192, 57, 43, 0.55); background: rgba(192, 57, 43, 0.08); }
.mr-channel { display: flex; flex-direction: column; gap: 12px; border-top: 1px solid var(--mr-border, #dbe1e8); padding-top: 14px; }
.mr-channel-head { display: flex; flex-direction: column; gap: 6px; }
.mr-channel-head h2 { font-size: 16px; }
.mr-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.mr-chip { font-size: 11.5px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--mr-border, #dbe1e8); color: var(--mr-muted-fg, #5b6673); white-space: nowrap; }
.mr-charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.mr-chart-card { margin: 0; border: 1px solid var(--mr-border, #dbe1e8); border-radius: 10px; padding: 10px 12px; min-width: 0; }
.mr-chart-card figcaption { margin-bottom: 4px; }
.mr-chart-card h4 { font-size: 13.5px; }
.mr-chart-sub { font-size: 11.5px; color: var(--mr-muted-fg, #5b6673); }
.mr-chart { display: block; width: 100%; height: auto; }
.mr-grid { stroke: var(--mr-border, #dbe1e8); stroke-width: 1; }
.mr-axis { fill: var(--mr-muted-fg, #5b6673); font-size: 10.5px; font-family: inherit; }
.mr-axis-sub { font-size: 9px; }
.mr-bar { fill: var(--mr-primary, #0b6bcb); }
.mr-bar-hit { fill: #d97706; }
.mr-value { fill: var(--mr-fg, #17212b); font-size: 10px; font-family: inherit; }
.mr-chart-empty { font-size: 12px; color: var(--mr-muted-fg, #5b6673); padding: 12px 0; }
.mr-section-title { font-size: 15px; margin-top: 2px; }
.mr-cands { display: flex; flex-direction: column; gap: 10px; }
.mr-cand { border: 1px solid var(--mr-border, #dbe1e8); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.mr-cand[data-level="strong"] { border-left: 4px solid #d97706; }
.mr-cand[data-level="medium"] { border-left: 4px solid #0b6bcb; }
.mr-cand[data-level="weak"] { border-left: 4px solid var(--mr-border, #dbe1e8); }
.mr-cand-head { display: flex; gap: 10px; align-items: flex-start; flex-wrap: wrap; }
.mr-rank { flex: 0 0 auto; font-weight: 700; font-size: 13px; border-radius: 8px; padding: 2px 8px; background: rgba(127, 127, 127, 0.14); }
.mr-cand-title { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.mr-cand-name { font-weight: 650; font-size: 15px; word-break: break-word; }
.mr-level { align-self: flex-start; font-size: 11.5px; padding: 1px 8px; border-radius: 999px; border: 1px solid var(--mr-border, #dbe1e8); }
.mr-level-strong { background: rgba(217, 119, 6, 0.15); border-color: rgba(217, 119, 6, 0.55); }
.mr-level-medium { background: rgba(37, 99, 235, 0.12); border-color: rgba(37, 99, 235, 0.4); }
.mr-level-weak { background: rgba(127, 127, 127, 0.12); }
.mr-score { flex: 0 0 auto; display: flex; flex-direction: column; gap: 2px; min-width: 120px; }
.mr-score-num { font-size: 17px; font-weight: 700; }
.mr-score-label { font-size: 11px; color: var(--mr-muted-fg, #5b6673); }
.mr-scorebar { height: 6px; border-radius: 999px; background: rgba(127, 127, 127, 0.2); overflow: hidden; margin-top: 3px; }
.mr-scorefill { height: 100%; background: var(--mr-primary, #0b6bcb); border-radius: 999px; }
.mr-summary { font-size: 13px; }
.mr-ev-list { display: flex; flex-direction: column; gap: 6px; }
.mr-ev { border: 1px solid var(--mr-border, #dbe1e8); border-radius: 8px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
.mr-ev-miss { opacity: 0.72; }
.mr-ev-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 13px; }
.mr-ev-mark { font-weight: 700; }
.mr-ev-hit .mr-ev-mark { color: #16a34a; }
.mr-ev-miss .mr-ev-mark { color: var(--mr-muted-fg, #5b6673); }
.mr-ev-label { font-weight: 600; }
.mr-tag { font-size: 10.5px; padding: 0 6px; border-radius: 999px; border: 1px solid rgba(217, 119, 6, 0.5); background: rgba(217, 119, 6, 0.12); }
.mr-ev-grid { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; color: var(--mr-muted-fg, #5b6673); }
.mr-ev-grid span { word-break: break-word; }
.mr-caveats { font-size: 12px; color: var(--mr-muted-fg, #5b6673); }
.mr-caveats ul { margin: 4px 0 0; padding-left: 18px; }
.mr-notes { display: flex; flex-direction: column; gap: 8px; }
.mr-note-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.mr-note { display: flex; gap: 8px; flex-wrap: wrap; align-items: baseline; font-size: 12.5px; border: 1px solid var(--mr-border, #dbe1e8); border-radius: 8px; padding: 6px 9px; }
.mr-note-label { flex: 0 0 auto; font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px; background: rgba(127, 127, 127, 0.14); }
.mr-note-text { flex: 1 1 240px; min-width: 0; word-break: break-word; }
.mr-empty-note { border: 1px dashed var(--mr-border, #dbe1e8); border-radius: 10px; padding: 12px 14px; font-size: 13px; color: var(--mr-muted-fg, #5b6673); }
.mr-limitations { border: 1px solid rgba(217, 119, 6, 0.45); border-radius: 10px; padding: 12px 16px; display: flex; flex-direction: column; gap: 8px; }
.mr-limitations h2 { font-size: 14.5px; }
.mr-limitations ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
.mr-fixed-note { font-size: 12.5px; font-weight: 600; }
.mr-footer { font-size: 11px; color: var(--mr-muted-fg, #5b6673); text-align: center; padding-top: 4px; }
.mr-loading { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 48px 16px; color: var(--mr-muted-fg, #5b6673); }
.mr-spinner { width: 22px; height: 22px; border-radius: 50%; border: 2.5px solid rgba(127, 127, 127, 0.3); border-top-color: var(--mr-primary, #0b6bcb); animation: mr-spin 0.9s linear infinite; }
@keyframes mr-spin { to { transform: rotate(360deg); } }
.mr-btn { align-self: flex-start; cursor: pointer; border: 1px solid var(--mr-primary, #0b6bcb); background: var(--mr-primary, #0b6bcb); color: #ffffff; border-radius: 8px; padding: 6px 14px; font-size: 13px; }
.mr-btn:hover { opacity: 0.9; }
.mr-freq-list { display: flex; flex-direction: column; gap: 6px; }
.mr-freq-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; border: 1px solid var(--mr-border, #dbe1e8); border-radius: 8px; padding: 7px 10px; }
.mr-freq-label { font-weight: 600; flex: 1 1 200px; min-width: 0; }
.mr-freq-value { font-weight: 700; white-space: nowrap; }
.mr-freq-formula { flex: 1 0 100%; font-size: 12px; color: var(--mr-muted-fg, #5b6673); word-break: break-word; }
.mr-freq-notes { flex: 1 0 100%; font-size: 12px; color: var(--mr-muted-fg, #5b6673); word-break: break-word; }
@media (max-width: 520px) {
  .mr { padding: 12px 12px 22px; }
  .mr-charts { grid-template-columns: 1fr; }
  .mr-metrics { grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); }
}
`;

function esc(value: unknown): string {
  return escapeHtml(value);
}

function renderFooter(): string {
  return `<footer class="mr-footer">由 motor-report-preview v${esc(WIDGET_VERSION)} 渲染 · 仅做结构化展示，未改写任何数值</footer>`;
}

function renderDisclaimer(): string {
  return `<div class="mr-disclaimer" role="note">${esc(DEFAULT_DISCLAIMER)}</div>`;
}

function renderMetricCards(metrics: Metric[]): string {
  if (metrics.length === 0) return "";
  const cards = metrics.map((m) => {
    const tone = m.tone && m.tone !== "default" ? ` mr-metric-${m.tone}` : "";
    const hint = m.hint ? `<span class="mr-metric-hint">${esc(m.hint)}</span>` : "";
    return (
      `<div class="mr-metric${tone}">` +
      `<span class="mr-metric-label">${esc(m.label)}</span>` +
      `<span class="mr-metric-value">${esc(m.value)}</span>${hint}` +
      `</div>`
    );
  });
  return `<div class="mr-metrics">${cards.join("")}</div>`;
}

function renderNotes(notes: NoteItem[], title: string): string {
  if (notes.length === 0) return "";
  const items = notes.map(
    (n) =>
      `<li class="mr-note"><span class="mr-note-label">${esc(n.label)}</span><span class="mr-note-text">${esc(n.text)}</span></li>`,
  );
  return (
    `<div class="mr-notes"><h4 class="mr-section-title">${esc(title)}</h4>` +
    `<ul class="mr-note-list">${items.join("")}</ul></div>`
  );
}

function renderEvidence(candidate: CandidateModel): string {
  if (candidate.evidence.length === 0) return "";
  const rows = candidate.evidence.map((ev) => {
    const cls = ev.hit ? "mr-ev mr-ev-hit" : "mr-ev mr-ev-miss";
    const mark = ev.hit ? "✓ 命中" : "✗ 未命中";
    const coreTag = ev.core ? `<span class="mr-tag">核心特征</span>` : "";
    const idCode = ev.featureId ? `<code>${esc(ev.featureId)}</code>` : "";
    const freqBits: string[] = [];
    if (ev.expectedHz !== undefined || ev.peakHz !== undefined) {
      const expected = ev.expectedHz !== undefined ? fmtHz(ev.expectedHz, 6) : "—";
      const measured = ev.peakHz !== undefined ? fmtHz(ev.peakHz, 6) : "—";
      const err = ev.errorHz !== undefined ? `（偏差 ${fmtSignedHz(ev.errorHz)}）` : "";
      freqBits.push(`理论 ${expected} → 实测 ${measured}${err}`);
    }
    const ampBits: string[] = [];
    if (ev.amplitude !== undefined) ampBits.push(`幅值 ${fmtValueUnit(ev.amplitude, ev.unit)}`);
    if (ev.snr !== undefined) ampBits.push(`SNR ${fmtSig(ev.snr)}`);
    const ratioBits: string[] = [];
    if (ev.ratio !== undefined) {
      const ref = ev.ratioRefLabel ? `（参考：${ev.ratioRefLabel}）` : "";
      ratioBits.push(`占比 ${fmtPct(ev.ratio)}${ref}`);
    }
    const grid = [...freqBits, ...ampBits, ...ratioBits].map((t) => `<span>${esc(t)}</span>`).join("");
    return (
      `<div class="${cls}">` +
      `<div class="mr-ev-head"><span class="mr-ev-mark">${mark}</span>` +
      `<span class="mr-ev-label">${esc(ev.label)}</span>${coreTag}${idCode}</div>` +
      (grid ? `<div class="mr-ev-grid">${grid}</div>` : "") +
      `</div>`
    );
  });
  return `<div class="mr-ev-list">${rows.join("")}</div>`;
}

function renderCandidate(candidate: CandidateModel): string {
  const rank = candidate.rank !== undefined ? `#${esc(fmtSig(candidate.rank, 4))}` : "#—";
  const id = candidate.faultId ? ` <code>${esc(candidate.faultId)}</code>` : "";
  const level = candidate.level
    ? `<span class="mr-level mr-level-${candidate.levelTone}">${esc(candidate.level)}</span>`
    : "";
  const scoreText = candidate.score !== undefined ? fmtSig(candidate.score, 4) : "—";
  const width = candidate.score !== undefined ? (clamp01(candidate.score) * 100).toFixed(1) : "0";
  const evCount =
    candidate.hitCount !== undefined && candidate.totalCount !== undefined
      ? ` · 证据 ${esc(fmtSig(candidate.hitCount))}/${esc(fmtSig(candidate.totalCount))}`
      : "";
  const summary = candidate.summary ? `<p class="mr-summary">${esc(candidate.summary)}</p>` : "";
  const caveats = candidate.caveats.length
    ? `<div class="mr-caveats"><strong>备注与提醒</strong><ul>${candidate.caveats
        .map((c) => `<li>${esc(c)}</li>`)
        .join("")}</ul></div>`
    : "";
  return (
    `<article class="mr-cand" data-level="${candidate.levelTone}">` +
    `<div class="mr-cand-head">` +
    `<span class="mr-rank">${rank}</span>` +
    `<div class="mr-cand-title"><div class="mr-cand-name">${esc(candidate.faultZh)}${id}</div>${level}</div>` +
    `<div class="mr-score"><span class="mr-score-num">${esc(scoreText)}</span>` +
    `<span class="mr-score-label">匹配分${evCount}</span>` +
    `<div class="mr-scorebar"><div class="mr-scorefill" style="width:${width}%"></div></div></div>` +
    `</div>` +
    summary +
    renderEvidence(candidate) +
    caveats +
    `</article>`
  );
}

function renderChannel(channel: ChannelModel): string {
  const chips = channel.metaChips.map((c) => `<span class="mr-chip">${esc(c)}</span>`).join("");
  const charts = channel.charts.length
    ? `<div class="mr-charts">${channel.charts.map(renderChartCard).join("")}</div>`
    : "";
  const candidates = channel.candidates.length
    ? `<div class="mr-cands">${channel.candidates.map(renderCandidate).join("")}</div>`
    : `<div class="mr-empty-note">未发现达到阈值的故障候选。这不表示设备正常；请查看下方未评估项与局限声明，必要时补充测点或调整阈值后复测。</div>`;
  return (
    `<section class="mr-channel">` +
    `<div class="mr-channel-head"><h2>通道 ${esc(channel.name)}</h2><div class="mr-chips">${chips}</div></div>` +
    renderMetricCards(channel.metrics) +
    charts +
    `<h3 class="mr-section-title">候选故障（${channel.candidates.length}）</h3>` +
    candidates +
    renderNotes(channel.notes, "未评估项与说明") +
    `</section>`
  );
}

export function renderReportHtml(model: DiagnosticReport): string {
  const metaParts: string[] = [];
  if (model.tool) metaParts.push(`工具 <code>${esc(model.tool)}</code>`);
  if (model.schemaVersion) metaParts.push(`schema <code>${esc(model.schemaVersion)}</code>`);
  if (model.status) metaParts.push(`状态 <code>${esc(model.status)}</code>`);
  if (model.inputFile) metaParts.push(`输入文件 <code>${esc(model.inputFile)}</code>`);
  metaParts.push(`文件 <code>${esc(model.fileName)}</code>`);
  const symptom = model.symptom
    ? `<p class="mr-symptom">现象：${esc(model.symptom)}</p>`
    : `<p class="mr-symptom mr-muted">未提供现象描述</p>`;
  const warnings =
    model.warnings.length > 0
      ? renderNotes(
          model.warnings.map((text) => ({ label: "提示", text })),
          "解析提示",
        )
      : "";
  const channels = model.channels.length
    ? model.channels.map(renderChannel).join("")
    : `<div class="mr-card"><h2 class="mr-section-title">未找到通道数据</h2><p class="mr-muted">结果 JSON 中没有可用的 channels 数组；可能是缺字段或旧版本结构。请查看下方提示，或回到诊断脚本重新生成完整结果。</p></div>`;
  const topNotes = renderNotes(model.topNotes, "未评估项与缺失输入");
  const limitations = model.limitations.length
    ? model.limitations.map((l) => `<li>${esc(l)}</li>`).join("")
    : `<li>结果文件未附带局限声明；请以诊断工具约定与现场规程为准。</li>`;
  return (
    `<div class="mr" data-kind="diagnostic">` +
    `<header class="mr-head">` +
    `<div class="mr-title-row"><span class="mr-app-title mr-file">电机诊断报告预览</span>` +
    `<span class="mr-badge">${esc(model.signalLabel)}</span>` +
    (model.unit ? `<span class="mr-badge mr-badge-muted">单位 ${esc(model.unit)}</span>` : "") +
    `</div>` +
    `<h1 class="mr-file">${esc(model.fileName)}</h1>` +
    symptom +
    `<div class="mr-meta">${metaParts.join(" · ")}</div>` +
    `</header>` +
    renderDisclaimer() +
    renderMetricCards(model.overview) +
    warnings +
    channels +
    topNotes +
    `<section class="mr-limitations"><h2>局限与免责声明</h2><ul>${limitations}</ul><p class="mr-fixed-note">${esc(FIXED_LIMITATION)}</p></section>` +
    renderFooter() +
    `</div>`
  );
}

function renderFreqReportHtml(model: FreqReport): string {
  const metaParts: string[] = [];
  if (model.tool) metaParts.push(`工具 <code>${esc(model.tool)}</code>`);
  if (model.status) metaParts.push(`状态 <code>${esc(model.status)}</code>`);
  metaParts.push(`文件 <code>${esc(model.fileName)}</code>`);
  const rows = model.rows.length
    ? model.rows
        .map((row) => {
          const idCode = row.id ? ` <code>${esc(row.id)}</code>` : "";
          const cat = row.category ? `<span class="mr-chip">${esc(row.category)}</span>` : "";
          const formula = row.formula ? `<span class="mr-freq-formula">公式：${esc(row.formula)}</span>` : "";
          const notes = row.notes ? `<span class="mr-freq-notes">${esc(row.notes)}</span>` : "";
          return (
            `<div class="mr-freq-row">` +
            `<span class="mr-freq-label">${esc(row.label)}${idCode}</span>${cat}` +
            `<span class="mr-freq-value">${esc(fmtHz(row.valueHz, 5))}</span>` +
            formula +
            notes +
            `</div>`
          );
        })
        .join("")
    : `<div class="mr-empty-note">未找到 characteristic_frequencies 条目。</div>`;
  const warnings =
    model.warnings.length > 0
      ? renderNotes(model.warnings.map((text) => ({ label: "提示", text })), "提示")
      : "";
  const notComputed = renderNotes(model.notComputed, "未计算项");
  return (
    `<div class="mr" data-kind="fault-frequencies">` +
    `<header class="mr-head">` +
    `<div class="mr-title-row"><span class="mr-file">电机故障特征频率</span><span class="mr-badge">理论计算</span></div>` +
    `<h1 class="mr-file">${esc(model.fileName)}</h1>` +
    `<div class="mr-meta">${metaParts.join(" · ")}</div>` +
    `</header>` +
    `<div class="mr-disclaimer" role="note">以下是按电机参数计算的理论特征频率，不构成故障判定；需与实测电流/振动/转矩频谱及包络谱核对后使用。</div>` +
    renderMetricCards(model.overview) +
    warnings +
    `<section class="mr-card"><h2 class="mr-section-title">特征频率表（${model.rows.length}）</h2><div class="mr-freq-list">${rows}</div></section>` +
    notComputed +
    `<div class="mr-card mr-muted">本文件由 motor-test-diagnostics 的 fault_frequencies.py 类输出结构识别；若需频谱诊断与候选故障，请打开 spectrum_analyze.py 生成的诊断结果 JSON。</div>` +
    renderFooter() +
    `</div>`
  );
}

function renderErrorResultHtml(parsed: Extract<ParsedContent, { kind: "error-result" }>): string {
  const meta = parsed.tool ? `工具 <code>${esc(parsed.tool)}</code> · ` : "";
  const missing = parsed.missing.length
    ? `<div class="mr-chips">${parsed.missing.map((m) => `<span class="mr-chip">缺失：${esc(m)}</span>`).join("")}</div>`
    : "";
  const conflicts = parsed.conflicts.length
    ? `<div class="mr-caveats"><strong>参数冲突</strong><ul>${parsed.conflicts.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>`
    : "";
  const hasMissing = parsed.missing.length > 0 || parsed.conflicts.length > 0;
  return (
    `<div class="mr" data-kind="error-result">` +
    `<header class="mr-head"><div class="mr-title-row"><span class="mr-badge mr-badge-danger">分析失败</span>` +
    `<h1 class="mr-file">${esc(parsed.fileName)}</h1></div>` +
    `<div class="mr-meta">${meta}状态 <code>error</code></div></header>` +
    renderDisclaimer() +
    `<section class="mr-card mr-card-danger"><h2 class="mr-section-title">诊断脚本返回错误</h2>` +
    `<p>${esc(parsed.error)}</p>` +
    (hasMissing
      ? `<p class="mr-muted">脚本未完成分析，常见原因是输入参数不足或相互冲突。请按下列提示补齐参数后重新运行。</p>`
      : "") +
    missing +
    conflicts +
    `</section>` +
    renderFooter() +
    `</div>`
  );
}

function renderNonMotorHtml(parsed: Extract<ParsedContent, { kind: "non-motor" }>): string {
  const info = parsed.info;
  const keys = info.keys.length
    ? `<div class="mr-chips">${info.keys.map((k) => `<span class="mr-chip">${esc(k)}</span>`).join("")}</div>`
    : "";
  const size = info.byteSize !== undefined ? fmtBytes(info.byteSize) : "";
  const truncated = info.truncated
    ? `<p class="mr-muted">文件较大，本预览只读取了开头部分进行识别，未完整解析。</p>`
    : "";
  return (
    `<div class="mr" data-kind="non-motor">` +
    `<header class="mr-head"><div class="mr-title-row"><span class="mr-badge mr-badge-muted">JSON 预览</span>` +
    `<h1 class="mr-file">${esc(parsed.fileName)}</h1></div>` +
    (size ? `<div class="mr-meta">文件大小 <code>${esc(size)}</code> · 顶层类型 <code>${esc(info.valueKind)}</code></div>` : `<div class="mr-meta">顶层类型 <code>${esc(info.valueKind)}</code></div>`) +
    `</header>` +
    `<section class="mr-card">` +
    `<h2 class="mr-section-title">该 JSON 不是电机诊断结果</h2>` +
    `<p>未找到 motor-test-diagnostics 诊断结果字段（如 <code>channels</code>、<code>characteristic_frequencies</code>）。本 Widget 按 <code>.json</code> 扩展名接管预览，因此会看到这段降级提示。</p>` +
    (info.keys.length ? `<p class="mr-muted">顶层字段：</p>${keys}` : "") +
    truncated +
    `<p class="mr-muted">如果这是电机测试数据，请先用 motor-test-diagnostics 的 <code>spectrum_analyze.py</code> 生成诊断结果 JSON 再打开。</p>` +
    `</section>` +
    renderFooter() +
    `</div>`
  );
}

function renderInvalidJsonHtml(parsed: Extract<ParsedContent, { kind: "invalid-json" }>): string {
  const size = parsed.byteSize !== undefined ? ` · 共 ${esc(fmtBytes(parsed.byteSize))}` : "";
  const hint = parsed.truncated
    ? "文件较大或读取被截断，未能解析完整 JSON。本预览面向 motor-test-diagnostics 诊断结果（通常远小于 1 MiB）。"
    : "请确认文件是完整的 UTF-8 JSON（schema_version 1.0 的 motor-test-diagnostics 诊断结果）。";
  return (
    `<div class="mr" data-kind="invalid-json">` +
    `<header class="mr-head"><div class="mr-title-row"><span class="mr-badge mr-badge-muted">JSON 解析失败</span>` +
    `<h1 class="mr-file">${esc(parsed.fileName)}</h1></div>` +
    `<div class="mr-meta">解析器信息${size}</div></header>` +
    `<section class="mr-card mr-card-danger"><h2 class="mr-section-title">无法解析为 JSON</h2>` +
    `<p class="mr-muted">${esc(hint)}</p>` +
    `<p class="mr-muted">错误信息：<code>${esc(parsed.message)}</code></p></section>` +
    renderFooter() +
    `</div>`
  );
}

function renderEmptyHtml(parsed: Extract<ParsedContent, { kind: "empty" }>): string {
  return (
    `<div class="mr" data-kind="empty">` +
    `<header class="mr-head"><div class="mr-title-row"><span class="mr-badge mr-badge-muted">空文件</span>` +
    `<h1 class="mr-file">${esc(parsed.fileName)}</h1></div></header>` +
    `<section class="mr-card"><p class="mr-muted">文件为空，没有可预览的内容。</p></section>` +
    renderFooter() +
    `</div>`
  );
}

export function renderParsedHtml(parsed: ParsedContent): string {
  switch (parsed.kind) {
    case "diagnostic":
      return renderReportHtml(parsed.model);
    case "fault-frequencies":
      return renderFreqReportHtml(parsed.model);
    case "error-result":
      return renderErrorResultHtml(parsed);
    case "non-motor":
      return renderNonMotorHtml(parsed);
    case "invalid-json":
      return renderInvalidJsonHtml(parsed);
    case "empty":
      return renderEmptyHtml(parsed);
    default:
      return `<div class="mr" data-kind="unknown"><section class="mr-card"><p class="mr-muted">未知内容类型，无法预览。</p></section></div>`;
  }
}

export function renderLoadingHtml(fileName: string): string {
  return (
    `<div class="mr" data-kind="loading">` +
    `<div class="mr-loading"><div class="mr-spinner" aria-hidden="true"></div>` +
    `<p>正在读取 ${esc(fileName)} …</p></div>` +
    `</div>`
  );
}

export function renderReadErrorHtml(info: ReadErrorInfo): string {
  const title = info.fileName ? `<h1 class="mr-file">${esc(info.fileName)}</h1>` : "";
  const detail =
    info.message && info.message.trim() !== ""
      ? ` · ${esc(info.message.trim())}`
      : "";
  const retry = info.canRetry
    ? `<button type="button" class="mr-btn" data-mr-action="retry">重试读取</button>`
    : "";
  return (
    `<div class="mr" data-kind="read-error">` +
    `<header class="mr-head"><div class="mr-title-row"><span class="mr-badge mr-badge-danger">读取失败</span>${title}</div></header>` +
    `<section class="mr-card mr-card-danger"><h2 class="mr-section-title">无法读取文件</h2>` +
    `<p>${esc(describeReadFailure(info.reason))}</p>` +
    `<p class="mr-muted">原因代码：<code>${esc(info.reason)}</code>${detail}</p>${retry}</section>` +
    renderFooter() +
    `</div>`
  );
}

export function renderUnsupportedRequestHtml(message: string): string {
  return (
    `<div class="mr" data-kind="unsupported">` +
    `<header class="mr-head"><div class="mr-title-row"><span class="mr-badge mr-badge-muted">无法预览</span></div></header>` +
    `<section class="mr-card"><h2 class="mr-section-title">预览请求不受支持</h2><p class="mr-muted">${esc(message)}</p></section>` +
    renderFooter() +
    `</div>`
  );
}
