# scripts

- `rename-iife.mjs`：构建流程的一步，把 tsdown 输出的 `dist/widget.iife.js` 改名为 `dist/widget.js`（由 `npm run build` 调用）。
- `sync-samples.mjs`：根据 `samples/data/*.json` 生成 6 份 sample RenderRequest（`samples/<id>.json`）、`preview/fixtures.json` 里的文件内容夹具，并回写 `manifest.json` 的 `samples` 列表。改动样例数据或新增样例后运行 `npm run samples:sync`。
- `render-snapshots.mjs`：用纯渲染器（`src/core/model.ts` + `src/core/render.ts`）把 6 个样例渲染成离线 HTML 快照，写入 `output/render-snapshots/`，并生成 `summary.json` 统计图表/候选卡/指标数量。不启动浏览器。
