import assert from "node:assert/strict";
import test from "node:test";
import { escapeHtml } from "../src/core/escape.ts";
import {
  fmtBytes,
  fmtHz,
  fmtInt,
  fmtNumPct,
  fmtPct,
  fmtSig,
  fmtSignedHz,
  fmtValueUnit,
  toFiniteNumber,
} from "../src/core/format.ts";

test("escapeHtml 转义全部 HTML 特殊字符", () => {
  assert.equal(escapeHtml(`<script>alert("x") & 'y'</script>`), "&lt;script&gt;alert(&quot;x&quot;) &amp; &#39;y&#39;&lt;/script&gt;");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(12.5), "12.5");
});

test("toFiniteNumber 只接受有限数字和数字字符串", () => {
  assert.equal(toFiniteNumber(3.5), 3.5);
  assert.equal(toFiniteNumber(" 1440 "), 1440);
  assert.equal(toFiniteNumber(""), undefined);
  assert.equal(toFiniteNumber("abc"), undefined);
  assert.equal(toFiniteNumber(Infinity), undefined);
  assert.equal(toFiniteNumber(NaN), undefined);
  assert.equal(toFiniteNumber(null), undefined);
  assert.equal(toFiniteNumber(true), undefined);
});

test("fmtSig 按有效数字格式化并处理边界", () => {
  assert.equal(fmtSig(0), "0");
  assert.equal(fmtSig(-0), "0");
  assert.equal(fmtSig(46), "46");
  assert.equal(fmtSig(1.49946508, 4), "1.499");
  assert.equal(fmtSig(0.916942, 4), "0.9169");
  assert.equal(fmtSig(46.000091, 6), "46.0001");
  assert.equal(fmtSig(0.000457861, 4), "0.0004579");
  assert.equal(fmtSig(1.23e-5, 4), "1.23e-5");
  assert.equal(fmtSig(21839.3316, 4), "2.184e+4");
  assert.equal(fmtSig(undefined), "—");
  assert.equal(fmtSig("nan"), "—");
});

test("Hz / 百分比 / 带单位 / 字节格式化", () => {
  assert.equal(fmtHz(50.000004, 5), "50 Hz");
  assert.equal(fmtHz(86.034836, 6), "86.0348 Hz");
  assert.equal(fmtHz(undefined), "—");
  assert.equal(fmtPct(0.149955769), "15%");
  assert.equal(fmtPct(undefined), "—");
  assert.equal(fmtNumPct(7.517073), "7.517%");
  assert.equal(fmtSignedHz(9.1e-5), "+9.1e-5 Hz");
  assert.equal(fmtSignedHz(-0.015905), "-0.0159 Hz");
  assert.equal(fmtSignedHz(undefined), "—");
  assert.equal(fmtValueUnit(1.49946508, "A"), "1.499 A");
  assert.equal(fmtValueUnit(9.999, ""), "9.999");
  assert.equal(fmtValueUnit(undefined, "A"), "—");
  assert.equal(fmtInt(8000), "8000");
  assert.equal(fmtInt(12.5), "12.5");
  assert.equal(fmtBytes(512), "512 B");
  assert.equal(fmtBytes(2048), "2 KiB");
  assert.equal(fmtBytes(3 * 1024 * 1024), "3 MiB");
  assert.equal(fmtBytes(-1), "—");
});
