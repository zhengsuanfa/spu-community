import React, { useState as useS, useEffect as useE, useRef } from "react";
import {
  ChevronRight,
  ArrowUpRight,
  BookOpen,
  Headset,
  MapPin,
  Utensils,
  BedDouble,
  Wifi,
  ShieldCheck,
  ShieldAlert,
  Landmark,
  TrainFront,
  ScrollText,
  ClipboardCheck,
  ExternalLink,
  Scale,
  Crosshair,
  Languages,
  CircleStop,
  Check,
  X,
  FileSearch,
  RotateCcw,
  Volume2,
} from "lucide-react";
import { pic, B, Tabs, Note, Ask, Dialog, Title, useStored } from "../ui.jsx";
import { streamTask } from "../ai.js";
import { AiBadge, Thinking, useAiStatus, SpeakButton } from "../ai-ui.jsx";
import { speak, stopSpeaking, speechText } from "../tts.js";
import { KB, CATS, SOURCES, FALLBACK, REDLINE, NOTEWARN } from "./guest/kb.js";
import { match, mask, detectLang, validRoom, byId, MIN_SCORE } from "./guest/match.js";
import { useDesk, nextId, waitingQueue, sysText, STAFF } from "./guest/desk.js";
import { sleep, transient } from "./guest/net.js";
import { Desk } from "./guest/Desk.jsx";
import { SelfTest } from "./guest/SelfTest.jsx";
import "./guest.css";

const ICONS = { checkin: BedDouble, breakfast: Utensils, room: Wifi, policy: ScrollText, area: MapPin, transport: TrainFront, history: Landmark };
const catOfN = (n) => CATS.find((c) => c.n === n);
const COUNT = Object.fromEntries(CATS.map((c) => [c.id, KB.filter((e) => e.cat === c.id).length]));
const TOTAL = KB.filter((e) => e.cat !== "chat").length;
const HAND_HINT = /一键转前台|转人工|Front desk”|“Front desk|tap .{0,20}front desk|button below/i;

// 在新窗口打开前台工作台（演示时由另一位同学扮演前台）
export function openDesk() {
  const url = location.href.split("#")[0] + "#guest/desk";
  const w = window.open(url, "spu-guest-desk", "popup=yes,width=1320,height=880");
  if (!w) location.hash = "guest/desk";
}

// 规则版回答文本（降级时、以及多轮对话的历史里用）
const ruleBody = (m) => (m.entry === "redline" ? REDLINE : byId(m.entry) || FALLBACK);

/* ───────── 规则版（降级）：文本里的 [A] [B] 渲染成出处角标 ───────── */
function Cite({ text }) {
  return String(text)
    .split(/(\[[AB]\])/)
    .map((p, i) =>
      /^\[[AB]\]$/.test(p) ? (
        <sup key={i} className="gs-ref" title={SOURCES[p[1]].zh}>
          {p[1]}
        </sup>
      ) : (
        p
      ),
    );
}

function Sources({ e, lang }) {
  const refs = e.src.filter((s) => SOURCES[s] && SOURCES[s].url);
  const labels = e.src.filter((s) => SOURCES[s] && !SOURCES[s].url);
  return (
    <div className="gs-src">
      {refs.length > 0 && (
        <>
          <b>{lang === "en" ? "Sources" : "出处"}</b>
          {refs.map((s) => (
            <a key={s} href={SOURCES[s].url} target="_blank" rel="noreferrer" className="source">
              <BookOpen />
              <i>{s}</i>
              {SOURCES[s][lang]}
              <ArrowUpRight />
            </a>
          ))}
        </>
      )}
      {labels.map((s) => (
        <small key={s} className="gs-label">
          <ScrollText />
          {(lang === "en" ? "Based on: " : "依据：") + SOURCES[s][lang]}
        </small>
      ))}
    </div>
  );
}

function RuleAnswer({ m, mode, debug, onHand, onAsk }) {
  const e = byId(m.entry);
  const first = mode === 2 ? "en" : mode === 1 ? "zh" : m.lang === "en" ? "en" : "zh";
  const langs = mode === 0 ? [first, first === "en" ? "zh" : "en"] : [first];
  const body = ruleBody(m);
  const hand = !e || m.entry === "handoff" || m.entry === "lostfound" || m.entry === "emergency";
  return (
    <div className="bubble gs-a gs-rule" data-src="rule" data-entry={m.entry} data-lang={first} data-err={m.err?.code || undefined}>
      {pic("tt-chat", "portrait")}
      <div>
        {m.warn && m.entry !== "redline" && (
          <p className="gs-warn" role="alert">
            <ShieldAlert />
            {REDLINE[first]}
          </p>
        )}
        {m.entry === "redline" && <ShieldAlert className="gs-warnicon" />}
        {langs.map((l, i) => (
          <p key={l} lang={l === "en" ? "en" : "zh-CN"} className={i ? "gs-second" : "gs-first"}>
            <Cite text={body[l]} />
          </p>
        ))}
        {e && e.diff && (
          <div className="gs-diff">
            <Scale />
            {e.diff[first === "en" ? 1 : 0]}
          </div>
        )}
        {e && e.cat !== "chat" && <Sources e={e} lang={first} />}
        {!e && m.sug && m.sug.length > 0 && (
          <div className="gs-sug">
            <span>{first === "en" ? "Did you mean:" : "你是不是想问："}</span>
            {m.sug.map((id) => (
              <button key={id} onClick={() => onAsk(byId(id)[first === "en" ? "qe" : "q"], id)}>
                {byId(id)[first === "en" ? "te" : "t"]}
              </button>
            ))}
          </div>
        )}
        {hand && m.entry !== "redline" && (
          <B className="primary gs-hand" icon={Headset} onClick={onHand}>
            {first === "en" ? "Front desk" : "转人工 · 联系前台"}
          </B>
        )}
        <div className="gs-meta">
          <AiBadge source="rule" error={m.err} label={first === "en" ? "Rule-based" : "规则版本"} />
          <SpeakButton text={body[first]} lang={first} en={first === "en"} className="gs-mini" />
        </div>
        {debug && (
          <small className="gs-hit">
            <Crosshair />
            {e
              ? `命中：${e.t}（${e.id}）· 得分 ${m.score ?? "—"}`
              : m.entry === "redline"
                ? "红线拦截：号码已打码，未保存原文"
                : `命中：无 · 最高分 ${m.score ?? 0} < ${MIN_SCORE}，按规则不作答`}
          </small>
        )}
      </div>
    </div>
  );
}

/* ───────── 模型回答：流式文字 + 可点开的出处角标 ───────── */
function RichText({ text, streaming, open, onCite, lang, className = "" }) {
  const parts = String(text).split(/(\[[AB]\])/);
  return (
    <p className={"stream-text gs-rt " + className + (streaming ? " streaming" : "")} lang={lang === "en" ? "en" : "zh-CN"}>
      {parts.map((p, i) =>
        /^\[[AB]\]$/.test(p) ? (
          <button
            key={i}
            type="button"
            className={"gs-cite" + (open === p[1] ? " on" : "")}
            data-ref={p[1]}
            title={SOURCES[p[1]][lang]}
            aria-label={(lang === "en" ? "Source " : "出处 ") + p[1]}
            aria-expanded={open === p[1]}
            onClick={() => onCite?.(open === p[1] ? null : p[1])}
          >
            {p[1]}
          </button>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        ),
      )}
    </p>
  );
}

function CiteCard({ refKey, lang, close }) {
  const s = SOURCES[refKey];
  return (
    <div className="gs-citecard" role="note">
      <i>{refKey}</i>
      <div>
        <b>{s[lang]}</b>
        <a href={s.url} target="_blank" rel="noreferrer">
          {lang === "en" ? "Open the source" : "打开原文"}
          <ArrowUpRight />
        </a>
      </div>
      <button type="button" className="gs-x" aria-label={lang === "en" ? "Close" : "关闭"} onClick={close}>
        <X />
      </button>
    </div>
  );
}

// 等待首字时：检索到的资料先以小卡片弹出
function Searching({ sources, wide, lang }) {
  const en = lang === "en";
  return (
    <div className="gs-searching">
      <Thinking compact label={sources ? (en ? "Writing your answer…" : "豚豚正在组织回答…") : en ? "Looking it up…" : "豚豚正在查资料…"} />
      {sources && (
        <div className="gs-found rise">
          <small>
            <FileSearch />
            {sources.length
              ? en
                ? `Found ${sources.length} note${sources.length > 1 ? "s" : ""}`
                : `找到 ${sources.length} 条资料`
              : wide
                ? en
                  ? `No keyword match—reading all ${wide} notes`
                  : `关键词没命中，模型通读全部 ${wide} 条资料`
                : en
                  ? "Nothing in the notes—answering carefully"
                  : "资料里没有相关内容，会如实说明"}
          </small>
          {sources.slice(0, 4).map((s) => (
            <span key={s.id} className={"gs-chipsrc " + s.cat}>
              {en ? s.te : s.t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function HandoffCard({ m, ticket, pos, onQuick, lang }) {
  const en = lang === "en";
  const reason = (en ? m.handoff?.reasonEn : m.handoff?.reason) || m.handoff?.reason || "";
  return (
    <div className={"gs-handoff" + (ticket ? " sent " + ticket.status : "")} role="group" aria-label={en ? "Front desk" : "转前台"}>
      <span className="gs-hicon">{ticket ? <Check /> : <Headset />}</span>
      <div>
        <b>
          {ticket
            ? ticket.status === "waiting"
              ? en
                ? `Sent to the front desk · ${ticket.id}${pos ? ` · #${pos} in queue` : ""}`
                : `已转前台 · 工单 ${ticket.id}${pos ? ` · 排队第 ${pos} 位` : ""}`
              : ticket.status === "active"
                ? en
                  ? `${STAFF.en} from the front desk has joined`
                  : `前台已接入 · ${STAFF.zh}`
                : en
                  ? `Ticket ${ticket.id} closed`
                  : `工单 ${ticket.id} 已结束`
            : en
              ? "A member of staff can help with this"
              : "这件事交给前台更稳妥"}
        </b>
        <small>{(en ? "Why: " : "原因：") + reason}</small>
      </div>
      {!ticket && (
        <B className="primary gs-hand gs-quick" icon={Headset} onClick={onQuick}>
          {en ? "Front desk" : "一键转前台"}
        </B>
      )}
    </div>
  );
}

function AiAnswer({ m, live, debug, ticket, pos, onQuick, onHand, onStop, onTranslate, onRetry }) {
  const [cite, setCite] = useS(null);
  const v = live ? { ...m, ...live } : m;
  const pending = m.ai === "pending";
  const lang = m.lang === "en" ? "en" : "zh";
  const en = lang === "en";
  const text = v.text || "";
  const sources = v.sources;
  const refs = pending ? [] : m.refs || [];
  // 出处：回答里引用到的 [A]/[B]；历史类问题即使模型漏标，也列出首条资料的出处
  const top = sources?.[0] && byId(sources[0].id);
  const used = refs.length ? refs : top?.cat === "history" ? top.src.filter((x) => x === "A" || x === "B") : [];
  const kinds = top ? top.src.filter((x) => x === "rules" || x === "area") : [];
  const diff = !pending && top?.diff && (refs.length > 1 || top.cat === "history") ? top.diff[en ? 1 : 0] : "";
  const softHand = !pending && !m.handoff && HAND_HINT.test(text);
  const tr = live?.tr ?? m.tr;
  return (
    <div
      className={"bubble gs-a gs-ai" + (pending ? " is-live" : m.ai === "done" ? " is-done" : "")}
      data-src="ai"
      data-ai={m.ai}
      data-lang={lang}
      data-top={sources?.[0]?.id || ""}
      data-wide={v.wide || undefined}
      data-refs={refs.join(",")}
      data-handoff={m.handoff ? "1" : undefined}
    >
      {pic("tt-chat", "portrait")}
      <div>
        {m.warn && (
          <p className="gs-warn" role="alert">
            <ShieldAlert />
            {REDLINE[lang]}
          </p>
        )}
        {pending && !text ? (
          <Searching sources={sources} wide={v.wide} lang={lang} />
        ) : (
          <RichText text={text} streaming={pending} open={cite} onCite={setCite} lang={lang} className="gs-first" />
        )}
        {cite && <CiteCard key={cite} refKey={cite} lang={lang} close={() => setCite(null)} />}
        {m.ai === "stopped" && (
          <p className="gs-stopped">
            {text ? (en ? "(stopped)" : "（已停止生成）") : en ? "The answer was interrupted." : "回答被中断了。"}
            <button type="button" className="link" onClick={onRetry}>
              <RotateCcw />
              {en ? "Ask again" : "重新回答"}
            </button>
          </p>
        )}
        {tr && (tr.loading || (tr.text && tr.open !== false)) && (
          <p className={"stream-text gs-second gs-tr" + (tr.loading ? " streaming" : "")} lang={tr.lang === "en" ? "en" : "zh-CN"}>
            {tr.text}
          </p>
        )}
        {diff && (
          <div className="gs-diff fade">
            <Scale />
            {diff}
          </div>
        )}
        {!pending && (used.length > 0 || kinds.length > 0) && (
          <div className="gs-src rise">
            {used.length > 0 && <b>{en ? "Sources" : "出处"}</b>}
            {used.map((s) => (
              <a key={s} href={SOURCES[s].url} target="_blank" rel="noreferrer" className="source">
                <BookOpen />
                <i>{s}</i>
                {SOURCES[s][lang]}
                <ArrowUpRight />
              </a>
            ))}
            {kinds.map((s) => (
              <small key={s} className="gs-label">
                <ScrollText />
                {(en ? "Based on: " : "依据：") + SOURCES[s][lang]}
              </small>
            ))}
          </div>
        )}
        {!pending && m.handoff && <HandoffCard m={m} ticket={ticket} pos={pos} onQuick={onQuick} lang={lang} />}
        {softHand && (
          <B className="gs-small gs-softhand" icon={Headset} onClick={onHand}>
            {en ? "Front desk" : "转人工"}
          </B>
        )}
        <div className="gs-meta">
          {!(m.ai === "stopped" && !text) &&
            (!pending && m.filled ? (
              // 模型这次没给出可显示的内容，服务端用固定话术补上：如实标注，不标成模型作答
              <AiBadge
                source="fixed"
                label={en ? "Fixed reply (model gave no usable answer)" : "固定话术（模型没给出可用回答）"}
                title={en ? "SAIG returned nothing usable, so a fixed front-desk message was shown" : "SAIG 这次没有给出可显示的内容（空回复或被输出过滤），已换成固定的转前台话术"}
              />
            ) : (
              <AiBadge
                source={pending ? "pending" : "ai"}
                model={m.model}
                ms={m.ms}
                label={pending ? (text ? (en ? "SAIG answering" : "SAIG 实时作答") : en ? "SAIG searching" : "SAIG 检索资料") : undefined}
              />
            ))}
          {pending && (
            <button type="button" className="gs-mini" onClick={onStop}>
              <CircleStop />
              {en ? "Stop" : "停止"}
            </button>
          )}
          {!pending && text && (
            <button type="button" className={"gs-mini" + (tr?.text && tr.open !== false ? " on" : "")} onClick={onTranslate} disabled={tr?.loading}>
              <Languages />
              {tr?.text && tr.open !== false ? (en ? "Hide 中文" : "收起英文") : en ? "看中文" : "Show in English"}
            </button>
          )}
          {!pending && text && <SpeakButton text={text} lang={lang} en={en} className="gs-mini" />}
          {!pending && tr?.text && !tr.loading && tr.open !== false && (
            <SpeakButton text={tr.text} lang={tr.lang} en={en} label={tr.lang === "en" ? "Listen (EN)" : "朗读中文"} className="gs-mini" />
          )}
        </div>
        {debug && (
          <small className="gs-hit">
            <Crosshair />
            {sources
              ? sources.length
                ? "检索：" + sources.map((s) => `${s.t}${s.score != null ? " " + s.score : ""}`).join(" · ")
                : v.wide
                  ? `检索：关键词没命中 → 全部 ${v.wide} 条资料交给模型`
                  : "检索：没有命中知识条目（模型会如实说明）"
              : pending
                ? "检索中…"
                : "检索：—"}
            {m.handoff ? ` · 转前台判断：${m.handoff.by === "rule" ? "规则" : m.handoff.by === "model" ? "模型" : "模型+规则"}` : ""}
            {m.redacted ? ` · 输出过滤 ${m.redacted} 句` : ""}
          </small>
        )}
      </div>
    </div>
  );
}

/* ───────── 转前台状态条：已提交 → 排队中 → 前台接入 ───────── */
function Steps({ status, en }) {
  const at = status === "waiting" ? 1 : 2;
  const items = en ? ["Sent", "In queue", "Staff joined"] : ["已提交", "排队中", "前台接入"];
  return (
    <ol className="gs-steps" data-at={at} aria-hidden="true">
      {items.map((x, i) => (
        <li key={i} className={i < at ? "done" : i === at ? "now" : ""}>
          <span />
          {x}
        </li>
      ))}
    </ol>
  );
}

export function Guest({ n, set, toast }) {
  const [mode, setMode] = useStored("guest-lang", 0);
  const [debug, setDebug] = useStored("guest-debug", true);
  // 回答完成后用火山语音自动朗读（中文「暖阳女声」、英文「Sarah」），可在对话框顶部关掉
  const [voice, setVoice] = useStored("guest-voice", true);
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const lastAsk = useRef("");
  const [chat, setChat] = useStored("guest-chat", []);
  const [mine, setMine] = useStored("guest-mine", []);
  const [desk, updateDesk] = useDesk();
  const [live, setLive] = useS({});
  const ctrls = useRef(new Map());
  const alive = useRef(true);
  const status = useAiStatus();
  const en = mode === 2;
  const topicN = useRef(catOfN(n) ? n : 0);
  if (catOfN(n)) topicN.current = n;
  const cat = catOfN(topicN.current) || CATS[0];

  // 界面语言：EN / 中文按开关；双语时跟随住客最近一次提问的语言
  const lastLang = [...chat].reverse().find((m) => m.role === "user")?.lang;
  const ui = mode === 2 ? "en" : mode === 1 ? "zh" : lastLang === "en" ? "en" : "zh";
  const T = (zh, enS) => (ui === "en" ? enS : zh);
  const myTickets = desk.filter((t) => mine.includes(t.id));
  const open = myTickets.find((t) => t.status !== "closed");
  const queue = waitingQueue(desk);
  const posOf = (t) => (t && t.status === "waiting" ? queue.findIndex((x) => x.id === t.id) + 1 : 0);
  const pos = posOf(open);

  // 上次没答完就刷新的回答标为「已中断」；离开页面时取消进行中的请求
  useE(() => {
    alive.current = true;
    setChat((c) => (c.some((m) => m.ai === "pending" && !ctrls.current.has(m.k)) ? c.map((m) => (m.ai === "pending" && !ctrls.current.has(m.k) ? { ...m, ai: "stopped" } : m)) : c));
    return () => {
      alive.current = false;
      ctrls.current.forEach((c) => c.abort());
      stopSpeaking();
    };
  }, []);

  // ── 对话数据 ──
  function add(...items) {
    setChat((c) => [...c, ...items.filter(Boolean)].slice(-80));
  }
  const patch = (k, f) => alive.current && setLive((l) => ({ ...l, [k]: { ...l[k], ...f } }));
  const drop = (k) => alive.current && setLive((l) => {
    if (!(k in l)) return l;
    const { [k]: _, ...rest } = l;
    return rest;
  });
  const commit = (k, f) => {
    if (!alive.current) return;
    setChat((c) => c.map((m) => (m.k === k ? { ...m, ...f } : m)));
  };
  // 只朗读最近一个问题的回答（住客已经问了下一句就不再读上一条）
  const autoRead = (k, text, lang) => {
    if (!voiceRef.current || !alive.current || lastAsk.current !== k) return;
    speak(speechText(text), { lang: lang === "en" ? "en" : "zh", quiet: true });
  };

  // 多轮对话：最近 3 组「住客提问 + 豚豚已答完的回答」，发给模型前都已打码。
  // 还没答完（或被中断）的提问不带上，免得模型把别的问题当成这一句的一部分去答。
  function historyFor(list) {
    const out = [];
    let ask = null;
    for (const m of list.slice(-16)) {
      if (m.role === "user" && !m.desk) ask = { role: "user", content: m.text };
      else if (m.role === "bot") {
        const t = m.src === "ai" ? (m.ai === "done" ? m.text : "") : ruleBody(m)[m.lang === "en" ? "en" : "zh"];
        if (ask && t) out.push(ask, { role: "assistant", content: t.slice(0, 600) });
        ask = null;
      }
    }
    return out.slice(-6);
  }

  // 降级：规则版本回答（离线、没配密钥、模型报错时）
  function ruleFields(question, lang, masked, err) {
    const r = match(question);
    let entry = r.id;
    if (masked && entry === "fallback") entry = "redline";
    return {
      src: "rule",
      ai: undefined,
      entry,
      score: r.score,
      lang,
      warn: masked > 0,
      sug: entry === "fallback" ? r.ranked.map((x) => x.id).filter((id) => byId(id).cat !== "chat") : undefined,
      err: err ? { code: err.code || "upstream", friendly: err.friendly || err.message || String(err) } : undefined,
    };
  }

  async function answer(k, input, masked, attempt = 0) {
    const ac = new AbortController();
    ctrls.current.set(k, ac);
    let text = "", sources = null, wide = 0, fin = null, meta = {}, any = false;
    const t0 = performance.now();
    try {
      for await (const ev of streamTask("guest.answer", input, { signal: ac.signal })) {
        if (ev.type === "data") {
          const d = ev.data || {};
          if (d.sources) {
            sources = d.sources;
            wide = d.wide || 0;
            patch(k, { sources, wide });
          } else if (typeof d.replace === "string") {
            text = d.replace;
            any = true;
            patch(k, { text });
          } else if (d.done) fin = d.done;
        } else if (ev.type === "delta") {
          text += ev.text;
          any = true;
          patch(k, { text });
        } else if (ev.type === "done") meta = ev;
      }
      if (!fin) throw Object.assign(new Error("模型响应意外结束"), { code: "upstream", friendly: "模型响应意外结束" });
      commit(k, {
        ai: "done",
        text,
        sources: sources || [],
        wide,
        refs: fin.refs || [],
        handoff: fin.handoff || null,
        redacted: fin.redacted || 0,
        filled: !!fin.filled,
        model: meta.model,
        ms: meta.ms ?? Math.round(performance.now() - t0),
      });
      autoRead(k, text, input.lang);
    } catch (e) {
      if (ac.signal.aborted) {
        commit(k, { ai: "stopped", text, sources: sources || [] });
        return;
      }
      // 模型繁忙（429）或后端重启、还没出字：稍等再试（最多两次），仍不行就回到规则版本（不无限重试）
      if (transient(e, ac.signal) && attempt < 2 && !any) {
        await sleep(1800 * (attempt + 1));
        if (!alive.current) return;
        drop(k);
        return answer(k, input, masked, attempt + 1);
      }
      const f = ruleFields(input.question, input.lang, masked, e);
      commit(k, f);
      autoRead(k, ruleBody(f)[input.lang === "en" ? "en" : "zh"], input.lang);
    } finally {
      if (ctrls.current.get(k) === ac) ctrls.current.delete(k);
      drop(k);
    }
  }

  // ── 提问 ──
  function say(raw, opts = {}) {
    const t0 = String(raw || "").trim();
    if (!t0) return;
    const { text, masked } = mask(t0);
    const qlang = opts.ref ? opts.lang || detectLang(text) : detectLang(text);
    const t = Date.now();
    stopSpeaking(); // 住客开始问下一句：停掉正在读的回答
    lastAsk.current = "b" + t;
    const user = { k: "u" + t, t, role: "user", text, lang: qlang, ref: opts.ref, warn: masked > 0 };
    if (open && !opts.bot) {
      // 已转人工：输入的话发给前台（已打码）
      updateDesk((list) => list.map((x) => (x.id === open.id ? { ...x, msgs: [...x.msgs, { from: "guest", text, t }] } : x)));
      user.desk = open.id;
      add(user, masked ? { k: "b" + t, t: t + 1, role: "bot", src: "rule", entry: "redline", lang: qlang } : null);
      return;
    }
    // 回答语言：EN / 中文开关优先；双语时用提问者的语言
    const lang = mode === 2 ? "en" : mode === 1 ? "zh" : qlang === "en" ? "en" : "zh";
    const k = "b" + t;
    const input = { question: text, lang, hint: opts.ref || undefined, history: historyFor(chat) };
    add(user, { k, t: t + 1, role: "bot", src: "ai", ai: "pending", lang, q: text, hint: opts.ref, warn: masked > 0 });
    answer(k, input, masked);
  }
  const askEntry = (id, lang = en ? "en" : "zh") => {
    const e = byId(id);
    say(lang === "en" ? e.qe : e.q, { bot: true, ref: id, lang });
  };
  function retry(m) {
    lastAsk.current = m.k;
    commit(m.k, { ai: "pending", text: "", sources: undefined });
    answer(m.k, { question: m.q, lang: m.lang, hint: m.hint, history: historyFor(chat.slice(0, chat.findIndex((x) => x.k === m.k) - 1)) }, m.warn ? 1 : 0);
  }

  // ── 翻译：把一条回答译成另一种语言（流式） ──
  async function translate(m) {
    const cur = m.tr;
    if (cur?.text) {
      commit(m.k, { tr: { ...cur, open: cur.open === false } });
      return;
    }
    const to = m.lang === "en" ? "zh" : "en";
    let text = "";
    patch(m.k, { tr: { lang: to, text: "", loading: true } });
    try {
      for await (const ev of streamTask("guest.translate", { text: m.text, to, ids: (m.sources || []).map((s) => s.id) })) {
        if (ev.type === "delta") text += ev.text;
        else if (ev.type === "data" && typeof ev.data?.replace === "string") text = ev.data.replace;
        patch(m.k, { tr: { lang: to, text, loading: true } });
      }
      commit(m.k, { tr: { lang: to, text, open: true } });
    } catch (e) {
      toast(T("翻译暂不可用：", "Translation unavailable: ") + (e?.friendly || e?.message || ""));
    } finally {
      drop(m.k);
    }
  }

  // ── 路由：点左侧话题或从导航页打开 #guest/1 等时，自动问该话题的代表问题 ──
  const prevN = useRef(null);
  useE(() => {
    const prev = prevN.current;
    prevN.current = n;
    const c = catOfN(n);
    if (!c) return;
    if (prev === null) {
      // 首次打开：对话为空时问该话题的代表问题；直接打开话题链接（如 #guest/1）且最后一个回答不是这个话题时也补问。
      // 只是刷新 #guest 不重复提问（每次提问都会调用模型）。
      const lastBot = [...chat].reverse().find((m) => m.role === "bot");
      const lastId = lastBot ? (lastBot.src === "ai" ? lastBot.sources?.[0]?.id || lastBot.hint : lastBot.entry) : "";
      const lastCat = lastId && byId(lastId) ? byId(lastId).cat : "";
      if (!chat.length || (n !== 0 && lastCat !== c.id)) askEntry(c.lead);
      return;
    }
    if (prev === n || prev === 5 || typeof prev === "string") return;
    askEntry(c.lead);
  }, [n]);

  // ── 滚动到底部 ──
  const thread = useRef();
  const items = [...chat];
  for (const tk of myTickets)
    tk.msgs.forEach((m, i) => {
      if (m.from !== "guest") items.push({ ...m, k: tk.id + "-" + i, role: m.from, id: tk.id });
    });
  items.sort((a, b) => a.t - b.t);
  const liveLen = Object.values(live).reduce((s, x) => s + (x.text?.length || 0) + (x.sources ? 1 : 0) + (x.tr?.text?.length || 0), 0);
  useE(() => {
    const el = thread.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, mode, open && open.status, liveLen]);

  // ── 转前台 ──
  const [room, setRoom] = useS("");
  const [roomErr, setRoomErr] = useS("");
  const [note, setNote] = useS("");
  const recent = chat.filter((m) => m.role === "user").slice(-3).map((m) => m.text);
  const noteWarn = mask(note).masked > 0 || /\*{4,}/.test(note);
  function closeDialog() {
    set(topicN.current);
  }
  function createTicket({ room: r = "", note: nt = "", via = "", lang = ui }) {
    const t = Date.now();
    const m = mask(nt.trim());
    let id = "";
    updateDesk((list) => {
      id = nextId(list);
      return [
        ...list,
        {
          id,
          created: t,
          lang,
          room: r.trim().toUpperCase(),
          note: m.text,
          via,
          recent,
          masked: ([...recent, m.text].join(" ").match(/\*{4,}/g) || []).length,
          status: "waiting",
          staff: "",
          msgs: [{ from: "system", kind: "created", id, t }],
        },
      ];
    });
    setMine((x) => [...x, id]);
    return id;
  }
  function handoff() {
    if (!validRoom(room)) {
      setRoomErr(T("房间号只填数字，如 302。", "Room number only, e.g. 302."));
      return;
    }
    const id = createTicket({ room, note });
    setNote("");
    setRoom("");
    setRoomErr("");
    toast(T("已转前台 · 工单 " + id, "Sent to the front desk · " + id));
    closeDialog();
  }
  // 回答里的「一键转前台」：不用填表，模型给出的原因和最近的问题一起转过去
  function quick(m) {
    if (open) {
      commit(m.k, { ticket: open.id });
      toast(T("你已在前台队列中 · " + open.id, "You're already in the queue · " + open.id));
      return;
    }
    const id = createTicket({ note: m.handoff?.reason ? "需要人工：" + m.handoff.reason : "", via: "ai", lang: m.lang === "en" ? "en" : "zh" });
    commit(m.k, { ticket: id });
    toast(T("已转前台 · 工单 " + id, "Sent to the front desk · " + id));
  }
  function stopTicket() {
    if (!open) return;
    const kind = open.status === "waiting" ? "cancel" : "guestEnd";
    updateDesk((list) => list.map((x) => (x.id === open.id ? { ...x, status: "closed", msgs: [...x.msgs, { from: "system", kind, t: Date.now() }] } : x)));
  }
  const handBtn = () => set(5);

  // ── 子页面：前台工作台 / 自测 ──
  if (n === "desk") return <Desk list={desk} update={updateDesk} toast={toast} back={() => set(topicN.current)} />;
  if (n === "test")
    return (
      <SelfTest
        back={() => set(topicN.current)}
        tryQ={(q) => {
          say(q, { bot: true });
          set(topicN.current);
        }}
      />
    );

  const both = mode === 0;
  const tl = (zh, enS) => (mode === 2 ? enS : mode === 1 ? zh : ui === "en" ? enS + " · " + zh : zh + " · " + enS);
  const userText = (m) => {
    const e = m.ref && byId(m.ref);
    if (e && mode === 2) return e.qe;
    if (e && mode === 1) return e.q;
    return m.text;
  };
  const staffText = (m) => {
    if (m.text) return [m.text];
    const first = mode === 2 ? "en" : mode === 1 ? "zh" : (open || myTickets.find((x) => x.id === m.id))?.lang === "en" ? "en" : "zh";
    return mode === 0 ? [m[first], m[first === "en" ? "zh" : "en"]] : [m[first]];
  };
  const aiOn = status?.configured;

  return (
    <div className="gs" data-mode={mode}>
      <Title
        i={3}
        title={en ? "Bagong House Guest Assistant" : null}
        desc={
          en
            ? "Check-in, breakfast, getting around and the story of the building—ask in English or Chinese. Answers are written live by the SAIG model from our house notes."
            : "入住、早餐、周边交通和这栋楼的历史，中英文都可以问豚豚；回答由 SAIG 大模型依据住宿须知与公开史料实时生成。"
        }
        extra={
          <>
            <Tabs items={["双语", "中文", "EN"]} selected={mode} change={setMode} />
            <B icon={ClipboardCheck} onClick={() => set("test")}>
              {en ? "20-question test" : "自测 20 问"}
            </B>
            <B className="primary" icon={Headset} onClick={handBtn}>
              {mode === 2 ? "Front desk" : mode === 1 ? "转人工" : "转人工 / Front desk"}
            </B>
          </>
        }
      />
      <div className="work reverse gs-work">
        <section className="panel guestnav gs-nav">
          <div className="hotel gs-hotel">
            {pic("guest")}
            <div>
              <h2>{en ? "Bagong House" : "巴公房子"}</h2>
              <span>BAGONG HOUSE · 1910</span>
              <small>{en ? "Sample house rules · demo" : "住宿须知为示例 · 演示用"}</small>
            </div>
          </div>
          <div className="topics gs-topics">
            {CATS.map((c) => {
              const I = ICONS[c.id];
              return (
                <button
                  key={c.id}
                  className={c === cat && typeof n === "number" ? "on" : ""}
                  aria-current={c === cat ? "true" : undefined}
                  onClick={() => (n === c.n ? askEntry(c.lead) : set(c.n))}
                >
                  <I />
                  <span key={"t" + mode} className="gs-xf">
                    {en ? c.en : c.zh}
                  </span>
                  <em className="gs-count">{COUNT[c.id]}</em>
                  <ChevronRight />
                </button>
              );
            })}
          </div>
          <div className="gs-navfoot">
            <small className="gs-kb">
              <BookOpen />
              {en ? `${TOTAL} notes for the model · history facts cited` : `知识库 ${TOTAL} 条供模型检索 · 史实标出处`}
            </small>
            <div>
              <button className="link" onClick={openDesk}>
                <ExternalLink />
                {en ? "Open front-desk console" : "打开前台工作台"}
              </button>
              <button className="link" onClick={() => set("test")}>
                <ClipboardCheck />
                {en ? "20-question test" : "自测 20 问"}
              </button>
            </div>
            <small>{en ? "Demo: the front desk is role-played in another window." : "演示：前台由另一个窗口里的工作人员扮演"}</small>
          </div>
        </section>
        <section className="panel bot gs-bot">
          <i key={"sw" + mode} className="gs-sweep" aria-hidden="true" />
          <div className="botbar">
            {pic("tt-avatar", "bigav")}
            <div key={"bb" + mode} className="gs-xf">
              <h3>{en ? "Tuntun · Guest assistant" : "豚豚住客助手"}</h3>
              <small>
                <i />{" "}
                {aiOn === false
                  ? en
                    ? "Model offline · rule-based answers"
                    : "模型未连接 · 使用规则版本"
                  : !status
                    ? en
                      ? "Connecting to the model…"
                      : "正在连接模型…"
                    : en
                      ? `Online · SAIG${status.model ? " " + status.model : ""} · replies in your language`
                      : `在线 · SAIG${status.model ? " " + status.model : ""} · 自动识别中英文`}
              </small>
            </div>
            <div className="gs-tools">
              <button
                className={"gs-chip" + (debug ? " on" : "")}
                aria-pressed={debug}
                onClick={() => setDebug(!debug)}
                title="给导师看的调试信息：每条回答检索到了哪些知识条目、转前台由谁判断"
              >
                <Crosshair />
                {en ? "Retrieval hints" : "检索提示"}
              </button>
              <button
                className={"gs-chip" + (voice ? " on" : "")}
                aria-pressed={voice}
                onClick={() => {
                  if (voice) stopSpeaking();
                  setVoice(!voice);
                }}
                title="回答完成后用火山引擎豆包语音（Seed-TTS 3.0）自动朗读：中文用「暖阳女声」，英文用「Sarah」；每条回答下面也可以点「朗读」"
              >
                <Volume2 />
                {en ? "Read aloud" : "自动朗读"}
              </button>
              <B className="gs-small" icon={Headset} onClick={handBtn}>
                {en ? "Front desk" : "转人工"}
              </B>
            </div>
          </div>
          {open && (
            <div key={open.id + open.status} className={"gs-status " + open.status} role="status">
              <span className="gs-dot" />
              <div>
                <b>
                  {open.status === "waiting"
                    ? tl(`已转前台，排队第 ${pos} 位`, `You're #${pos} in the front-desk queue`)
                    : tl(`前台已接入 · ${STAFF.zh}`, `${STAFF.en} from the front desk is here`)}
                </b>
                <small>
                  {open.status === "waiting"
                    ? T("工单 " + open.id + " · 前台会在这里回复你，直接输入即可发给前台", "Ticket " + open.id + " · type here and we'll pass it on")
                    : T("现在输入的话会直接发给前台", "Messages you type now go straight to the front desk")}
                </small>
              </div>
              <Steps status={open.status} en={ui === "en"} />
              <button className="link" onClick={openDesk}>
                {en ? "Desk window" : "前台窗口"}
                <ExternalLink />
              </button>
              <B className="gs-small" onClick={stopTicket}>
                {open.status === "waiting" ? T("取消转人工", "Cancel") : T("结束人工", "End chat")}
              </B>
            </div>
          )}
          <div className="thread gs-thread" ref={thread} aria-live="polite">
            <div key={"hello" + mode} className="bubble gs-a gs-hello">
              {pic("tt-chat", "portrait")}
              <div>
                {mode !== 2 && (
                  <p>
                    你好，我是豚豚。入住、早餐、客房设施、周边、交通和巴公房子的历史，都可以问我；用中文或英文提问都行。我会根据住宿须知（示例）和公开史料作答，史实会标出处；需要真人帮忙时，点「转人工」。
                  </p>
                )}
                {mode !== 1 && (
                  <p lang="en" className={both ? "gs-second" : ""}>
                    Hi, I'm Tuntun. Ask me about check-in, breakfast, your room, the neighborhood, getting around or the history of Bagong House—in English or Chinese. I answer from our house notes and published sources, and cite the history. Tap “Front desk” any time for a real person.
                  </p>
                )}
              </div>
            </div>
            {items.map((m) =>
              m.role === "user" ? (
                <div className="bubble mine gs-u" key={m.k} data-desk={m.desk ? "1" : undefined}>
                  {pic("av-lin", "portrait")}
                  <div>
                    {userText(m)}
                    {m.desk && <small className="gs-to">{T("已发给前台", "Sent to the front desk")}</small>}
                  </div>
                </div>
              ) : m.role === "bot" ? (
                m.src === "ai" ? (
                  <AiAnswer
                    key={m.k}
                    m={m}
                    live={live[m.k]}
                    debug={debug}
                    ticket={m.ticket ? desk.find((x) => x.id === m.ticket) : null}
                    pos={m.ticket ? posOf(desk.find((x) => x.id === m.ticket)) : 0}
                    onQuick={() => quick(m)}
                    onHand={handBtn}
                    onStop={() => ctrls.current.get(m.k)?.abort()}
                    onTranslate={() => translate(m)}
                    onRetry={() => retry(m)}
                  />
                ) : (
                  <RuleAnswer key={m.k} m={m} mode={mode} debug={debug} onHand={handBtn} onAsk={(q, id) => say(q, { bot: true, ref: id })} />
                )
              ) : m.role === "staff" ? (
                <div className="bubble gs-staff" key={m.k} data-from="staff">
                  {pic("av-chen", "portrait")}
                  <div>
                    <small className="gs-who">{tl("前台 · " + STAFF.zh, "Front desk · " + STAFF.en)}</small>
                    {staffText(m).map((x, i) => (
                      <p key={i} className={i ? "gs-second" : ""}>
                        {x}
                      </p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={"gs-sys " + (m.kind || "")} key={m.k} role="status">
                  {mode === 2
                    ? sysText(m, "en")
                    : mode === 1
                      ? sysText(m, "zh")
                      : ui === "en"
                        ? sysText(m, "en") + " / " + sysText(m, "zh")
                        : sysText(m, "zh") + " / " + sysText(m, "en")}
                </div>
              ),
            )}
          </div>
          <div className="foot">
            <div className="picks">
              {cat.picks.slice(0, 3).map((id, i) => {
                const e = byId(id);
                const useEn = mode === 2 || (mode === 0 && i === 2);
                return (
                  <button key={id + mode} className="gs-xf" onClick={() => say(useEn ? e.qe : e.q, { bot: true, ref: id, lang: useEn ? "en" : "zh" })}>
                    {useEn ? e.qe : e.q}
                  </button>
                );
              })}
            </div>
            <Ask
              hint={
                open
                  ? T("发消息给前台…（请勿发送证件号码）", "Message the front desk… (no ID numbers, please)")
                  : T("用中文或英文提问，例如：Wi-Fi 密码是多少？", "Ask in English or Chinese, e.g. What's the Wi-Fi password?")
              }
              send={(t) => say(t)}
            />
            <small className="gs-privacy">
              <ShieldCheck />
              {aiOn === false
                ? T("模型未连接，当前由本机规则版本回答；证件号码会自动打码，请勿发送证件信息。", "The model is offline, so answers come from local rules. Long ID numbers are hidden automatically—please don't send ID details.")
                : T("提问会发给 SAIG 模型处理，回答由火山语音朗读；证件号、护照号等长串号码在发送前自动打码，请勿发送证件信息。", "Questions are processed by the SAIG model and answers are read aloud with Volcengine TTS. Long ID or passport numbers are hidden before sending—please don't share ID details.")}
            </small>
          </div>
        </section>
      </div>
      {n === 5 && (
        <Dialog title={mode === 2 ? "Front desk" : "转人工 · Front desk"} close={closeDialog}>
          {open ? (
            <div className="gs-dlg">
              <div className={"gs-status " + open.status}>
                <span className="gs-dot" />
                <div>
                  <b>
                    {open.status === "waiting"
                      ? tl(`已转前台，排队第 ${pos} 位`, `You're #${pos} in the queue`)
                      : tl(`前台已接入 · ${STAFF.zh}`, `${STAFF.en} has joined`)}
                  </b>
                  <small>{T("工单 " + open.id + "，回复会出现在对话里。", "Ticket " + open.id + "—replies appear in the chat.")}</small>
                </div>
              </div>
              <Note>{T("演示说明：前台由另一个窗口里的工作人员扮演。", "Demo note: the front desk is role-played in another window.")}</Note>
              <div className="gs-dlgops">
                <B onClick={openDesk} icon={ExternalLink}>
                  {T("打开前台工作台", "Open the desk console")}
                </B>
                <B onClick={stopTicket}>{open.status === "waiting" ? T("取消转人工", "Cancel request") : T("结束人工", "End chat")}</B>
              </div>
              <B className="primary full" onClick={closeDialog}>
                {T("返回对话", "Back to chat")}
              </B>
            </div>
          ) : (
            <form
              className="gs-dlg"
              onSubmit={(e) => {
                e.preventDefault();
                handoff();
              }}
            >
              <p>
                {T("前台工作人员会在这个对话里回复你。你最近的问题会一起转过去，不用重复说明。", "A member of our team will reply right here in this chat. Your recent questions go with the request, so you won't need to repeat yourself.")}
              </p>
              <div className="gs-recent">
                <b>{T("将一并转给前台", "We'll pass on")}</b>
                {recent.length ? recent.map((q, i) => <span key={i}>{q}</span>) : <span className="muted">{T("（还没有提问）", "(no questions yet)")}</span>}
              </div>
              <label>
                {T("房间号（选填）", "Room number (optional)")}
                <input
                  value={room}
                  inputMode="text"
                  placeholder={T("如 302", "e.g. 302")}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/\d{6,}/.test(v.replace(/\D/g, "")) || v.length > 5) {
                      setRoom("");
                      setRoomErr(T("这里只需要房间号，请勿填写证件号码。", "Just your room number here—please don't enter ID numbers."));
                    } else {
                      setRoom(v);
                      setRoomErr("");
                    }
                  }}
                />
                {roomErr && <em className="gs-err">{roomErr}</em>}
              </label>
              <label>
                {T("想让前台帮什么忙？（选填）", "How can we help? (optional)")}
                <textarea
                  rows={2}
                  maxLength={200}
                  value={note}
                  placeholder={T("例如：房间空调不制热", "e.g. The heating in my room isn't working")}
                  onChange={(e) => setNote(e.target.value)}
                  onBlur={() => setNote((v) => mask(v).text)}
                />
                {noteWarn && <em className="gs-err">{NOTEWARN[ui]}</em>}
              </label>
              <Note icon={ShieldCheck}>
                {T("不收集证件信息：前台不需要身份证、护照或银行卡号，请不要填写；长串号码会被自动隐藏。", "We never ask for ID: no ID card, passport or bank card numbers, please—long numbers are hidden automatically.")}
              </Note>
              <Note>
                <span>
                  {T("演示说明：前台由另一个窗口里的工作人员扮演。", "Demo note: the front desk is role-played in another window.")}{" "}
                  <button type="button" className="link gs-inline" onClick={openDesk}>
                    {T("打开前台工作台", "Open the desk console")}
                  </button>
                </span>
              </Note>
              <B className="primary full" type="submit" icon={Headset}>
                {T("确认转前台", "Connect me to the front desk")}
              </B>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
