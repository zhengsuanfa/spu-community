// 语音播报：火山引擎 豆包语音 Seed-TTS 3.0 单向流式（HTTP）。
//   POST {VOLC_TTS_BASE_URL}/{音色ID}/streaming，请求头 X-Api-Key；返回 JSONL：
//   {"event":"ready"} → {"event":"audio","audio":"<base64>"} … → {"event":"final","reason":"TTS_STREAM_FINAL_REASON_CLOSED"}
//   出错时 HTTP 4xx/5xx，正文 {"event":"error","error":{"type","code","message","request_id"}}。
// 页面只调用自己的后端 /api/tts；密钥只在这里使用，不打印、不下发。
import { loadConfig } from "./config.mjs";

export const TTS_MESSAGES = {
  not_configured: "后端没有配置语音密钥（VOLC_TTS_API_KEY）。",
  disabled: "语音播报已在服务端关闭（VOLC_TTS_DISABLED=1）。",
  bad_input: "要朗读的文字为空或格式不对。",
  too_long: "要朗读的文字太长。",
  auth: "语音服务密钥无效或已过期（401），请检查 VOLC_TTS_API_KEY。",
  quota: "语音服务额度不足（402），请到火山引擎控制台充值或开通。",
  forbidden: "当前密钥没有开通这个音色或模型（403）。",
  not_found: "音色或模型不存在（404），请检查 VOLC_TTS_VOICE。",
  rate_limited: "语音合成请求太频繁（429），请稍后再试。",
  upstream: "语音服务暂时不可用（5xx），请稍后再试。",
  timeout: "语音合成超时，请稍后再试。",
  network: "连不上语音服务，请检查网络。",
  busy: "同时朗读的请求太多，请稍后再试。",
  empty: "语音服务没有返回音频。",
  aborted: "已取消。",
};
const STATUS = { not_configured: 503, disabled: 503, bad_input: 400, too_long: 413, auth: 502, quota: 502, forbidden: 502, not_found: 502, rate_limited: 429, upstream: 502, timeout: 504, network: 502, busy: 503, empty: 502, aborted: 499 };

export class TtsError extends Error {
  constructor(code, message, detail) {
    super(message || TTS_MESSAGES[code] || code);
    this.code = code;
    this.status = STATUS[code] || 500;
    this.detail = detail;
  }
}

export function classifyTts(status) {
  if (status === 401) return "auth";
  if (status === 402) return "quota";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 408) return "timeout";
  if (status === 413) return "too_long";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "upstream";
  return "bad_input";
}
// 只有限流、上游 5xx、网络抖动重试一次；鉴权、额度、权限、参数、超时都不重试
const RETRYABLE = new Set(["rate_limited", "upstream", "network"]);

/* ---------- 并发：同时最多 maxConcurrency 个合成请求，其余排队，队列满了直接拒绝 ---------- */
let active = 0;
const waiting = [];
function acquire(t, signal) {
  if (active < t.maxConcurrency) {
    active++;
    return Promise.resolve();
  }
  if (waiting.length >= t.maxQueue) return Promise.reject(new TtsError("busy"));
  return new Promise((resolve, reject) => {
    const w = { resolve, reject };
    waiting.push(w);
    signal?.addEventListener("abort", () => {
      const i = waiting.indexOf(w);
      if (i >= 0) waiting.splice(i, 1), reject(new TtsError("aborted"));
    });
  });
}
function release() {
  const w = waiting.shift();
  if (w) w.resolve();
  else active = Math.max(0, active - 1);
}
export const ttsStats = () => ({ active, queued: waiting.length, cached: cache.size });

/* ---------- 缓存：同样的文字、音色、语速只合成一次（播报里「已暂停」这类短句反复出现） ---------- */
const cache = new Map();
let cacheBytes = 0;
const CACHE_MAX = 120, CACHE_BYTES = 24 * 1024 * 1024;
function remember(key, buf) {
  if (buf.length > 1024 * 1024) return;
  if (cache.has(key)) return;
  cache.set(key, buf);
  cacheBytes += buf.length;
  for (const [k, v] of cache) {
    if (cache.size <= CACHE_MAX && cacheBytes <= CACHE_BYTES) break;
    cache.delete(k);
    cacheBytes -= v.length;
  }
}
export function clearTtsCache() {
  cache.clear();
  cacheBytes = 0;
}

/* ---------- 文本整理 ---------- */
const isEnglish = (s) => {
  const letters = (s.match(/[A-Za-z]/g) || []).length;
  const han = (s.match(/[\u4e00-\u9fff]/g) || []).length;
  return letters > 8 && han === 0;
};
export function cleanText(text, max) {
  let s = String(text ?? "")
    .replace(/<[^>]+>/g, " ") // 去掉 HTML 标签
    .replace(/\d{11,}/g, (m) => m.slice(0, 3) + "号码已隐藏") // 长串数字（电话、证件）不读出来
    .replace(/\s+/g, " ")
    .trim();
  if (!s) throw new TtsError("bad_input");
  if (s.length > max) throw new TtsError("too_long", `要朗读的文字太长（${s.length} 字，上限 ${max} 字）。`);
  return s;
}

export function pickVoice(t, lang, text) {
  if (lang === "en" || (lang !== "zh" && isEnglish(text))) return t.voiceEn;
  return t.voice;
}

function ensureReady(t) {
  if (t.disabled) throw new TtsError("disabled");
  if (!t.apiKey) throw new TtsError("not_configured");
}

async function upstreamError(res) {
  let info = {};
  try {
    info = JSON.parse(await res.text())?.error || {};
  } catch {}
  const code = classifyTts(res.status);
  // 只记错误码和请求号，方便到火山控制台排查；不记密钥、不记朗读内容
  return new TtsError(code, undefined, [info.code, info.request_id].filter(Boolean).join(" "));
}

const sleep = (ms, signal) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), reject(new TtsError("aborted"))));
  });

/** 打开一次上游流，读到第一段音频才返回（这样鉴权、额度、音色错误都能在回给页面之前发现）。 */
async function open(t, voice, body, signal) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  // 首段音频要在 timeoutMs 内到达；之后整段合成最多再给 3 倍时间（长文本）
  let timer = setTimeout(() => ctrl.abort(new TtsError("timeout")), t.timeoutMs);
  const done = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  };
  let res;
  try {
    res = await fetch(`${t.baseUrl}/${encodeURIComponent(voice)}/streaming`, {
      method: "POST",
      headers: { "X-Api-Key": t.apiKey, "Content-Type": "application/json", "X-Request-Id": crypto.randomUUID() },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    done();
    if (signal?.aborted) throw new TtsError("aborted");
    if (ctrl.signal.reason instanceof TtsError) throw ctrl.signal.reason;
    throw new TtsError("network", undefined, e?.cause?.code || e?.message);
  }
  if (!res.ok) {
    const err = await upstreamError(res);
    done();
    throw err;
  }

  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  const pending = [];
  let finished = false;
  // 把上游 JSONL 解析成音频块；一个网络包里可能有半行或多行
  async function pull() {
    for (;;) {
      if (pending.length) return pending.shift();
      if (finished) return null;
      let r;
      try {
        r = await reader.read();
      } catch (e) {
        if (signal?.aborted) throw new TtsError("aborted");
        if (ctrl.signal.reason instanceof TtsError) throw ctrl.signal.reason;
        throw new TtsError("network", undefined, e?.message);
      }
      if (r.done) {
        finished = true;
        buf += dec.decode();
      } else buf += dec.decode(r.value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0 || (finished && buf.trim())) {
        const line = (i >= 0 ? buf.slice(0, i) : buf).trim();
        buf = i >= 0 ? buf.slice(i + 1) : "";
        if (!line) continue;
        let ev;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        if (ev.event === "audio" && ev.audio) pending.push(Buffer.from(ev.audio, "base64"));
        else if (ev.event === "error") {
          const code = ev.error?.type === "rate_limit_error" ? "rate_limited" : "upstream";
          throw new TtsError(code, undefined, [ev.error?.code, ev.error?.request_id].filter(Boolean).join(" "));
        } else if (ev.event === "final") finished = true;
      }
    }
  }

  let first;
  try {
    first = await pull();
  } catch (e) {
    done();
    reader.cancel().catch(() => {});
    throw e;
  }
  if (!first) {
    done();
    throw new TtsError("empty");
  }
  clearTimeout(timer);
  timer = setTimeout(() => ctrl.abort(new TtsError("timeout")), t.timeoutMs * 3);
  return {
    first,
    async *rest() {
      try {
        for (;;) {
          const c = await pull();
          if (!c) return;
          yield c;
        }
      } finally {
        done();
        reader.cancel().catch(() => {});
      }
    },
  };
}

/**
 * 合成语音（MP3）。先等到第一段音频（或错误）再返回，之后边合成边输出。
 * @param {{ text: string, lang?: "zh"|"en"|"auto", speed?: number, signal?: AbortSignal }} o
 * @returns {Promise<{ voice: string, cached: boolean, firstMs: number, chunks: AsyncIterable<Buffer> }>}
 */
export async function synthesize(o = {}, cfg = loadConfig()) {
  const t = cfg.tts;
  ensureReady(t);
  const text = cleanText(o.text, t.maxChars);
  const voice = pickVoice(t, o.lang, text);
  const speed = Number.isFinite(+o.speed) ? Math.max(0.5, Math.min(2, +o.speed)) : 1;
  const key = [voice, speed, text].join("|");
  const started = Date.now();
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key), cache.set(key, hit); // 最近用过的排到最后
    return { voice, cached: true, firstMs: 0, cancel() {}, chunks: (async function* () { yield hit; })() };
  }

  const body = {
    text,
    model_id: t.model,
    output_format: { format: "mp3", sample_rate: t.sampleRate },
    ...(speed !== 1 ? { voice_settings: { speed } } : {}),
    enable_inline_tag: false, // 页面文字里的方括号（如出处角标）照字面处理，不当作情感标签
  };

  await acquire(t, o.signal);
  let stream;
  try {
    try {
      stream = await open(t, voice, body, o.signal);
    } catch (e) {
      if (!(e instanceof TtsError) || !RETRYABLE.has(e.code) || o.signal?.aborted) throw e;
      await sleep(e.code === "rate_limited" ? 800 + Math.random() * 800 : 300 + Math.random() * 400, o.signal);
      stream = await open(t, voice, body, o.signal); // 只重试这一次
    }
  } catch (e) {
    release();
    throw e;
  }
  const firstMs = Date.now() - started;
  let released = false;
  const free = () => {
    if (!released) (released = true), release();
  };
  const rest = stream.rest();
  return {
    voice,
    cached: false,
    firstMs,
    // 调用方不读就放弃时（例如页面已断开）要调用 cancel()，释放并发名额、关闭上游连接
    cancel: () => {
      free();
      rest.return?.().catch(() => {});
    },
    chunks: (async function* () {
      const parts = [stream.first];
      let complete = false;
      try {
        yield stream.first;
        for await (const c of rest) {
          parts.push(c);
          yield c;
        }
        complete = true;
      } finally {
        free();
        if (complete) remember(key, Buffer.concat(parts));
      }
    })(),
  };
}
