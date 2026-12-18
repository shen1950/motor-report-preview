import assert from "node:assert/strict";
import test from "node:test";
import { readFileText } from "../src/core/file-reader.ts";
import type { FileReadInputLike, FileRefLike, FileReadResultLike, ReadFn } from "../src/core/file-reader.ts";

const file: FileRefLike = { id: "sample", kind: "file", name: "sample.json", size: 10 };

function b64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

test("旧 Host 单次 utf8 响应（无游标字段）直接返回全文", async () => {
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    return { ok: true, data: { content: "{\"ok\":true}", encoding: "utf8" } };
  };
  const outcome = await readFileText(read, file);
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.text, "{\"ok\":true}");
  assert.equal(outcome.truncated, false);
  assert.equal(outcome.chunks, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].encoding, "base64");
  assert.equal(calls[0].offset, 0);
});

test("单次 base64 响应正确解码中文", async () => {
  const text = "{\"symptom\":\"转子断条\"}";
  const read: ReadFn = async () => ({ ok: true, data: { content: b64(text), encoding: "base64" } });
  const outcome = await readFileText(read, file);
  assert.equal(outcome.ok, true);
  if (outcome.ok) assert.equal(outcome.text, text);
});

test("分块读取：使用 nextOffset/revision，后续块携带 expectedRevision，跨块多字节字符正确拼接", async () => {
  const text = "{\"a\":\"电流振动转矩\",\"b\":\"第二段中文内容\"}";
  const bytes = Buffer.from(text, "utf8");
  const split = 8;
  const first = bytes.subarray(0, split);
  const second = bytes.subarray(split);
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    if (input.offset === 0) {
      return {
        ok: true,
        data: {
          content: first.toString("base64"),
          encoding: "base64",
          offset: 0,
          bytesRead: first.length,
          nextOffset: first.length,
          eof: false,
          revision: "rev-1",
        },
      };
    }
    return {
      ok: true,
      data: {
        content: second.toString("base64"),
        encoding: "base64",
        offset: split,
        bytesRead: second.length,
        nextOffset: bytes.length,
        eof: true,
        revision: "rev-1",
      },
    };
  };
  const outcome = await readFileText(read, { ...file, revision: "rev-1" }, { chunkBytes: 1024 });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.text, text);
  assert.equal(outcome.bytes, bytes.length);
  assert.equal(outcome.chunks, 2);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].expectedRevision, "rev-1");
  assert.equal(calls[1].offset, split);
  assert.equal(calls[1].expectedRevision, "rev-1");
});

test("首块返回 revision 后，后续块自动带上 expectedRevision", async () => {
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    if (calls.length === 1) {
      return {
        ok: true,
        data: { content: b64("ab"), encoding: "base64", nextOffset: 2, eof: false, revision: "r-2" },
      };
    }
    return { ok: true, data: { content: b64("cd"), encoding: "base64", eof: true, revision: "r-2" } };
  };
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" });
  assert.equal(outcome.ok, true);
  if (outcome.ok) assert.equal(outcome.text, "abcd");
  assert.equal(calls[0].expectedRevision, undefined);
  assert.equal(calls[1].expectedRevision, "r-2");
});

test("bytesRead 无 nextOffset 时推进偏移；eof=false 但偏移不前进时停止并标记截断", async () => {
  const read: ReadFn = async (input) => {
    if (input.offset === 0) {
      return { ok: true, data: { content: b64("aa"), encoding: "base64", bytesRead: 2, eof: false } };
    }
    return { ok: true, data: { content: b64("bb"), encoding: "base64", eof: true } };
  };
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" });
  assert.equal(outcome.ok, true);
  if (outcome.ok) assert.equal(outcome.text, "aabb");

  const stuckRead: ReadFn = async () => ({
    ok: true,
    data: { content: "", encoding: "base64", bytesRead: 0, eof: false },
  });
  const stuck = await readFileText(stuckRead, { id: "f", kind: "file", name: "f.json" });
  assert.equal(stuck.ok, true);
  if (stuck.ok) {
    assert.equal(stuck.truncated, true);
    assert.equal(stuck.chunks, 1);
  }
});

test("首块 resource-limit 自动减半 chunk 大小后成功", async () => {
  const lengths: number[] = [];
  const read: ReadFn = async (input) => {
    lengths.push(input.length);
    if (input.length > 4096) {
      return { ok: false, reason: "resource-limit", message: "too large", retryable: false };
    }
    return { ok: true, data: { content: b64("{\"a\":1}"), encoding: "base64", eof: true } };
  };
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" }, { chunkBytes: 16384 });
  assert.equal(outcome.ok, true);
  if (outcome.ok) assert.equal(outcome.text, "{\"a\":1}");
  assert.deepEqual(lengths, [16384, 8192, 4096]);
});

test("读取失败原样返回 reason/message/retryable", async () => {
  const read: ReadFn = async () => ({
    ok: false,
    reason: "permission-denied",
    message: "未授权",
    retryable: false,
  });
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.equal(outcome.reason, "permission-denied");
    assert.equal(outcome.message, "未授权");
    assert.equal(outcome.retryable, false);
  }
});

test("read 抛异常时转为 exception 失败结果", async () => {
  const read: ReadFn = async () => {
    throw new Error("通道断开");
  };
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) {
    assert.equal(outcome.reason, "exception");
    assert.match(outcome.message, /通道断开/);
    assert.equal(outcome.retryable, true);
  }
});

test("非法 base64 返回 invalid-encoding", async () => {
  const read: ReadFn = async () => ({
    ok: true,
    data: { content: "!!!not-base64!!!", encoding: "base64" },
  });
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" });
  assert.equal(outcome.ok, false);
  if (!outcome.ok) assert.equal(outcome.reason, "invalid-encoding");
});

test("文件大于 maxBytes 时只读首块并标记 truncated", async () => {
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    return {
      ok: true,
      data: { content: b64("{\"big\":true}"), encoding: "base64", eof: false, nextOffset: 2048 },
    };
  };
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "big.json", size: 10_000_000 }, { chunkBytes: 2048, maxBytes: 1_000_000 });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.truncated, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 2048);
});

test("达到 maxBytes 上限后停止继续读取", async () => {
  const calls: FileReadInputLike[] = [];
  const read: ReadFn = async (input) => {
    calls.push(input);
    const chunk = Buffer.alloc(Math.min(input.length, 4096), 0x61);
    return {
      ok: true,
      data: {
        content: chunk.toString("base64"),
        encoding: "base64",
        bytesRead: chunk.length,
        nextOffset: input.offset + chunk.length,
        eof: false,
      },
    };
  };
  const outcome = await readFileText(read, { id: "f", kind: "file", name: "f.json" }, { chunkBytes: 4096, maxBytes: 8192 });
  assert.equal(outcome.ok, true);
  if (outcome.ok) {
    assert.equal(outcome.truncated, true);
    assert.ok(outcome.bytes >= 8192);
  }
  assert.ok(calls.length <= 3);
});
