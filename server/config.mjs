// 模型配置集中在这里：先读进程环境变量，再读项目根目录的 .env（不提交到 Git），
// 本机开发时两者都没有密钥、又设置了 SAIG_KEYCHAIN_SERVICE，再按这个服务名查 macOS 钥匙串。密钥只在服务端使用，不会发给前端，也不会打印。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function parseEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m || line.trim().startsWith("#")) continue;
    out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return out;
}

function fromKeychain(account, service) {
  if (process.platform !== "darwin") return "";
  try {
    // 没指定账户名时只按服务名查（仓库里不写任何个人账户名）
    const args = ["find-generic-password", ...(account ? ["-a", account] : []), "-s", service, "-w"];
    return execFileSync("security", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    }).trim();
  } catch {
    return "";
  }
}

let cached;
export function loadConfig({ env = process.env, fresh = false } = {}) {
  if (cached && !fresh) return cached;
  const file = parseEnvFile(path.join(ROOT, ".env"));
  const get = (k) => (env[k] !== undefined && env[k] !== "" ? env[k] : file[k]);

  // 供应商：默认 SAIG（OpenAI 兼容）。保留通用 LLM_* 变量，方便换成其他 OpenAI 兼容服务。
  let apiKey = get("SAIG_API_KEY") || get("LLM_API_KEY") || "";
  let keySource = apiKey ? (env.SAIG_API_KEY || env.LLM_API_KEY ? "env" : ".env") : "";
  // 钥匙串是可选的：只有设置了 SAIG_KEYCHAIN_SERVICE 才按这个服务名查（仓库里不写任何默认服务名和账户名）
  if (!apiKey && get("SAIG_KEYCHAIN") !== "off" && get("SAIG_KEYCHAIN_SERVICE")) {
    apiKey = fromKeychain(get("SAIG_KEYCHAIN_ACCOUNT") || "", get("SAIG_KEYCHAIN_SERVICE"));
    if (apiKey) keySource = "keychain";
  }
  const model = get("SAIG_MODEL") || get("LLM_MODEL") || "qwen4-max";
  const num = (k, d) => (Number.isFinite(+get(k)) && get(k) !== undefined ? +get(k) : d);

  cached = {
    provider: get("AI_PROVIDER") || "saig",
    baseUrl: (get("SAIG_BASE_URL") || get("LLM_BASE_URL") || "https://llm.markyin.com/v1").replace(/\/+$/, ""),
    model,
    fastModel: get("SAIG_FAST_MODEL") || model,
    visionModel: get("SAIG_VISION_MODEL") || model,
    imageModel: get("SAIG_IMAGE_MODEL") || "qwen-image-2.0",
    apiKey,
    keySource,
    disabled: get("SAIG_DISABLED") === "1",
    timeoutMs: num("SAIG_TIMEOUT_MS", 45000),
    streamTimeoutMs: num("SAIG_STREAM_TIMEOUT_MS", 60000),
    visionTimeoutMs: num("SAIG_VISION_TIMEOUT_MS", 60000),
    imageTimeoutMs: num("SAIG_IMAGE_TIMEOUT_MS", 60000),
    maxConcurrency: num("SAIG_MAX_CONCURRENCY", 4),
    maxQueue: num("SAIG_MAX_QUEUE", 24),
    rateLimitPerMin: num("SAIG_RATE_LIMIT_PER_MIN", 90),
    maxBodyBytes: num("SAIG_MAX_BODY_BYTES", 6 * 1024 * 1024),
    // 语音播报：火山引擎 豆包语音 Seed-TTS 3.0（单向流式 HTTP），密钥同样只在服务端
    tts: {
      provider: "volcengine",
      apiKey: get("VOLC_TTS_API_KEY") || "",
      keySource: get("VOLC_TTS_API_KEY") ? (env.VOLC_TTS_API_KEY ? "env" : ".env") : "",
      baseUrl: (get("VOLC_TTS_BASE_URL") || "https://voice.cn-beijing.volces.com/api/v3/text-to-speech").replace(/\/+$/, ""),
      model: get("VOLC_TTS_MODEL") || "doubao-seed-tts-3.0",
      voice: get("VOLC_TTS_VOICE") || "multi_female_kefunvsheng_v3_uranus_bigtts",
      voiceEn: get("VOLC_TTS_VOICE_EN") || "multi_female_sarah_v3_uranus_bigtts",
      sampleRate: num("VOLC_TTS_SAMPLE_RATE", 24000),
      disabled: get("VOLC_TTS_DISABLED") === "1",
      timeoutMs: num("VOLC_TTS_TIMEOUT_MS", 20000),
      maxConcurrency: num("VOLC_TTS_MAX_CONCURRENCY", 4),
      maxQueue: num("VOLC_TTS_MAX_QUEUE", 16),
      maxChars: num("VOLC_TTS_MAX_CHARS", 1200),
      rateLimitPerMin: num("VOLC_TTS_RATE_LIMIT_PER_MIN", 120), // 每个 IP 每分钟最多合成几次（与模型分开计数）
    },
  };
  return cached;
}

// 音色 ID → 中文名（只用于页面显示；完整列表见火山「音色列表-TTS3.0」）
const VOICE_NAMES = {
  multi_female_kefunvsheng_v3_uranus_bigtts: "暖阳女声",
  multi_female_tuanzi_v3_uranus_bigtts: "团子",
  multi_female_wenrouxiaoya_v3_uranus_bigtts: "温柔小雅",
  multi_female_zhixingnv_v3_uranus_bigtts: "知性女声",
  multi_male_taocheng_v3_uranus_bigtts: "小天",
  multi_male_m191_v3_uranus_bigtts: "云舟",
  multi_male_yangguangqingnian_v3_uranus_bigtts: "阳光青年",
  multi_female_sarah_v3_uranus_bigtts: "Sarah",
  multi_female_lisa_v3_uranus_bigtts: "Lisa",
  multi_male_jamie_v3_uranus_bigtts: "Jamie",
  multi_male_tim_v3_uranus_bigtts: "Tim",
};
export const voiceName = (id) => VOICE_NAMES[id] || id.replace(/_v3_uranus_bigtts$/, "").replace(/^multi_(fe)?male_/, "");

export function publicTts(cfg = loadConfig()) {
  const t = cfg.tts;
  return {
    configured: Boolean(t.apiKey) && !t.disabled,
    provider: t.provider,
    model: t.model,
    voice: t.voice,
    voiceName: voiceName(t.voice),
    voiceEn: t.voiceEn,
    voiceEnName: voiceName(t.voiceEn),
    baseHost: new URL(t.baseUrl).host,
    keySource: t.keySource || "none",
  };
}

// 给页面和日志看的配置摘要：不含密钥
export function publicConfig(cfg = loadConfig()) {
  return {
    configured: Boolean(cfg.apiKey) && !cfg.disabled,
    provider: cfg.provider,
    model: cfg.model,
    fastModel: cfg.fastModel,
    visionModel: cfg.visionModel,
    imageModel: cfg.imageModel,
    baseHost: new URL(cfg.baseUrl).host,
    keySource: cfg.keySource || "none",
    tts: publicTts(cfg),
  };
}
