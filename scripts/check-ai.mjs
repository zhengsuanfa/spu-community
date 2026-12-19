// 模型与语音接入验收：
//  1) 统一调用服务的错误分类、重试、超时、并发限制（模拟上游，不花额度）
//     火山语音（Seed-TTS 3.0）同样模拟上游测错误分类、只重试一次、超时、JSONL 解析、缓存
//  2) 通过项目实际调用链（页面后端 /api/ai/*、/api/tts）真实调用 SAIG 与火山语音：只回复 SAIG OK、流式、JSON、图片理解、中英文语音合成
//  3) 两把密钥都不出现在接口返回、前端构建产物和 Git 跟踪的文件里；前端不调用机器自带的语音合成
// 用法：先启动 npm run dev（或 npm start），再 node scripts/check-ai.mjs；BASE 可改地址，ONLY=unit 只跑第 1 部分
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = (process.env.BASE || "http://127.0.0.1:5180/").replace(/\/?$/, "/");
const results = [];
const ok = (name, pass, info = "") => {
  results.push(pass);
  console.log(`${pass ? "✓" : "✗"} ${name}${info ? "  " + info : ""}`);
};

/* ---------------- 1. 单元：模拟上游 ---------------- */
const saig = await import(path.join(ROOT, "server/saig.mjs"));
const cfg = {
  baseUrl: "https://mock.invalid/v1",
  model: "mock-model",
  fastModel: "mock-model",
  visionModel: "mock-model",
  imageModel: "mock-image",
  apiKey: "sk-test",
  timeoutMs: 300,
  streamTimeoutMs: 300,
  visionTimeoutMs: 300,
  imageTimeoutMs: 300,
  maxConcurrency: 2,
  maxQueue: 1,
};
const realFetch = globalThis.fetch;
let calls = 0;
function mock(handler) {
  calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    return handler(url, init);
  };
}
const reply = (text) => new Response(JSON.stringify({ model: "mock-model", choices: [{ message: { content: text } }] }), { status: 200 });

for (const [status, code, expectCalls] of [
  [400, "bad_request", 1],
  [401, "auth", 1],
  [403, "forbidden", 1],
  [404, "not_found", 1],
  [429, "rate_limited", 2],
  [500, "upstream", 2],
  [503, "upstream", 2],
]) {
  mock(() => new Response('{"error":"x"}', { status, headers: { "retry-after": "0" } }));
  let got;
  try {
    await saig.chat({ user: "hi" }, cfg);
  } catch (e) {
    got = e;
  }
  ok(`HTTP ${status} → ${code}，请求 ${expectCalls} 次`, got?.code === code && calls === expectCalls, `实际 ${got?.code} / ${calls} 次 · ${got?.message}`);
}

{
  let n = 0;
  mock(() => (++n === 1 ? reply("") : reply("第二次有内容")));
  const r = await saig.chat({ user: "x" }, cfg);
  ok("偶发空回复 → 自动重试 1 次", r.text === "第二次有内容" && calls === 2, `${calls} 次`);
}
{
  const budgets = [];
  mock((u, init) => {
    const b = JSON.parse(init.body);
    budgets.push(b.max_tokens);
    return budgets.length === 1
      ? new Response(JSON.stringify({ choices: [{ finish_reason: "length", message: { content: '{"slots":[{"day":2' } }] }), { status: 200 })
      : reply('{"slots":[{"day":2}]}');
  });
  const r = await saig.chat({ user: "x", json: true, maxTokens: 160 }, cfg);
  ok("JSON 被长度截断 → 重试 1 次并把上限翻倍", r.data?.slots?.[0]?.day === 2 && budgets.join("→") === "160→960", budgets.join("→"));
}
{
  let n = 0;
  mock(() => (++n === 1 ? reply("不是 JSON") : reply('{"ok":1}')));
  const r = await saig.chat({ user: "x", json: true }, cfg);
  ok("JSON 无法解析 → 重试 1 次", r.data?.ok === 1 && n === 2);
}
{
  const budgets = [];
  mock((u, init) => {
    budgets.push(JSON.parse(init.body).max_tokens);
    const enc = new TextEncoder();
    const first = budgets.length === 1;
    const body = new ReadableStream({
      start(c) {
        if (!first) c.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"有了"}}]}\n\n'));
        c.enqueue(enc.encode(`data: {"choices":[{"delta":{},"finish_reason":"${first ? "length" : "stop"}"}]}\n\ndata: [DONE]\n\n`));
        c.close();
      },
    });
    return new Response(body, { status: 200 });
  });
  let text = "";
  for await (const t of saig.stream({ user: "x", maxTokens: 260 }, cfg)) text += t;
  ok("流式只推理没出字（长度截断）→ 加大上限重试", text === "有了" && budgets.join("→") === "260→1060", budgets.join("→"));
}
mock(() => reply("好"));
{
  const r = await saig.chat({ system: "s", messages: [{ role: "user", content: "a" }, { role: "assistant", content: "b" }], user: "c" }, cfg);
  ok("正常返回读取 choices[0].message.content", r.text === "好" && calls === 1);
}
{
  let sent;
  mock((u, init) => ((sent = JSON.parse(init.body)), reply('{"a":1}')));
  const r = await saig.chat({ system: "系统", messages: [{ role: "user", content: "一" }, { role: "assistant", content: "二" }], user: "三", json: true, images: ["data:image/jpeg;base64,AAA"] }, cfg);
  const roles = sent.messages.map((m) => m.role).join(",");
  ok("多轮 + 系统提示词 + 图片 + JSON 解析的请求格式（带图时不发 json_object）", roles === "system,user,assistant,user" && Array.isArray(sent.messages[3].content) && sent.messages[3].content[1].type === "image_url" && !sent.response_format && r.data?.a === 1);
}
{
  let sent;
  mock((u, init) => ((sent = JSON.parse(init.body)), reply('{"b":2}')));
  const r = await saig.chat({ user: "x", json: true }, cfg);
  ok("纯文本 JSON 请求带 response_format: json_object", sent.response_format?.type === "json_object" && r.data?.b === 2);
}
mock((u, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new DOMException("timeout", "TimeoutError")))));
{
  const keepAlive = setInterval(() => {}, 1000); // AbortSignal.timeout 的计时器不占住事件循环，测试里手动占住
  let got;
  try {
    await saig.chat({ user: "hi" }, cfg);
  } catch (e) {
    got = e;
  }
  clearInterval(keepAlive);
  ok("超时 → timeout，不重试", got?.code === "timeout" && calls === 1, `${got?.code} / ${calls} 次`);
}
mock(() => Promise.reject(new TypeError("fetch failed")));
{
  let got;
  try {
    await saig.chat({ user: "hi" }, cfg);
  } catch (e) {
    got = e;
  }
  ok("网络错误 → network，只重试 1 次", got?.code === "network" && calls === 2, `${got?.code} / ${calls} 次`);
}
mock(() => new Promise((r) => setTimeout(() => r(reply("慢")), 120)));
{
  const outcomes = await Promise.allSettled([1, 2, 3, 4].map(() => saig.chat({ user: "x" }, { ...cfg, timeoutMs: 2000 })));
  const busy = outcomes.filter((o) => o.status === "rejected" && o.reason.code === "busy").length;
  const done = outcomes.filter((o) => o.status === "fulfilled").length;
  ok("并发限制：同时 2 个、排队 1 个，多出的返回 busy", busy === 1 && done === 3, `完成 ${done}，拒绝 ${busy}`);
  ok("并发计数归零", saig.stats().active === 0 && saig.stats().waiting === 0);
}
mock(() => {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    start(c) {
      for (const t of ["SA", "IG", " OK"]) c.enqueue(enc.encode(`data: {"choices":[{"delta":{"content":"${t}"}}]}\n\n`));
      c.enqueue(enc.encode('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
      c.close();
    },
  });
  return new Response(body, { status: 200 });
});
{
  let text = "";
  for await (const t of saig.stream({ user: "x" }, cfg)) text += t;
  ok("流式解析", text === "SAIG OK");
}
ok("JSON 容错解析（代码块、前后多余文字）", saig.parseJson('好的：```json\n{"x":[1,2]}\n```')?.x?.[1] === 2 && saig.parseJson('结果 {"y":"}"} 完').y === "}");
{
  let got;
  try {
    await saig.chat({ user: "x" }, { ...cfg, apiKey: "" });
  } catch (e) {
    got = e;
  }
  ok("没有密钥 → not_configured（页面改用规则版本）", got?.code === "not_configured");
}
globalThis.fetch = realFetch;

/* ---------------- 1b. 单元：火山语音（模拟上游） ---------------- */
const tts = await import(path.join(ROOT, "server/tts.mjs"));
const tcfg = {
  tts: { apiKey: "volc-test", baseUrl: "https://mock.invalid/tts", model: "doubao-seed-tts-3.0", voice: "zh_voice_v3", voiceEn: "en_voice_v3", sampleRate: 24000, timeoutMs: 300, maxConcurrency: 2, maxQueue: 1, maxChars: 100 },
};
const jsonl = (parts) => {
  const enc = new TextEncoder();
  return new Response(
    new ReadableStream({
      start(c) {
        for (const p of parts) c.enqueue(enc.encode(p));
        c.close();
      },
    }),
    { status: 200, headers: { "content-type": "text/plain; charset=utf-8" } },
  );
};
const b64 = (s) => Buffer.from(s).toString("base64");
const collect = async (r) => Buffer.concat(await Array.fromAsync(r.chunks)).toString();
let seen;
for (const [status, code, expectCalls] of [
  [400, "bad_input", 1],
  [401, "auth", 1],
  [402, "quota", 1],
  [403, "forbidden", 1],
  [404, "not_found", 1],
  [429, "rate_limited", 2],
  [500, "upstream", 2],
]) {
  tts.clearTtsCache();
  mock(() => new Response(JSON.stringify({ event: "error", error: { type: "x", code: "c", message: "m", request_id: "r" } }), { status }));
  let got;
  try {
    await tts.synthesize({ text: "测试" + status }, tcfg);
  } catch (e) {
    got = e;
  }
  ok(`语音 HTTP ${status} → ${code}，请求 ${expectCalls} 次`, got?.code === code && calls === expectCalls, `实际 ${got?.code} / ${calls} 次 · ${got?.message}`);
}
{
  tts.clearTtsCache();
  mock((url, init) => {
    seen = { url: String(url), key: init.headers["X-Api-Key"], body: JSON.parse(init.body) };
    // 一行被拆在两个网络包里，另一个包里有多行
    return jsonl(['{"event":"ready","session_id":"s"}\n{"event":"au', `dio","audio":"${b64("ID3-")}"}\n{"event":"audio","audio":"${b64("AB")}"}\n`, `{"event":"audio","audio":"${b64("CD")}"}\n{"event":"final","is_final":true,"reason":"TTS_STREAM_FINAL_REASON_CLOSED"}`]);
  });
  const r = await tts.synthesize({ text: "已暂停，暂停期间不计工时。" }, tcfg);
  const audio = await collect(r);
  ok("语音 JSONL 解析（半行、多行）→ 音频按顺序拼接", audio === "ID3-ABCD", audio);
  ok(
    "语音请求格式：音色在路径里、X-Api-Key、model_id、mp3、方括号不当情感标签",
    seen.url === "https://mock.invalid/tts/zh_voice_v3/streaming" && seen.key === "volc-test" && seen.body.model_id === "doubao-seed-tts-3.0" && seen.body.output_format?.format === "mp3" && seen.body.enable_inline_tag === false && seen.body.text === "已暂停，暂停期间不计工时。",
  );
  mock(() => jsonl([]));
  const again = await tts.synthesize({ text: "已暂停，暂停期间不计工时。" }, tcfg);
  ok("同一句话第二次走缓存，不再请求上游", again.cached && calls === 0 && (await collect(again)) === "ID3-ABCD");
}
{
  tts.clearTtsCache();
  mock((url) => ((seen = String(url)), jsonl([`{"event":"audio","audio":"${b64("x")}"}\n{"event":"final"}\n`])));
  await collect(await tts.synthesize({ text: "Check-out is by 12 noon, thank you." }, tcfg));
  ok("英文句子自动用英文音色", seen.includes("/en_voice_v3/"));
}
{
  tts.clearTtsCache();
  mock(() => jsonl(['{"event":"ready"}\n{"event":"error","error":{"type":"rate_limit_error","code":"concurrent_limit_exceeded","request_id":"r"}}\n']));
  let got;
  try {
    await tts.synthesize({ text: "流里报错" }, tcfg);
  } catch (e) {
    got = e;
  }
  ok("流里返回 error 事件 → 按错误处理（限流重试 1 次）", got?.code === "rate_limited" && calls === 2, `${got?.code} / ${calls} 次`);
}
{
  tts.clearTtsCache();
  mock(() => {
    throw new TypeError("fetch failed");
  });
  let got;
  try {
    await tts.synthesize({ text: "断网" }, tcfg);
  } catch (e) {
    got = e;
  }
  ok("语音网络错误 → network，请求 2 次", got?.code === "network" && calls === 2);
}
{
  tts.clearTtsCache();
  const keepAlive = setInterval(() => {}, 50);
  mock((url, init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason))));
  let got;
  try {
    await tts.synthesize({ text: "超时" }, tcfg);
  } catch (e) {
    got = e;
  }
  clearInterval(keepAlive);
  ok("语音超时 → timeout，不重试", got?.code === "timeout" && calls === 1, `${got?.code} / ${calls} 次`);
}
{
  const errs = [];
  for (const o of [{ text: "  " }, { text: "长".repeat(101) }]) {
    try {
      await tts.synthesize(o, tcfg);
    } catch (e) {
      errs.push(e.code);
    }
  }
  try {
    await tts.synthesize({ text: "x" }, { tts: { ...tcfg.tts, apiKey: "" } });
  } catch (e) {
    errs.push(e.code);
  }
  ok("空文字 / 超长 / 没有语音密钥 → bad_input / too_long / not_configured", errs.join(",") === "bad_input,too_long,not_configured", errs.join(","));
  ok("长串数字（电话、证件）不读出来", !/\d{11}/.test(tts.cleanText("电话 13812345678 证件 420101199001011234", 200)));
}
globalThis.fetch = realFetch;

/* ---------------- 2. 真实调用：通过页面后端 ---------------- */
if (process.env.ONLY !== "unit") {
  const api = (p, body, opts = {}) =>
    fetch(BASE + "api/ai/" + p, body === undefined ? { signal: AbortSignal.timeout(opts.timeout || 10000) } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(opts.timeout || 90000) });
  let status;
  try {
    status = await (await api("status")).json();
  } catch (e) {
    ok("后端可访问 " + BASE, false, "请先运行 npm run dev 或 npm start（" + e.message + "）");
  }
  if (status) {
    ok("模型已配置", status.configured === true, `${status.provider} · ${status.model} @ ${status.baseHost} · 密钥来源 ${status.keySource}`);

    const t0 = Date.now();
    const r1 = await (await api("chat", { system: "你是一个专业的AI助手。", user: "只回复 SAIG OK", maxTokens: 400, temperature: 0 })).json();
    ok("真实调用「只回复 SAIG OK」", r1.ok && /SAIG OK/.test(r1.text || ""), `→ ${JSON.stringify(r1.text || r1.message)} · ${r1.model} · ${Date.now() - t0}ms`);

    const t1 = Date.now();
    const r2 = await (await api("task/ping", { input: { text: "只回复 SAIG OK" } })).json();
    ok("业务任务通道 /api/ai/task/ping", r2.ok && /SAIG OK/.test(r2.text || ""), `→ ${JSON.stringify(r2.text || r2.message)} · ${Date.now() - t1}ms`);

    const t2 = Date.now();
    const rs = await api("task/ping", { input: { text: "只回复 SAIG OK" }, stream: true });
    const raw = await rs.text();
    const evs = raw.split("\n\n").filter((b) => b.startsWith("data:")).map((b) => JSON.parse(b.slice(5)));
    const streamed = evs.filter((e) => e.type === "delta").map((e) => e.text).join("");
    ok("流式输出（SSE）", rs.headers.get("content-type")?.includes("text/event-stream") && /SAIG OK/.test(streamed) && evs.at(-1)?.type === "done", `${evs.length} 个事件 → ${JSON.stringify(streamed)} · ${Date.now() - t2}ms`);

    const r3 = await (await api("chat", { user: '用 JSON 返回 {"city":"武汉","ok":true}，不要其他文字', json: true, maxTokens: 600, temperature: 0 })).json();
    ok("结构化输出（json_object）", r3.ok && r3.data?.city === "武汉", JSON.stringify(r3.data || r3.message));

    const art = readdirSync(path.join(ROOT, "public/art"))
      .filter((f) => f.endsWith(".png"))
      .map((f) => [f, statSync(path.join(ROOT, "public/art", f)).size])
      .filter(([, s]) => s < 260000 && s > 20000)
      .sort((a, b) => a[1] - b[1])[0];
    if (art) {
      const t3 = Date.now();
      const img = "data:image/png;base64," + readFileSync(path.join(ROOT, "public/art", art[0])).toString("base64");
      const r4 = await (await api("chat", { user: "用一句话说说这张图里画了什么。", images: [img], maxTokens: 600 }, { timeout: 90000 })).json();
      ok("图片理解", r4.ok && (r4.text || "").length > 4, `${art[0]} → ${(r4.text || r4.message || "").slice(0, 60)} · ${Date.now() - t3}ms`);
    }

    /* 火山语音：经本机后端 /api/tts 真实合成 */
    const ts = await (await fetch(BASE + "api/tts/status", { signal: AbortSignal.timeout(10000) })).json();
    ok("火山语音已配置", ts.configured === true && status.tts?.configured === true, `${ts.provider} · ${ts.model} · 音色 ${ts.voiceName}（${ts.voice}）@ ${ts.baseHost} · 密钥来源 ${ts.keySource}`);
    const sayText = "火山语音已接入，现在由豆包语音合成播报。";
    const t5 = Date.now();
    const a1 = await fetch(BASE + "api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: sayText }), signal: AbortSignal.timeout(30000) });
    const mp3 = Buffer.from(await a1.arrayBuffer());
    const isMp3 = mp3.subarray(0, 3).toString() === "ID3" || (mp3[0] === 0xff && (mp3[1] & 0xe0) === 0xe0);
    ok("真实语音合成 /api/tts（火山 Seed-TTS 3.0）", a1.status === 200 && a1.headers.get("content-type") === "audio/mpeg" && isMp3 && mp3.length > 4000 && a1.headers.get("x-tts-provider") === "volcengine", `${a1.status} · ${mp3.length} B MP3 · 首包 ${a1.headers.get("x-tts-first-ms")}ms · 共 ${Date.now() - t5}ms · ${a1.headers.get("x-tts-voice")}`);
    const a2 = await fetch(BASE + "api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: sayText }) });
    const mp3b = Buffer.from(await a2.arrayBuffer());
    ok("同一句话第二次命中缓存", a2.headers.get("x-tts-cache") === "hit" && mp3b.equals(mp3));
    const t6 = Date.now();
    const a3 = await fetch(BASE + "api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: "Breakfast is served from 7 to 10 a.m. on the first floor.", lang: "en" }), signal: AbortSignal.timeout(30000) });
    const mp3c = Buffer.from(await a3.arrayBuffer());
    ok("英文播报（英文音色）", a3.status === 200 && mp3c.length > 4000 && a3.headers.get("x-tts-voice") === ts.voiceEn, `${a3.headers.get("x-tts-voice")} · ${mp3c.length} B · ${Date.now() - t6}ms`);
    const a4 = await fetch(BASE + "api/tts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: " " }) });
    ok("空文字 → 400 bad_input（不请求火山）", a4.status === 400 && (await a4.json()).code === "bad_input");
    const machine = readdirSync(path.join(ROOT, "src"), { recursive: true })
      .map((f) => path.join(ROOT, "src", String(f)))
      .filter((f) => /\.(jsx?|mjs)$/.test(f) && statSync(f).isFile())
      .filter((f) => /speechSynthesis\s*\.\s*speak|new\s+SpeechSynthesisUtterance/.test(readFileSync(f, "utf8")));
    ok("前端不使用机器自带的语音合成（speechSynthesis）", machine.length === 0, machine.map((f) => path.relative(ROOT, f)).join(" "));

    const bad = await api("task/no-such-task", { input: {} });
    ok("未知任务 → 404 no_task", bad.status === 404 && (await bad.json()).code === "no_task");
    const badJson = await fetch(BASE + "api/ai/chat", { method: "POST", headers: { "content-type": "application/json" }, body: "{oops" });
    ok("非法 JSON → 400 bad_input", badJson.status === 400 && (await badJson.json()).code === "bad_input");

    /* ---------------- 3. 密钥不外泄 ---------------- */
    const env = existsSync(path.join(ROOT, ".env")) ? readFileSync(path.join(ROOT, ".env"), "utf8") : "";
    const keys = [
      (/^SAIG_API_KEY=(.+)$/m.exec(env) || [])[1]?.trim() || process.env.SAIG_API_KEY || "",
      (/^VOLC_TTS_API_KEY=(.+)$/m.exec(env) || [])[1]?.trim() || process.env.VOLC_TTS_API_KEY || "",
    ].filter(Boolean);
    for (const key of keys) {
      const which = key.startsWith("sk-") ? "模型密钥" : "语音密钥";
      const statusText = JSON.stringify(status) + JSON.stringify(ts);
      ok(which + "：状态接口不含", !statusText.includes(key) && !statusText.includes(key.slice(0, 12)));
      const page = await (await fetch(BASE)).text();
      ok(which + "：页面 HTML 不含", !page.includes(key));
      const scan = (dir) =>
        !existsSync(dir) ||
        readdirSync(dir, { recursive: true })
          .map((f) => path.join(dir, String(f)))
          .filter((f) => statSync(f).isFile() && statSync(f).size < 40e6)
          .every((f) => !readFileSync(f).includes(key));
      ok(which + "：前端源码 src/ 不含", scan(path.join(ROOT, "src")));
      ok(which + "：构建产物 dist/ 不含", scan(path.join(ROOT, "dist")), existsSync(path.join(ROOT, "dist")) ? "" : "（尚未构建）");
      let tracked = false;
      try {
        execFileSync("git", ["grep", "-q", "-F", key], { cwd: ROOT, stdio: "ignore" });
        tracked = true;
      } catch {}
      ok(which + "：Git 跟踪的文件不含", !tracked);
      let ignored = false;
      try {
        execFileSync("git", ["check-ignore", "-q", ".env"], { cwd: ROOT, stdio: "ignore" });
        ignored = true;
      } catch {}
      ok(".env 已被 .gitignore 忽略", ignored);
    }
  }
}

const failed = results.filter((x) => !x).length;
console.log(`\n模型与语音接入验收：${results.length - failed}/${results.length} 通过`);
process.exit(failed ? 1 : 0);
