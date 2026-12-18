import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sampleDefs = [
  {
    id: "current-broken-bar",
    title: "电流：转子断条边频",
    fileName: "example_current_result.json",
    data: "samples/data/current-broken-bar.json",
  },
  {
    id: "vibration-bpfo",
    title: "振动：轴承外圈包络谱",
    fileName: "example_vibration_result.json",
    data: "samples/data/vibration-bpfo.json",
  },
  {
    id: "torque-6x",
    title: "转矩：6×/12× 电频率脉动",
    fileName: "example_torque_result.json",
    data: "samples/data/torque-6x.json",
  },
  {
    id: "fault-frequencies",
    title: "理论特征频率表",
    fileName: "example_fault_frequencies_induction.json",
    data: "samples/data/fault-frequencies.json",
  },
  {
    id: "error-result",
    title: "分析失败结果（status=error）",
    fileName: "error_result.json",
    data: "samples/data/error-result.json",
  },
  {
    id: "other-json",
    title: "非诊断 JSON 降级",
    fileName: "other_config.json",
    data: "samples/data/other-json.json",
  },
];

const theme = {
  mode: "light",
  tokens: {
    background: "#ffffff",
    foreground: "#17212b",
    muted: "#f3f5f8",
    mutedForeground: "#5b6673",
    border: "#dbe1e8",
    primary: "#0b6bcb",
    danger: "#c0392b",
  },
};

const capabilities = [
  { name: "files.metadata", limits: { callsPerMinute: 30 } },
  { name: "files.read", limits: { bytesPerRequest: 65536, callsPerMinute: 120 } },
];

const fixtures = { schemaVersion: 1, files: { read: {} } };
const manifestSamples = [];

for (const def of sampleDefs) {
  const dataPath = path.join(root, def.data);
  const content = await readFile(dataPath, "utf8");
  const size = (await stat(dataPath)).size;
  const fileId = `sample-${def.id}`;
  const request = {
    schemaVersion: 1,
    requestId: fileId,
    instanceId: fileId,
    revision: 1,
    contribution: "file-preview",
    state: "complete",
    content: {
      contribution: "file-preview",
      file: {
        id: fileId,
        kind: "file",
        name: def.fileName,
        extension: "json",
        mimeType: "application/json",
        size,
      },
      preview: { format: "text" },
    },
    context: {
      locale: "zh-CN",
      theme,
      viewport: { width: 720, height: 640 },
      capabilities,
      correlationId: fileId,
    },
  };
  await writeFile(path.join(root, "samples", `${def.id}.json`), JSON.stringify(request, null, 2) + "\n", "utf8");
  fixtures.files.read[fileId] = { content, encoding: "utf8" };
  manifestSamples.push({ id: def.id, title: def.title, request: `samples/${def.id}.json` });
}

await mkdir(path.join(root, "preview"), { recursive: true });
await writeFile(path.join(root, "preview", "fixtures.json"), JSON.stringify(fixtures, null, 2) + "\n", "utf8");

const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
manifest.samples = manifestSamples;
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ ok: true, samples: manifestSamples.length, fixtures: Object.keys(fixtures.files.read) }, null, 2));
