// 机器人咖啡厅 · 页面里的模型调用（都经过本机后端 /api/ai/task/coffee.*，密钥不进浏览器）
// SAIG 同一把密钥同时只能处理少量请求（多了会返回 429「同类请求正在处理」），
// 所以本页的模型调用排成一队：伙伴主动发起的（口令、整理时段、培训答疑）优先，
// 后台的「排班说明」会让路（被打断后稍后重新生成）。
import { runTask, streamTask, withFallback, AiClientError } from "../../ai.js";
import { normalizeAvail, ruleAvail, ruleIntent, ruleAnswer, maskPrivate } from "./assist.js";

let running = null;
const waiting = [];
function next() {
  if (running || !waiting.length) return;
  const job = waiting.shift();
  running = job;
  job.fn(job.ctrl.signal)
    .then(job.resolve, job.reject)
    .finally(() => {
      running = null;
      next();
    });
}
/** 排队执行一次模型调用；background=true 的任务会被伙伴主动发起的调用打断 */
export function enqueue(fn, { background = false, signal } = {}) {
  return new Promise((resolve, reject) => {
    const ctrl = new AbortController();
    const job = { fn, ctrl, background, resolve, reject };
    signal?.addEventListener(
      "abort",
      () => {
        const i = waiting.indexOf(job);
        if (i >= 0) waiting.splice(i, 1), reject(new AiClientError("aborted"));
        ctrl.abort();
      },
      { once: true },
    );
    if (background) waiting.push(job);
    else {
      if (running?.background) running.ctrl.abort();
      const i = waiting.findIndex((j) => j.background);
      waiting.splice(i < 0 ? waiting.length : i, 0, job);
    }
    next();
  });
}

const ms = (t0) => Math.round(performance.now() - t0);

/** 口令 → 意图。失败时回到规则解析器，并把原因带回页面 */
export async function understand(text, context, history) {
  const t0 = performance.now();
  const r = await withFallback(
    () => enqueue((signal) => runTask("coffee.command", { text: maskPrivate(text), context, history }, { signal, timeoutMs: 20000 })),
    () => ruleIntent(text),
  );
  return r.source === "ai" ? { intent: r.value.intent, source: "ai", model: r.value.model, ms: ms(t0) } : { intent: r.value, source: "rule", error: r.error, ms: ms(t0) };
}

/** 一句话可用时段 → 校验后的结构（模型与规则走同一个 normalizeAvail） */
export async function parseAvailability(text) {
  const t0 = performance.now();
  const r = await withFallback(
    () => enqueue((signal) => runTask("coffee.availability", { text: maskPrivate(text) }, { signal, timeoutMs: 30000 })),
    () => normalizeAvail(ruleAvail(text)),
  );
  return r.source === "ai" ? { parsed: r.value.parsed, source: "ai", model: r.value.model, ms: ms(t0) } : { parsed: r.value, source: "rule", error: r.error, ms: ms(t0) };
}

/** 流式任务：onDelta 收到累计文字；返回 { text, data, model, ms } */
async function streamed(name, input, onDelta, { background = false, signal } = {}) {
  const t0 = performance.now();
  return enqueue(
    async (sig) => {
      let text = "",
        data = null,
        model;
      for await (const ev of streamTask(name, input, { signal: sig, timeoutMs: 60000 })) {
        if (ev.type === "delta") onDelta((text += ev.text));
        else if (ev.type === "data") data = ev.data;
        else if (ev.type === "done") model = ev.model;
      }
      if (!text) throw new AiClientError("empty", "模型没有返回内容");
      return { text, data, model, ms: ms(t0) };
    },
    { background, signal },
  );
}

/** 排班说明（后台任务） */
export function explainPlan(input, onDelta, signal) {
  return streamed("coffee.explain", input, onDelta, { background: true, signal });
}

/** 培训答疑：只依据培训材料；失败时用本机检索要点 */
export async function askTraining(course, question, onDelta, signal) {
  try {
    const r = await streamed("coffee.ask", { course, question: maskPrivate(question) }, onDelta, { signal });
    return { ...r, source: "ai" };
  } catch (error) {
    if (error?.code === "aborted") throw error;
    const text = ruleAnswer(course, question);
    onDelta(text);
    return { text, source: "rule", error: error instanceof AiClientError ? error : new AiClientError("upstream", String(error?.message || error)) };
  }
}
