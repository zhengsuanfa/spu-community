// 模型相关的共用界面：连接状态、来源徽标、思考中动画、流式文字、数字滚动。
import React, { useEffect, useRef, useState } from "react";
import { Sparkles, LoaderCircle, ListChecks, Square, VolumeX, Volume2, History, ShieldAlert } from "lucide-react";
import { aiStatus, onAiStatus, lastAiStatus, AI_MESSAGES } from "./ai.js";
import { speechState, onSpeech, stopSpeaking, speak, speechText } from "./tts.js";

/** 读取模型连接状态（全站共享缓存） */
export function useAiStatus() {
  const [s, set] = useState(lastAiStatus());
  useEffect(() => {
    let live = true;
    aiStatus().then((x) => live && set(x));
    const off = onAiStatus((x) => live && set(x));
    return () => {
      live = false;
      off();
    };
  }, []);
  return s;
}

/** 顶栏的全局状态小药丸 */
export function AiPill() {
  const s = useAiStatus();
  const on = s?.configured;
  const label = !s ? "模型连接中…" : on ? `SAIG · ${s.model}` : "规则版本";
  const title = !s ? "" : on ? `已连接 ${s.baseHost} 的 ${s.model}，页面通过本机后端调用` : `模型未连接：${AI_MESSAGES[s.reason] || s.reason}，各功能使用本机规则版本`;
  return (
    <span className={"ai-pill" + (on ? " on" : s ? " off" : "")} title={title} role="status" aria-label={title || label}>
      <i aria-hidden="true" />
      {label}
    </span>
  );
}

/**
 * 每条结果旁的来源徽标。
 * - ai：本次实时调用 SAIG 生成（渐变色，模型名取接口返回值）
 * - rule：模型不可用或未配置，改用本机规则版本（黄色，写明原因）
 * - snapshot：事先用 SAIG 生成好的快照、示例或历史记录（灰色，不显示耗时，不是本次生成）
 * - fixed：模型输出没通过校验，换成了固定内容（灰色，写明原因）
 * @param {{ source?: "ai"|"rule"|"pending"|"snapshot"|"fixed", model?: string, ms?: number, error?: {friendly?:string,message?:string}, label?: string, title?: string }} p
 */
export function AiBadge({ source = "ai", model, ms, error, label, title }) {
  if (source === "pending")
    return (
      <span className="ai-badge pending" role="status">
        <LoaderCircle aria-hidden="true" />
        {label || "SAIG 模型生成中"}
      </span>
    );
  if (source === "rule")
    return (
      <span className="ai-badge rule" title={title || (error ? "模型暂不可用：" + (error.friendly || error.message) : "本机规则版本")}>
        <ListChecks aria-hidden="true" />
        {label || "规则版本"}
        {error && <em>· {error.friendly || error.message}</em>}
      </span>
    );
  if (source === "snapshot")
    return (
      <span className="ai-badge snap" title={title || "事先用 SAIG 大模型" + (model ? " " + model : "") + " 生成并保存的内容，不是这次实时生成"}>
        <History aria-hidden="true" />
        {label || "快照"}
      </span>
    );
  if (source === "fixed")
    return (
      <span className="ai-badge fixed" title={title || "模型这次的输出没通过校验，已换成固定内容"}>
        <ShieldAlert aria-hidden="true" />
        {label || "固定内容（模型输出未通过校验）"}
      </span>
    );
  const name = model || lastAiStatus()?.model || "";
  return (
    <span className="ai-badge ai" title={title || "由 SAIG 大模型 " + name + " 生成"}>
      <Sparkles aria-hidden="true" />
      {label || "SAIG"}
      {name ? " · " + name : ""}
      {Number.isFinite(ms) && <em>{(ms / 1000).toFixed(1)}s</em>}
    </span>
  );
}

/** 快照、历史记录的日期标注：「快照 · 2026-12-18」。at 可以是 "YYYY-MM-DD…" 字符串或时间戳（按本机日期） */
const localDay = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const snapLabel = (kind, at) => kind + (at ? " · " + (typeof at === "number" ? localDay(at) : String(at).slice(0, 10)) : "");

/** 等待模型时的动画：发光圆点 + 骨架行 */
export function Thinking({ label = "SAIG 正在思考…", lines = 3, compact = false }) {
  return (
    <div className={"ai-thinking" + (compact ? " compact" : "")} role="status" aria-live="polite">
      <div className="orb" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="txt">
        <b>{label}</b>
        {!compact &&
          Array.from({ length: lines }, (_, i) => <span key={i} className="skeleton" style={{ width: 92 - i * 17 + "%" }} />)}
      </div>
    </div>
  );
}

/** 流式文字：结尾带闪烁光标 */
export function StreamText({ text, streaming, as: Tag = "div", className = "" }) {
  return (
    <Tag className={"stream-text " + className + (streaming ? " streaming" : "")} aria-busy={streaming || undefined}>
      {text}
    </Tag>
  );
}

/** 数字从 0（或上一个值）滚动到目标值 */
export function useCountUp(value, ms = 700) {
  const [v, setV] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !Number.isFinite(value)) {
      setV(value);
      from.current = value;
      return;
    }
    const a = from.current ?? 0, t0 = performance.now();
    let raf;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      setV(a + (value - a) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return v;
}
export function CountUp({ value, digits = 0, prefix = "", suffix = "", ms }) {
  const v = useCountUp(value, ms);
  return (
    <span className="count-up">
      {prefix}
      {Number(v).toLocaleString("zh-CN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}
      {suffix}
    </span>
  );
}

/** 语音播报状态（火山引擎 Seed-TTS 3.0，全站共用一个播放器） */
export function useSpeech() {
  const [s, set] = useState(speechState());
  useEffect(() => onSpeech(set), []);
  return s;
}

/**
 * 语音播报指示：合成中 / 播报中（声波 + 停止）/ 不可用的原因 / 空闲时显示音色。
 * 不放进 aria-live 区域，避免读屏软件重复播报。
 */
export function SpeechBadge({ className = "" }) {
  const sp = useSpeech();
  const st = useAiStatus();
  const tts = st?.tts;
  const name = sp.voice || tts?.voiceName || "";
  const title = tts?.configured ? `火山引擎 豆包语音 ${tts.model} · 音色 ${tts.voiceName}（${tts.voice}），经本机后端合成` : "火山语音未连接";
  if (sp.status === "loading")
    return (
      <span className={"tts-badge loading " + className} title={title}>
        <LoaderCircle className="spin" aria-hidden="true" />
        火山语音合成中…
      </span>
    );
  if (sp.status === "playing")
    return (
      <span className={"tts-badge playing " + className} title={title}>
        <i className="tts-bars" aria-hidden="true">
          <b />
          <b />
          <b />
          <b />
        </i>
        火山语音 · {name} 播报中{sp.cached ? "" : sp.firstMs ? ` · 首包 ${(sp.firstMs / 1000).toFixed(1)}s` : ""}
        <button type="button" className="tts-stop" onClick={stopSpeaking} aria-label="停止朗读" title="停止朗读">
          <Square aria-hidden="true" />
        </button>
      </span>
    );
  if (sp.status === "error")
    return (
      <span className={"tts-badge error " + className} title={sp.error?.message}>
        <VolumeX aria-hidden="true" />
        语音播报不可用 · {sp.error?.message}
      </span>
    );
  return (
    <span className={"tts-badge " + (tts?.configured ? "idle " : "off ") + className} title={title}>
      <i className="tts-dot" aria-hidden="true" />
      {tts?.configured ? `火山语音 · ${tts.voiceName}` : st ? "火山语音未连接" : "火山语音…"}
    </span>
  );
}

/**
 * 一条内容旁的「朗读」按钮：用火山语音读这段文字；正在读这一段时变成「播报中 · 停止」。
 * @param {{ text: string, lang?: "zh"|"en"|"auto", en?: boolean, label?: string, className?: string }} p
 */
export function SpeakButton({ text, lang = "auto", en = false, label, className = "" }) {
  const sp = useSpeech();
  const t = speechText(text);
  if (!t) return null;
  const mine = sp.text === t;
  const busy = mine && sp.status === "loading";
  const on = mine && sp.status === "playing";
  const err = mine && sp.status === "error";
  const name = label || (en ? "Listen" : "朗读");
  return (
    <button
      type="button"
      className={"tts-btn " + (on ? "on " : busy ? "busy " : err ? "err " : "") + className}
      data-tts-state={on ? "playing" : busy ? "loading" : err ? "error" : "idle"}
      aria-pressed={on || busy}
      aria-label={on || busy ? (en ? "Stop reading" : "停止朗读") : name}
      title={err ? sp.error?.message : on || busy ? (en ? "Stop reading" : "停止朗读") : en ? "Read aloud with Volcengine TTS" : "用火山引擎豆包语音朗读"}
      onClick={() => (on || busy ? stopSpeaking() : speak(t, { lang }))}
    >
      {busy ? (
        <LoaderCircle className="tts-spin" aria-hidden="true" />
      ) : on ? (
        <i className="tts-bars" aria-hidden="true">
          <b />
          <b />
          <b />
          <b />
        </i>
      ) : err ? (
        <VolumeX aria-hidden="true" />
      ) : (
        <Volume2 aria-hidden="true" />
      )}
      {busy ? (en ? "Loading…" : "合成中…") : on ? (en ? "Playing · Stop" : "播报中 · 停止") : err ? (en ? "Voice unavailable" : "朗读不可用") : name}
    </button>
  );
}
