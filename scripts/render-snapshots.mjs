import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseContent } from "../src/core/model.ts";
import { renderParsedHtml, WIDGET_CSS } from "../src/core/render.ts";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "output", "render-snapshots");
const samples = [
  { id: "current-broken-bar", data: "samples/data/current-broken-bar.json", fileName: "example_current_result.json" },
  { id: "vibration-bpfo", data: "samples/data/vibration-bpfo.json", fileName: "example_vibration_result.json" },
  { id: "torque-6x", data: "samples/data/torque-6x.json", fileName: "example_torque_result.json" },
  { id: "fault-frequencies", data: "samples/data/fault-frequencies.json", fileName: "example_fault_frequencies_induction.json" },
  { id: "error-result", data: "samples/data/error-result.json", fileName: "error_result.json" },
  { id: "other-json", data: "samples/data/other-json.json", fileName: "other_config.json" },
];
const varStyle = "--mr-bg:#ffffff;--mr-fg:#17212b;--mr-muted:#f3f5f8;--mr-muted-fg:#5b6673;--mr-border:#dbe1e8;--mr-primary:#0b6bcb;--mr-danger:#c0392b;";

await mkdir(outDir, { recursive: true });
const summary = [];
for (const sample of samples) {
  const text = await readFile(path.join(root, sample.data), "utf8");
  const parsed = parseContent(text, { fileName: sample.fileName, byteSize: Buffer.byteLength(text, "utf8") });
  const body = renderParsedHtml(parsed);
  const doc =
    `<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${sample.fileName} · 电机诊断报告预览</title><style>${WIDGET_CSS}</style></head>` +
    `<body><main class="mr-root" style="${varStyle}">${body}</main></body></html>\n`;
  await writeFile(path.join(outDir, `${sample.id}.html`), doc, "utf8");
  summary.push({
    id: sample.id,
    kind: parsed.kind,
    htmlBytes: Buffer.byteLength(doc, "utf8"),
    svgCharts: (body.match(/<svg /g) ?? []).length,
    candidateCards: (body.match(/<article class="mr-cand"/g) ?? []).length,
    metrics: (body.match(/class="mr-metric(?:\s|")/g) ?? []).length,
  });
}
await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
