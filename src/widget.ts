import type { FileReference, RenderRequest, WidgetContext } from "@dp-bohrium/widget-sdk";
import type { ReadFn } from "./core/file-reader.ts";
import { readFileText } from "./core/file-reader.ts";
import type { ParsedContent } from "./core/model.ts";
import { parseContent } from "./core/model.ts";
import {
  renderLoadingHtml,
  renderParsedHtml,
  renderReadErrorHtml,
  renderUnsupportedRequestHtml,
  safeColor,
  WIDGET_CSS,
} from "./core/render.ts";

const CHUNK_BYTES = 65536;
const MAX_BYTES = 2_000_000;

interface CacheEntry {
  key: string;
  parsed: ParsedContent;
}

function activate(context: WidgetContext) {
  const style = document.createElement("style");
  style.textContent = WIDGET_CSS;
  document.head.append(style);
  context.subscriptions.add(() => style.remove());

  const root = document.createElement("main");
  root.className = "mr-root";
  document.body.replaceChildren(root);
  context.subscriptions.add(() => root.remove());

  let seq = 0;
  let resized = false;
  let currentRequest: RenderRequest | null = null;
  let cache: CacheEntry | null = null;

  const paint = (html: string): void => {
    if (root.innerHTML !== html) root.innerHTML = html;
  };

  const applyTheme = (request: RenderRequest): void => {
    const tokens = request.context?.theme?.tokens;
    root.style.setProperty("--mr-bg", safeColor(tokens?.background, "#ffffff"));
    root.style.setProperty("--mr-fg", safeColor(tokens?.foreground, "#17212b"));
    root.style.setProperty("--mr-muted", safeColor(tokens?.muted, "#f3f5f8"));
    root.style.setProperty("--mr-muted-fg", safeColor(tokens?.mutedForeground, "#5b6673"));
    root.style.setProperty("--mr-border", safeColor(tokens?.border, "#dbe1e8"));
    root.style.setProperty("--mr-primary", safeColor(tokens?.primary, "#0b6bcb"));
    root.style.setProperty("--mr-danger", safeColor(tokens?.danger, "#c0392b"));
  };

  const makeReadFn = (file: FileReference): ReadFn => {
    return (input) =>
      context.files.read(
        {
          file,
          offset: input.offset,
          length: input.length,
          encoding: input.encoding,
          ...(input.expectedRevision !== undefined ? { expectedRevision: input.expectedRevision } : {}),
        },
        { signal: context.signal },
      );
  };

  const load = async (mySeq: number, file: FileReference, fileName: string, key: string): Promise<void> => {
    const sizeHint = typeof file.size === "number" && Number.isFinite(file.size) ? file.size : undefined;
    let outcome;
    try {
      outcome = await readFileText(makeReadFn(file), file, {
        chunkBytes: CHUNK_BYTES,
        maxBytes: MAX_BYTES,
        ...(sizeHint !== undefined ? { sizeHint } : {}),
      });
    } catch (error) {
      if (mySeq !== seq) return;
      const message = error instanceof Error ? error.message : String(error);
      paint(renderReadErrorHtml({ fileName, reason: "exception", message, canRetry: true }));
      return;
    }
    if (mySeq !== seq) return;
    if (!outcome.ok) {
      const canRetry =
        outcome.retryable || outcome.reason === "timeout" || outcome.reason === "internal-error";
      paint(
        renderReadErrorHtml({
          fileName,
          reason: outcome.reason,
          message: outcome.message,
          retryable: outcome.retryable,
          canRetry,
        }),
      );
      return;
    }
    const parsed = parseContent(outcome.text, {
      fileName,
      ...(sizeHint !== undefined ? { byteSize: sizeHint } : {}),
      truncated: outcome.truncated,
    });
    cache = { key, parsed };
    paint(renderParsedHtml(parsed));
  };

  const handleRender = (request: RenderRequest): void => {
    applyTheme(request);
    if (!resized) {
      resized = true;
      try {
        context.resize(720, 640);
      } catch {
        // 旧 Host 或已填充布局的宿主可能不支持尺寸请求，忽略。
      }
    }
    currentRequest = request;
    const mySeq = ++seq;

    if (request.contribution !== "file-preview") {
      paint(renderUnsupportedRequestHtml("当前内容类型不是 file-preview，无法按文件预览渲染。"));
      return;
    }
    const content = request.content;
    const file: FileReference | undefined = content && typeof content === "object" ? content.file : undefined;
    if (!file || typeof file.id !== "string" || file.kind !== "file") {
      paint(renderUnsupportedRequestHtml("预览请求缺少有效的文件引用（file）。"));
      return;
    }
    const fileName = typeof file.name === "string" && file.name !== "" ? file.name : "未命名.json";

    if (request.state === "loading") {
      paint(renderLoadingHtml(fileName));
      return;
    }
    if (request.state === "error") {
      paint(renderReadErrorHtml({ fileName, reason: "render-state-error" }));
      return;
    }

    const key = [
      file.id,
      typeof file.revision === "string" ? file.revision : "",
      typeof file.size === "number" ? String(file.size) : "",
      String(request.revision ?? ""),
      request.state ?? "",
    ].join("|");
    if (cache && cache.key === key) {
      paint(renderParsedHtml(cache.parsed));
      return;
    }

    paint(renderLoadingHtml(fileName));
    void load(mySeq, file, fileName, key);
  };

  const onClick = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target || typeof target.closest !== "function") return;
    const trigger = target.closest("[data-mr-action]");
    if (!trigger) return;
    if (trigger.getAttribute("data-mr-action") === "retry" && currentRequest) {
      cache = null;
      handleRender(currentRequest);
    }
  };
  root.addEventListener("click", onClick);
  context.subscriptions.add(() => root.removeEventListener("click", onClick));
  context.subscriptions.add(() => {
    seq += 1;
  });

  context.render((request) => {
    handleRender(request);
  });
}

export { activate };
