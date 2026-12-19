// 语音播报：统一经自己的后端 /api/tts 调用火山引擎 豆包语音 Seed-TTS 3.0，边合成边播放。
// 不使用浏览器或操作系统自带的语音合成（speechSynthesis）；后端不可用时只显示文字并说明原因。
// 同一时间只播一段：新的播报会打断上一段（与读屏软件的习惯一致）。

const endpoint = () => {
  if (window.__AI_BASE__) return new URL("../tts", String(window.__AI_BASE__).replace(/\/?$/, "/")).href;
  if (location.protocol === "file:") return "";
  return new URL("./api/tts", document.baseURI).href;
};

export const TTS_MESSAGES = {
  offline: "离线页面没有后端，不能用火山语音播报，文字已显示在页面上。",
  network: "连不上本机后端，语音播报暂不可用。",
  timeout: "语音合成超时，请再试一次。",
  autoplay: "浏览器拦下了自动播放：先点一下页面，再试一次。",
  decode: "音频播放失败，请再试一次。",
  not_configured: "后端没有配置火山语音密钥（VOLC_TTS_API_KEY）。",
};

/** 把页面上的回答整理成适合朗读的文字：去掉出处角标 [A]、Markdown 符号和网址 */
export function speechText(t) {
  return String(t ?? "")
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\[(?:[A-Z]|\d{1,2})\]/g, "")
    .replace(/\*\*|__|`|^#+\s*/gm, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([，。；：！？、）」』,.;:!?)])/g, "$1")
    .trim();
}

/* ---------- 状态：给页面上的播报指示用 ---------- */
let state = { status: "idle", text: "", voice: "", firstMs: 0, cached: false, error: null };
const subs = new Set();
export const speechState = () => state;
export function onSpeech(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
function setState(patch) {
  state = { ...state, ...patch };
  for (const f of subs) f(state);
  // 播放状态也发一个页面事件（status / text / lang），方便录屏、检查脚本对齐声音
  if (typeof window !== "undefined" && typeof CustomEvent === "function")
    window.dispatchEvent(new CustomEvent("spu-tts", { detail: { status: state.status, text: state.text, lang: state.lang || "auto" } }));
}

/* ---------- 一个共用的 <audio>，加最近播过的音频缓存（同一句话第二次立即播放） ---------- */
let audio;
const el = () => {
  if (!audio) {
    audio = new Audio();
    audio.preload = "auto";
    audio.setAttribute("data-tts", "volcengine");
    audio.hidden = true;
    document.body.appendChild(audio); // 放进页面（隐藏），方便检查脚本和开发者工具查看播放进度
  }
  return audio;
};
const blobs = new Map();
function keep(key, blob, voice) {
  blobs.delete(key);
  blobs.set(key, { blob, voice });
  while (blobs.size > 30) blobs.delete(blobs.keys().next().value);
}

const once = (target, ev) => new Promise((resolve) => target.addEventListener(ev, resolve, { once: true }));

let seq = 0;
let ctrl = null;
let objectUrl = "";

/** 停止当前播报（也会取消还在合成的请求） */
export function stopSpeaking() {
  seq++;
  ctrl?.abort();
  ctrl = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  if (objectUrl) URL.revokeObjectURL(objectUrl), (objectUrl = "");
  if (state.status !== "idle") setState({ status: "idle" });
}

/**
 * 朗读一段文字。开始出声时返回 { ok: true }；失败时返回 { ok: false, code, message }（不抛错）。
 * @param {string} text
 * @param {{ lang?: "zh"|"en"|"auto", speed?: number, quiet?: boolean }} [o]  quiet：自动朗读，被浏览器拦下自动播放、或没有语音服务时不报错
 */
export async function speak(text, o = {}) {
  text = String(text ?? "").trim();
  if (!text) return { ok: false, code: "bad_input", message: "没有要朗读的文字。" };
  stopSpeaking();
  const my = ++seq;
  const lang = o.lang || "auto";
  const speed = o.speed || 1;
  const fail = (code, message) => {
    if (my !== seq) return { ok: false, code: "aborted" };
    const error = { code, message: message || TTS_MESSAGES[code] || "语音播报暂不可用。" };
    // 自动朗读：这里根本没有语音服务（离线单文件、没配密钥）时安静跳过；住客点「朗读」才显示原因
    if (o.quiet && (code === "offline" || code === "not_configured")) {
      setState({ status: "idle", error: null });
      return { ok: false, ...error };
    }
    setState({ status: "error", error });
    return { ok: false, ...error };
  };
  const url = endpoint();
  if (!url) {
    setState({ text });
    return fail("offline");
  }
  setState({ status: "loading", text, lang, error: null, cached: false, firstMs: 0 });
  const a = el();
  const key = lang + "|" + speed + "|" + text;

  // 播放：开始出声后返回；播完回到空闲
  const play = (voice, meta) =>
    new Promise((resolve) => {
      const done = (r) => resolve(r);
      a.onended = () => my === seq && setState({ status: "idle" });
      a.onerror = () => done(fail("decode"));
      a.onplaying = () => {
        if (my !== seq) return;
        setState({ status: "playing", voice, ...meta });
        done({ ok: true, voice, ...meta });
      };
      a.play().catch((e) => {
        if (my !== seq || e?.name === "AbortError") return done({ ok: false, code: "aborted" });
        // 自动朗读（quiet）遇到浏览器的自动播放限制：安静跳过，不显示出错；住客点「朗读」即可收听
        if (e?.name === "NotAllowedError" && o.quiet) {
          setState({ status: "idle" });
          return done({ ok: false, code: "autoplay" });
        }
        done(fail(e?.name === "NotAllowedError" ? "autoplay" : "decode"));
      });
    });

  const hit = blobs.get(key);
  if (hit) {
    objectUrl = URL.createObjectURL(hit.blob);
    a.src = objectUrl;
    return play(hit.voice, { cached: true, firstMs: 0 });
  }

  ctrl = new AbortController();
  const c = ctrl;
  const timer = setTimeout(() => c.abort("timeout"), 25000);
  let r;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, lang, speed }),
      signal: c.signal,
    });
  } catch {
    clearTimeout(timer);
    if (my !== seq) return { ok: false, code: "aborted" };
    return fail(c.signal.reason === "timeout" ? "timeout" : "network");
  }
  if (!r.ok) {
    clearTimeout(timer);
    let j = {};
    try {
      j = await r.json();
    } catch {}
    return fail(j.code || "upstream", j.message);
  }
  if (my !== seq) return { ok: false, code: "aborted" };
  const voice = decodeURIComponent(r.headers.get("x-tts-voice-name") || "");
  const meta = { cached: r.headers.get("x-tts-cache") === "hit", firstMs: +r.headers.get("x-tts-first-ms") || 0 };

  // 支持 MediaSource 的浏览器（Chrome、Edge、桌面 Safari）收到第一段就开始放；其他浏览器下载完再放
  if (window.MediaSource && MediaSource.isTypeSupported("audio/mpeg")) {
    const ms = new MediaSource();
    objectUrl = URL.createObjectURL(ms);
    a.src = objectUrl;
    await once(ms, "sourceopen");
    if (my !== seq) return { ok: false, code: "aborted" };
    const sb = ms.addSourceBuffer("audio/mpeg");
    const reader = r.body.getReader();
    const parts = [];
    return new Promise((resolve) => {
      let settled = false;
      const settle = (p) => {
        if (!settled) (settled = true), Promise.resolve(p).then(resolve);
      };
      (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (my !== seq) {
              reader.cancel().catch(() => {});
              return settle({ ok: false, code: "aborted" });
            }
            if (done) break;
            parts.push(value);
            sb.appendBuffer(value);
            await once(sb, "updateend");
            if (!settled) settle(play(voice, meta)); // 第一段进缓冲区就开始放
          }
          clearTimeout(timer);
          if (ms.readyState === "open") ms.endOfStream();
          keep(key, new Blob(parts, { type: "audio/mpeg" }), voice);
          if (!settled) settle(fail("decode")); // 整段下载完仍没开始放（不能在已播放时把状态改成出错）
        } catch {
          clearTimeout(timer);
          if (!settled) settle(my === seq ? fail(c.signal.reason === "timeout" ? "timeout" : "network") : { ok: false, code: "aborted" });
          else if (my === seq && ms.readyState === "open") {
            try {
              ms.endOfStream(); // 已经放出的部分照常播完
            } catch {}
          }
        }
      })();
    });
  }

  let blob;
  try {
    blob = await r.blob();
  } catch {
    if (my !== seq) return { ok: false, code: "aborted" };
    return fail("network");
  } finally {
    clearTimeout(timer);
  }
  if (my !== seq) return { ok: false, code: "aborted" };
  keep(key, blob, voice);
  objectUrl = URL.createObjectURL(blob);
  a.src = objectUrl;
  return play(voice, meta);
}
