import React, { useState as useS, useEffect as useE, useRef, useMemo } from "react";
import QRCode from "qrcode";
import { phoneHint } from "../lan.js";
import {
  ArrowRight,
  ArrowUp,
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock3,
  Copy,
  ExternalLink,
  EyeOff,
  Globe,
  Image,
  Info,
  KeyRound,
  LockKeyhole,
  LockKeyholeOpen,
  Mail,
  Mic,
  Nfc,
  PenLine,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scissors,
  SearchCheck,
  ShieldCheck,
  SkipForward,
  Smartphone,
  SmartphoneNfc,
  Sparkles,
  Undo2,
  Wifi,
  X,
} from "lucide-react";
import { pic, Tag, B, Action, Section, Note, Dialog, Title, store } from "../ui.jsx";
import { runTask, streamTask, withFallback, shrinkImage, lastAiStatus, AiClientError } from "../ai.js";
import { AiBadge, Thinking, StreamText, CountUp, useAiStatus, snapLabel } from "../ai-ui.jsx";
import * as C from "./capsule/crypto.js";
import {
  QUESTIONS,
  ACKS,
  SALUTE,
  OPEN,
  LIMIT,
  sign,
  dot,
  SAMPLE,
  SAMPLE_CARD,
  SAMPLE_PIN,
  count,
  tidy,
} from "./capsule/letter.js";
import { MAX_Q, WRAP_SECS, align, audit, ruleLines, trace, tally, usedMask } from "./capsule/compose.js";
import { cardUrl, hereCardUrl, pubUrl, ndef, fits, smallest, copy, canWriteNfc, writeNfc } from "./capsule/nfc.js";
import sampleArt from "./capsule/sample-art.jpg";
import { SNAP as DEMO } from "./capsule/sample-ai.js";
import "./capsule.css";

export const COVERS = [
  ["letter", "江上日落", "最后一班轮渡"],
  ["wuhan", "豚豚在江畔", "晴空和纸飞机"],
  ["vase", "窗边小雏菊", "安静的午后"],
  ["cup", "一杯热茶", "慢慢来，不着急"],
];

const KEY = "capsule-";
const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
const coverOf = (i) => (COVERS[i & 0x7f] || COVERS[0])[0];
const coverIdx = (id) => Math.max(0, COVERS.findIndex((c) => c[0] === id));
const coverName = (id) => (COVERS[coverIdx(id)] || COVERS[0])[1];
const faceOf = (r) => (r.cover === "ai" ? r.face || "letter" : r.cover);
const hm = (iso) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}.${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const clean = (t) =>
  t
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
    .join("\n");

/* ---------- 本机存储：只在「确认保存」之后写入，且只有密文 + 元数据 ---------- */
function loadAll() {
  const out = [];
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith("spu-" + KEY)) {
        const r = store.get(k.slice(4));
        if (r && r.payload) out.push(r);
      }
  } catch {}
  return out.sort((a, b) => String(b.created).localeCompare(String(a.created)));
}
const saveRec = (r) => store.set(KEY + r.id, r);
// 存储自检：在本机全部 localStorage 里搜这封信的每一句原话，以及配图的明文字节
function storageHits(text, art) {
  const parts = clean(text)
    .split("\n")
    .filter((x) => x.length >= 2);
  const probe = art ? String(art).split(",")[1]?.slice(200, 260) : "";
  let hits = 0,
    artHits = 0;
  try {
    for (const k of Object.keys(localStorage)) {
      const v = localStorage.getItem(k) || "";
      for (const p of parts) if (v.includes(p)) hits++;
      if (probe && v.includes(probe)) artHits++;
    }
  } catch {}
  return { parts: parts.length, hits, artHits };
}
// 公开版链接：只有本人同意公开后才生成，链接里直接带正文（只有文字和预设封面，SAIG 配图不公开）
function pubPack(text, cover, open) {
  const [enc, data] = C.packText(text),
    d = C.toDays(open),
    out = new Uint8Array(4 + data.length);
  out.set([0x20 | enc, cover, d >> 8, d & 255]);
  out.set(data, 4);
  return C.b64u(out);
}
function pubParse(s) {
  const b = C.unb64u(s || "");
  if (!b || b.length < 5 || b[0] >> 4 !== 2) return null;
  return { cover: b[1], open: C.fromDays((b[2] << 8) | b[3]), text: C.unpackText(b[0] & 1, b.subarray(4)) };
}
async function urlBytes(url) {
  if (String(url).startsWith("data:")) return C.dataUrlBytes(url);
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}

/* ================= 草稿：只放在内存里（刷新即消失），确认前不写任何存储 ================= */
const fresh = () => ({
  sid: Math.random(),
  turns: [{ q: QUESTIONS[0][0], hint: QUESTIONS[0][1], src: "fixed" }], // 每轮：豚豚的问题 + 用户的回答（null = 跳过）
  extras: [], // 聊完后「补一句」
  asking: null, // 正在流式生成的追问 { k, text }
  phase: "chat", // chat → done（聊完，开始整理）
  wrap: "",
  local: false, // 用户选了「仅本机」：不调用模型
  down: null, // 模型不可用的原因（这次会话改用规则版本）
  composing: false,
  composed: null, // { lines, stats, src, model, ms, error, id }
  body: null, // 用户亲手改过的正文
  art: { status: "idle" },
  cover: "letter", // "ai" = SAIG 配图；否则是预设封面
  face: "letter", // NFC 卡片页 / 公开版用的预设封面
  picked: false,
  t0: 0,
  t1: 0,
  saved: null,
  sample: false,
});
let mem = fresh();
let ctl = null;
const subs = new Set();
function up(patch) {
  mem = { ...mem, ...(typeof patch === "function" ? patch(mem) : patch) };
  subs.forEach((f) => f(mem));
}
function useMem() {
  const [s, S] = useS(mem);
  useE(() => {
    subs.add(S);
    S(mem);
    return () => subs.delete(S);
  }, []);
  return s;
}
const signal = () => (ctl ||= new AbortController()).signal;
const live = (sid) => mem.sid === sid;
const secsOf = (m, now = Date.now()) => (m.t0 ? Math.max(0, Math.floor(((m.t1 || now) - m.t0) / 1000)) : 0);
const answered = (m) => [
  ...m.turns.filter((t) => t.a).map((t) => ({ q: t.q, a: t.a })),
  ...m.extras.map((a) => ({ q: "（聊完后补的一句）", a })),
];
const bodyOf = (m) =>
  m.body ?? (m.composed ? m.composed.lines.map((l) => l.text).join("\n") : answered(m).map((x) => x.a).join("\n"));

// 这些错误说明模型这次会话都用不了，之后直接走规则版本；超时、429 之类只影响当前这一步
const HARD = new Set(["offline", "unreachable", "not_configured", "disabled", "auth", "forbidden", "local_only", "not_found", "no_task"]);
function ruleWhy(m = mem) {
  if (m.local) return "local";
  if (m.down) return m.down;
  const st = lastAiStatus();
  if (st && !st.configured) return new AiClientError(st.reason || "not_configured");
  return null;
}
const asErr = (e) => (e instanceof AiClientError ? e : new AiClientError("upstream", String(e?.message || e)));

function startClock() {
  if (!mem.t0 && !mem.sample) up({ t0: Date.now() });
}

/** 用户回答（或聊完后补一句） */
function answer(text) {
  text = text.trim();
  if (!text || mem.saved) return;
  startClock();
  if (mem.phase === "chat") {
    const last = mem.turns[mem.turns.length - 1];
    if (!last || last.a !== undefined || mem.asking) return;
    up((m) => ({ turns: m.turns.map((t, i) => (i === m.turns.length - 1 ? { ...t, a: text } : t)) }));
    return ask();
  }
  up((m) => {
    const n = answered(m).length + 1,
      extras = [...m.extras, text];
    if (m.body !== null) return { extras, body: (m.body.trim() ? m.body + "\n" : "") + text };
    if (m.composed)
      return { extras, composed: { ...m.composed, lines: [...m.composed.lines, { text, from: [n], kind: "orig", added: "", cover: 1 }] } };
    return { extras };
  });
}
function skip() {
  const last = mem.turns[mem.turns.length - 1];
  if (mem.phase !== "chat" || mem.asking || !last || last.a !== undefined) return;
  startClock();
  up((m) => ({ turns: m.turns.map((t, i) => (i === m.turns.length - 1 ? { ...t, a: null } : t)) }));
  ask();
}

/** 下一问：SAIG 根据上一句流式追问；服务端控制轮数和时间 */
async function ask() {
  const sid = mem.sid,
    k = mem.turns.length,
    secs = secsOf(mem),
    got = mem.turns.filter((t) => t.a).length;
  if (k >= MAX_Q) return wrapUp("max");
  if (secs >= WRAP_SECS && got >= 2) return wrapUp("time");
  const why = ruleWhy();
  if (why) return up((m) => ({ turns: [...m.turns, { q: QUESTIONS[k][0], hint: QUESTIONS[k][1], src: "rule", error: why === "local" ? null : why }] }));
  up({ asking: { k, text: "" } });
  const t0 = performance.now();
  try {
    let text = "",
      data = null,
      model,
      ms;
    const turns = mem.turns.map(({ q, a }) => ({ q, a: a ?? null }));
    for await (const ev of streamTask("capsule.chat", { turns, elapsed: secs }, { signal: signal(), timeoutMs: 40000 })) {
      if (!live(sid)) return;
      if (ev.type === "delta") {
        text += ev.text;
        up({ asking: { k, text } });
      } else if (ev.type === "data") data = ev.data;
      else if (ev.type === "done") (model = ev.model), (ms = ev.ms);
    }
    if (!live(sid)) return;
    if (data?.final) {
      up({ asking: null });
      return wrapUp(data.reason);
    }
    const q = String(data?.text || text).trim();
    if (!q) throw new AiClientError("empty", "模型没有返回内容");
    // fixed：模型这次的追问没通过校验（夸奖、说教、超长等），服务端换成了固定问题，界面如实标注
    const fixed = !!data?.fixed;
    up((m) => ({ asking: null, turns: [...m.turns, { q, src: "ai", fixed, hint: fixed ? QUESTIONS[k]?.[1] : undefined, model, ms: ms ?? Math.round(performance.now() - t0) }] }));
  } catch (e) {
    if (!live(sid) || e?.code === "aborted") return;
    const err = asErr(e);
    up((m) => ({
      asking: null,
      down: HARD.has(err.code) ? err : m.down,
      turns: [...m.turns, { q: QUESTIONS[k][0], hint: QUESTIONS[k][1], src: "rule", error: err }],
    }));
  }
}

/** 聊完：整理成信 + 配图，两件事并行 */
function wrapUp(reason) {
  if (mem.phase !== "chat") return;
  up({ phase: "done", wrap: reason, asking: null });
  organize();
}
async function organize({ art = true } = {}) {
  const sid = mem.sid,
    items = answered(mem),
    answers = items.map((x) => x.a);
  if (!items.length) return up({ composed: { lines: [], src: "rule", id: Date.now() } });
  const why = ruleWhy();
  if (why) {
    up({ body: null, composed: { lines: ruleLines(answers), src: "rule", error: why === "local" ? null : why, local: why === "local", id: Date.now() } });
    return;
  }
  up({ composing: true });
  if (art && mem.art.status !== "done") makeArt();
  let r;
  try {
    r = await withFallback(
      () => runTask("capsule.compose", { answers: items }, { signal: signal(), timeoutMs: 60000 }),
      () => ({ lines: ruleLines(answers) }),
    );
  } catch {
    return; // 已取消
  }
  if (!live(sid)) return;
  let lines = r.value.lines || [];
  // 前端再核一遍：任何一行超出原话范围，都按同样的规则退回原话
  if (r.source === "ai" && !lines.every((l) => align(l.text, answers).ok)) lines = audit(lines, answers).lines;
  up((m) => ({
    composing: false,
    body: null,
    down: r.source === "rule" && HARD.has(r.error?.code) ? r.error : m.down,
    composed: { lines, stats: r.value.stats, src: r.source, model: r.model, ms: r.ms, error: r.error, id: Date.now() },
  }));
}

/** SAIG 配图：先写不含个人信息的画面描述，再文生图；前端压成 JPEG，随信加密保存 */
async function makeArt({ again = false } = {}) {
  const sid = mem.sid,
    items = answered(mem);
  if (!items.length || ruleWhy()) return;
  const prev = mem.art.status === "done" ? mem.art : mem.art.prev || null;
  const tries = (mem.art.tries || 0) + 1;
  up({ art: { status: "scene", tries, prev, title: again ? prev?.title : "", scene: again ? prev?.scene : "" } });
  const t0 = performance.now();
  try {
    const input = again && prev?.scene ? { answers: items, scene: prev.scene, title: prev.title } : { answers: items };
    let model;
    for await (const ev of streamTask("capsule.art", input, { signal: signal(), timeoutMs: 110000 })) {
      if (!live(sid)) return;
      if (ev.type === "data" && ev.data?.stage === "scene") {
        const d = ev.data;
        up((m) => ({ art: { ...m.art, status: "image", title: d.title, scene: d.scene, prompt: d.prompt, scrubbed: d.scrubbed, fallback: !!d.fallback, sceneMs: d.sceneMs } }));
      } else if (ev.type === "data" && ev.data?.stage === "image") {
        const jpg = await shrinkImage(ev.data.dataUrl, 512, 0.8);
        if (!live(sid)) return;
        const d = ev.data;
        up((m) => ({
          art: { ...m.art, status: "done", dataUrl: jpg, imageModel: d.imageModel, imageMs: d.imageMs, key: Date.now(), prev: null },
          cover: m.picked && m.cover !== "ai" ? m.cover : "ai",
        }));
      } else if (ev.type === "done") model = ev.model;
    }
    if (live(sid)) up((m) => ({ art: { ...m.art, model, ms: Math.round(performance.now() - t0) } }));
  } catch (e) {
    if (!live(sid) || e?.code === "aborted") return;
    const err = asErr(e);
    up((m) => ({
      down: HARD.has(err.code) ? err : m.down,
      art: prev ? { ...prev, status: "done", tries, error: err } : { status: "error", tries, error: err },
    }));
  }
}

function resetAll() {
  ctl?.abort();
  ctl = null;
  mem = fresh();
  subs.forEach((f) => f(mem));
}
function loadDemo() {
  ctl?.abort();
  ctl = null;
  // 示例快照：GEN=1 node scripts/check-33.mjs 真实调用 SAIG 生成（追问、整理稿、配图），页面标「快照 · 日期」
  const turns = SAMPLE.map((a, k) => {
    if (!k) return { q: QUESTIONS[0][0], hint: QUESTIONS[0][1], src: "fixed", a };
    const c = DEMO.chat[k - 1];
    return { q: c.q, src: "ai", fixed: c.fixed, hint: c.fixed ? QUESTIONS[k]?.[1] : undefined, model: c.model, snap: DEMO.at, sample: true, a };
  });
  mem = {
    ...fresh(),
    sample: true,
    turns,
    phase: "done",
    wrap: "max",
    composed: { lines: audit(DEMO.compose.lines, SAMPLE).lines, stats: DEMO.compose.stats, src: "ai", model: DEMO.compose.model, snap: DEMO.at, sample: true, id: 1 },
    art: { status: "done", dataUrl: sampleArt, title: DEMO.art.title, scene: DEMO.art.scene, scrubbed: DEMO.art.scrubbed, fallback: DEMO.art.fallback, imageModel: DEMO.art.imageModel, snap: DEMO.at, sample: true, key: 1 },
    cover: "ai",
  };
  subs.forEach((f) => f(mem));
}

/** 本人确认后：用开启密码加密信（和 SAIG 配图），只把密文写进本机 */
async function sealNow(pin) {
  const m = mem,
    t1 = Date.now(),
    text = clean(bodyOf(m));
  const ai = m.cover === "ai" && m.art.dataUrl;
  const artPlain = ai ? C.packArt(await urlBytes(m.art.dataUrl), { title: m.art.title || "", model: m.art.imageModel || "" }) : null;
  const face = ai ? m.face : m.cover;
  const r = await C.sealCapsule(text, pin, { cover: coverIdx(face) | (ai ? 0x80 : 0), open: OPEN, art: artPlain });
  const id = t1.toString(36);
  const rec = {
    id,
    v: 2,
    payload: C.b64u(r.payload),
    cover: ai ? "ai" : m.cover,
    open: OPEN,
    created: new Date(t1).toISOString(),
    visibility: "private",
    bytes: r.payload.length,
    chars: count(text),
    seconds: m.t0 ? Math.round((t1 - m.t0) / 1000) : null,
  };
  if (ai) Object.assign(rec, { face, art: C.b64u(r.art), artBytes: r.art.length });
  if (m.sample) rec.sample = true;
  saveRec(rec);
  up({ t1, saved: { id, text, art: ai ? m.art.dataUrl : null, artTitle: ai ? m.art.title : "" } });
  return rec;
}

/* ================================ 页面 ================================ */
export function Capsule({ n, args, set, toast }) {
  const s = useMem();
  const [hl, setHl] = useS([]),
    [showSrc, Src] = useS(true),
    [open, setOpen] = useS(-1),
    [now, tick] = useS(Date.now()),
    [ask, Ask] = useS(""),
    [, refresh] = useS(0);
  const view = n === 2 || n === "demo" ? 0 : n;
  // 示例：虚构回答 + 预先录下的 SAIG 结果，仅用于截图/快速看效果，界面会标明
  useE(() => {
    if (n === "demo" && s.turns[0].a === undefined && s.phase === "chat" && !s.saved) loadDemo();
  }, [n]);
  useE(() => {
    if (!s.t0 || s.t1) return;
    const t = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [s.t0, s.t1]);
  useE(() => setOpen(-1), [s.composed?.id]);

  const items = answered(s),
    answers = items.map((x) => x.a),
    questions = items.map((x) => x.q);
  const body = bodyOf(s);
  const lines = useMemo(
    () => trace(body, answers, s.composed?.lines || null, s.composed?.src),
    [body, answers.join("\n"), s.composed],
  );
  const stats = tally(lines);
  const chars = count(body);
  const secs = secsOf(s, now);

  if (view === "card") return <CardPage payload={args[0]} toast={toast} />;
  if (view === "pub") return <PublicPage payload={args[0]} />;

  const restart = () => {
    if (!s.saved && (items.length || s.body)) return Ask("restart");
    reset();
  };
  const reset = () => {
    resetAll();
    Ask("");
    setHl([]);
    location.hash = "capsule";
    toast("已清空，重新开始");
  };
  const saved = loadAll();
  const extra = (
    <>
      <Tag>
        <LockKeyhole />
        仅自己可见
      </Tag>
      <B icon={Archive} onClick={() => set("mine")}>
        我的胶囊{saved.length ? ` · ${saved.length}` : ""}
      </B>
      <B icon={RotateCcw} onClick={restart}>
        重新开始
      </B>
    </>
  );
  const restartDialog = ask === "restart" && (
    <Dialog title="清空这份草稿？" close={() => Ask("")}>
      <p className="cp-dtext">草稿只在内存里，清空后无法恢复。已经保存的胶囊不受影响。</p>
      <B className="full primary" icon={RotateCcw} onClick={reset}>
        清空并重新开始
      </B>
      <B className="full" onClick={() => Ask("")}>
        继续写
      </B>
    </Dialog>
  );

  if (view === "mine")
    return (
      <>
        <Title
          i={4}
          title="我的胶囊"
          desc="本机只存密文和元数据；读信需要开启密码。草稿从不保存。"
          extra={
            <>
              <Tag>
                <LockKeyhole />
                仅自己可见
              </Tag>
              <B icon={PenLine} onClick={() => set(0)}>
                {s.saved || !items.length ? "写一封新的" : "回到草稿"}
              </B>
            </>
          }
        />
        <Mine id={args[0]} list={saved} set={set} toast={toast} refresh={() => refresh((x) => x + 1)} />
      </>
    );

  if (view === 5)
    return (
      <>
        <Title i={4} extra={extra} />
        <Saved id={args[0] || s.saved?.id} list={saved} mem={s} secs={secs} set={set} toast={toast} refresh={() => refresh((x) => x + 1)} />
        {restartDialog}
      </>
    );

  /* ---------------- 陪聊 / 编辑 / 配图 + 信件预览 ---------------- */
  const sealed = !!s.saved;
  const v = sealed && [1, 3, 4].includes(view) ? 0 : view;
  const doTidy = () => {
    if (!body.trim()) return toast("信里还没有内容");
    const t = tidy(body);
    if (!t.cut) return toast("没有可删的口头语，原文不变");
    startClock();
    up({ body: t.text });
    toast(`精简：删去 ${t.cut} 个字（${t.words.join("、") || "重复标点"}），没有新增任何字`);
  };
  const left =
    v === 1 ? (
      <Editor s={s} body={body} chars={chars} doTidy={doTidy} back={() => set(0)} />
    ) : v === 3 ? (
      <Covers s={s} back={() => set(0)} toast={toast} />
    ) : (
      <Chat s={s} secs={secs} hl={hl} setHl={setHl} toast={toast} sealed={sealed} />
    );
  return (
    <>
      <Title i={4} extra={extra} />
      <div className="work cp-work">
        {left}
        <Preview
          s={s}
          lines={lines}
          stats={stats}
          answers={answers}
          questions={questions}
          hl={hl}
          setHl={setHl}
          showSrc={showSrc}
          Src={Src}
          open={open}
          setOpen={setOpen}
          chars={chars}
          secs={secs}
          sealed={sealed}
          set={set}
          doTidy={doTidy}
        />
      </div>
      {v === 4 && (
        <Confirm
          s={s}
          body={body}
          chars={chars}
          secs={secs}
          close={() => set(0)}
          done={async (pin) => {
            await sealNow(pin);
            toast("已保存 · 加密 · 仅本人可见");
            set(5);
          }}
        />
      )}
      {restartDialog}
    </>
  );
}

/* ---------------- 左栏：陪聊 ---------------- */
function Msg({ user, no, hl, setHl, children, className = "" }) {
  return (
    <div
      className={"bubble" + (user ? " mine cp-ans" : "") + (user && hl.includes(no) ? " cp-hl" : "") + (className ? " " + className : "")}
      onMouseEnter={user ? () => setHl([no]) : undefined}
      onMouseLeave={user ? () => setHl([]) : undefined}
    >
      {pic(user ? "av-lin" : "tt-chat", "portrait")}
      <div>
        {children}
        {user && <em className="cp-no">回答 {no}</em>}
      </div>
    </div>
  );
}

function By({ t }) {
  if (t.src === "ai" && t.fixed)
    return <AiBadge source="fixed" label="固定问题（模型输出未通过校验）" title="SAIG 这次的追问没通过校验（夸奖、说教、没有问号或太长），已换成固定问题" />;
  if (t.src === "ai" && t.snap) return <AiBadge source="snapshot" model={t.model} label={snapLabel("追问快照", t.snap)} />;
  if (t.src === "ai") return <AiBadge source="ai" model={t.model} ms={t.ms} label="SAIG 追问" />;
  if (t.src === "rule")
    return <AiBadge source="rule" error={t.error || undefined} label={t.error ? "规则提问" : "仅本机 · 固定问题"} />;
  return null;
}

function Chat({ s, secs, hl, setHl, toast, sealed }) {
  const [q, Q] = useS(""),
    [listening, Lis] = useS(false),
    rec = useRef(),
    thread = useRef();
  const status = useAiStatus();
  useE(() => {
    const t = thread.current;
    if (t) t.scrollTop = t.scrollHeight;
  }, [s.turns.length, s.asking?.text, s.asking, s.phase, s.extras.length, s.composing, s.composed?.id, s.saved, s.turns.at(-1)?.a]);
  useE(() => () => rec.current?.abort?.(), []);

  const why = s.local ? "local" : s.down || (status && !status.configured ? new AiClientError(status.reason || "not_configured") : null);
  const last = s.turns[s.turns.length - 1];
  const waiting = s.phase === "chat" && !s.asking && last && last.a === undefined;
  const got = s.turns.filter((t) => t.a).length;
  const items = [];
  let no = 0;
  items.push(
    <Msg key="hi">
      嗨，我是豚豚。我们用 3 分钟聊几句，我会顺着你的话问 4 次左右，每题都能跳过。
      <br />
      聊完我把<b>你的原话</b>整理成信：只排版、不添新内容，每句都能对照原话。
    </Msg>,
  );
  s.turns.forEach((t, k) => {
    const prev = k ? s.turns[k - 1] : null;
    items.push(
      <Msg key={"q" + k} className={"cp-q-" + t.src}>
        {t.src === "rule" && k > 0 && <span className="cp-ack">{prev?.a ? ACKS[(k - 1) % ACKS.length] : "好，这题先跳过。"}</span>}
        <b className="cp-q">{t.q}</b>
        {t.hint && <small className="cp-hint">{t.hint}</small>}
        {t.src !== "fixed" && (
          <span className="cp-by">
            <By t={t} />
          </span>
        )}
      </Msg>,
    );
    if (t.a)
      items.push(
        <Msg user key={"a" + k} no={++no} hl={hl} setHl={setHl}>
          {t.a}
        </Msg>,
      );
    else if (t.a === null)
      items.push(
        <div className="cp-skip" key={"a" + k}>
          <SkipForward /> 已跳过
        </div>,
      );
  });
  if (s.asking)
    items.push(
      <Msg key="asking" className="cp-asking">
        {s.asking.text ? (
          <StreamText as="b" className="cp-q" text={s.asking.text} streaming />
        ) : (
          <span className="cp-typing" aria-label="豚豚正在想下一个问题">
            <i />
            <i />
            <i />
          </span>
        )}
        <span className="cp-by">
          <AiBadge source="pending" label="SAIG 正在顺着你的话追问" />
        </span>
      </Msg>,
    );
  if (s.phase === "done") {
    const head = { max: "5 个问题都聊完啦。", time: "时间差不多了，我们就写这些。", user: "好，就写这些。" }[s.wrap] || "好。";
    const n = s.turns.filter((t) => t.a).length;
    items.push(
      <Msg key="done" className="cp-wrapmsg">
        {head}
        {s.composing ? (
          <>
            我把你的 {n} 段原话交给 SAIG 整理成信，同时画一张配图——只排版、不添新内容。
            <Thinking compact label="SAIG 正在整理你的原话…" />
          </>
        ) : s.composed?.src === "rule" ? (
          <>右边是用你的 {n} 段原话直接排成的信{s.composed.local ? "（仅本机模式）" : "（模型暂不可用，已改用规则版本）"}。满意就点「确认保存」。</>
        ) : s.composed ? (
          <>右边是 SAIG 用你的 {n} 段原话整理的信，每行点一下就能看原话对照。满意就点「确认保存」，想改就点「编辑」；还想补一句，直接写在下面。</>
        ) : null}
      </Msg>,
    );
    s.extras.forEach((a, i) =>
      items.push(
        <Msg user key={"x" + i} no={++no} hl={hl} setHl={setHl}>
          {a}
        </Msg>,
      ),
    );
  }
  if (sealed) items.push(<Msg key="sealed">信已经加密封存。{dot(OPEN)} 见！</Msg>);

  function voice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast("这个浏览器不支持语音输入，请直接打字。");
    if (listening) return rec.current?.stop();
    const r = new SR();
    r.lang = "zh-CN";
    r.interimResults = true;
    r.onresult = (e) => Q(Array.from(e.results, (x) => x[0].transcript).join(""));
    r.onerror = (e) => toast(e.error === "not-allowed" ? "没有麦克风权限，请直接打字。" : "这次没识别成功，请直接打字。");
    r.onend = () => Lis(false);
    rec.current = r;
    startClock();
    try {
      r.start();
      Lis(true);
      toast("正在听，说完自动停。语音由浏览器联网转文字，介意可直接打字。");
    } catch {
      toast("语音输入没能启动，请直接打字。");
    }
  }

  const pct = Math.min(100, (secs / 180) * 100);
  const timer = (
    <span className={"tag cp-timer" + (secs > 180 ? " over" : s.t1 ? " done" : "")} title="从开始回答第一个问题计时，到点「确认保存」为止">
      <Clock3 />
      {s.sample ? "示例 · 不计时" : !s.t0 ? "目标 3 分钟内" : `用时 ${mmss(secs)} · 目标 3 分钟内`}
    </span>
  );
  return (
    <section className="panel bot cp-bot">
      <div className="botbar">
        {pic("tt-avatar", "bigav")}
        <div>
          <h3>豚豚陪你写</h3>
          <small className={why ? "cp-mode rule" : "cp-mode"} title={why && why !== "local" ? "模型暂不可用：" + why.friendly : undefined}>
            <i /> {why === "local" ? "仅本机" : why ? "规则版本" : "SAIG 陪聊中"}
          </small>
        </div>
        {timer}
      </div>
      <div className={"cp-clock" + (secs > 180 ? " over" : "")} aria-hidden="true">
        <i style={{ width: (s.sample ? 0 : pct) + "%" }} />
      </div>
      <div className="thread cp-thread" ref={thread} aria-live="polite">
        {items}
      </div>
      <div className="foot cp-foot">
        {sealed ? (
          <Note icon={LockKeyhole}>已封存，不能再改。想再写一封，点右上角「重新开始」。</Note>
        ) : (
          <>
            <div className="cp-steps">
              <span className="cp-dots" aria-hidden="true">
                {Array.from({ length: MAX_Q }, (_, k) => {
                  const t = s.turns[k];
                  const c = !t ? "" : t.a ? "on" : t.a === null ? "skip" : s.phase === "chat" ? "now" : "";
                  return <i key={k} className={c} />;
                })}
              </span>
              <small>{s.phase === "chat" ? `第 ${Math.min(s.turns.length, MAX_Q)} / ${MAX_Q} 问` : "聊完了"}</small>
              {waiting && (
                <button className="link cp-skipbtn" onClick={skip}>
                  跳过这题
                  <SkipForward />
                </button>
              )}
              {s.phase === "chat" && got >= 2 && (
                <button className="link cp-donebtn" onClick={() => wrapUp("user")} disabled={!!s.asking}>
                  就写这些
                  <ArrowRight />
                </button>
              )}
            </div>
            <form
              className="ask cp-ask"
              onSubmit={(e) => {
                e.preventDefault();
                if (s.asking) return;
                answer(q);
                Q("");
              }}
            >
              <input
                aria-label="写下你的回答"
                value={q}
                maxLength={100}
                placeholder={s.asking ? "豚豚在想下一个问题…" : s.phase === "chat" ? "写下你的回答，回车发送" : "还想补一句？回车加到信末尾"}
                onChange={(e) => {
                  startClock();
                  Q(e.target.value);
                }}
              />
              <button
                type="button"
                className={"cp-mic" + (listening ? " on" : "")}
                aria-label={listening ? "停止语音输入" : "语音输入"}
                aria-pressed={listening}
                title="语音输入：由浏览器转成文字（Chrome 会联网识别），介意可直接打字"
                onClick={voice}
              >
                <Mic />
              </button>
              <button aria-label="发送" type="submit" disabled={!!s.asking}>
                <ArrowUp />
              </button>
            </form>
            <div className="cp-privacy">
              <small>
                <ShieldCheck />
                {s.local
                  ? "仅本机：不调用模型，豚豚用固定问题，信由原话直接排列。"
                  : "陪聊、整理和配图时，对话会发给 SAIG 模型处理，服务端不保存；草稿只在本页内存里，确认前不写入任何存储。"}
              </small>
              <label className="cp-switch" title="打开后不再把对话发给模型">
                <input
                  type="checkbox"
                  checked={s.local}
                  onChange={(e) => {
                    up({ local: e.target.checked });
                    toast(e.target.checked ? "已切到仅本机：之后不再调用模型" : "已恢复 SAIG 陪聊");
                  }}
                />
                <span>仅本机</span>
              </label>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------------- 左栏：编辑 ---------------- */
function Editor({ s, body, chars, doTidy, back }) {
  return (
    <section className="panel result edit cp-edit">
      <Section icon={PenLine} action={<Action onClick={back}>返回对话</Action>}>
        编辑信件
      </Section>
      <div className="rule">
        <b>正文 · 称呼和落款会自动加上</b>
        <small className={chars > LIMIT ? "cp-overtext" : ""}>
          {chars} / {LIMIT}
        </small>
      </div>
      <textarea
        aria-label="编辑信件正文"
        value={body}
        maxLength={LIMIT + 60}
        placeholder="在这里改你的信"
        onChange={(e) => {
          startClock();
          up({ body: e.target.value });
        }}
      />
      <div className="cp-editops">
        <B icon={Scissors} onClick={doTidy}>
          精简口头语
        </B>
        <B icon={Undo2} onClick={() => up({ body: null })} disabled={s.body === null}>
          {s.composed?.src === "ai" ? "恢复整理稿" : "恢复原话"}
        </B>
      </div>
      <Note icon={Info}>你亲手改的字会在右侧标成橙色。「精简」只删口头语和重复标点，不加字、不改意思。</Note>
      <B className="full primary" icon={Check} onClick={back}>
        完成修改
      </B>
    </section>
  );
}

/* ---------------- 左栏：配图（SAIG 配图 + 4 张预设） ---------------- */
function Covers({ s, back, toast }) {
  const a = s.art;
  const why = ruleWhy(s);
  const busy = a.status === "scene" || a.status === "image";
  const hasAi = !!a.dataUrl;
  const choose = (id) => up(id === "ai" ? { cover: "ai", picked: true } : { cover: id, face: id, picked: true });
  return (
    <section className="panel result coverpick cp-covers">
      <Section icon={Image} action={<Action onClick={back}>返回</Action>}>
        为信件选一张图
      </Section>
      <div
        className={"cp-aitile" + (s.cover === "ai" && hasAi ? " chosen" : "") + (busy ? " busy" : "")}
        role="button"
        tabIndex={hasAi ? 0 : -1}
        aria-pressed={s.cover === "ai" && hasAi}
        aria-label="使用 SAIG 配图"
        onClick={() => hasAi && choose("ai")}
        onKeyDown={(e) => hasAi && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), choose("ai"))}
      >
        <div className="cp-aiimg">
          {busy ? (
            <Darkroom status={a.status} />
          ) : hasAi ? (
            <img key={a.key} className="cp-developed" src={a.dataUrl} alt={a.title || "SAIG 配图"} />
          ) : (
            <div className="cp-aiempty">
              <Sparkles />
            </div>
          )}
        </div>
        <div className="cp-aitext">
          <div className="cp-airow">
            <b>{hasAi ? a.title || "SAIG 配图" : "SAIG 配图"}</b>
            {s.cover === "ai" && hasAi && <CheckCircle2 className="cp-ok" />}
          </div>
          {busy ? (
            <AiBadge source="pending" label={a.status === "scene" ? "构思画面中" : "SAIG 正在作画"} />
          ) : hasAi ? (
            a.snap ? (
              <AiBadge source="snapshot" model={a.imageModel} label={snapLabel("配图快照", a.snap)} />
            ) : (
              <AiBadge source="ai" model={a.imageModel} ms={a.ms} label="SAIG" />
            )
          ) : why ? (
            <AiBadge source="rule" error={why === "local" ? undefined : why} label={why === "local" ? "仅本机不生成配图" : "配图不可用"} />
          ) : a.status === "error" ? (
            <AiBadge source="rule" error={a.error} label="配图没生成" />
          ) : (
            <small className="cp-aiwait">聊完后，SAIG 会按信的意境画一张</small>
          )}
          {a.scene && (
            <p className="cp-scene" title="交给文生图模型的画面描述">
              <em>画面描述（不含个人信息）</em>
              {a.scene}
              {a.scrubbed > 0 && <span className="cp-scrub">已去掉 {a.scrubbed} 处可能的个人信息</span>}
              {a.fallback && <span className="cp-scrub">模型的描述没通过去个人信息校验，这次用的是固定描述</span>}
            </p>
          )}
          {a.error && hasAi && <small className="cp-aierr">这次重画没成功（{a.error.friendly}），保留上一张。</small>}
          {(hasAi || a.status === "error") && !why && !a.sample && (
            <button
              className="link cp-again"
              disabled={busy || (a.tries || 0) >= 4}
              onClick={(e) => {
                e.stopPropagation();
                makeArt({ again: hasAi });
                toast(hasAi ? "按同一段画面描述重画一张…" : "重新生成配图…");
              }}
            >
              <RefreshCw />
              {(a.tries || 0) >= 4 ? "已重画 3 次" : hasAi ? "换一张" : "再试一次"}
            </button>
          )}
        </div>
      </div>
      <small className="cp-presethead">或者用预设封面</small>
      <div className="cp-covergrid">
        {COVERS.map(([id, t, sub]) => (
          <button key={id} className={s.cover === id ? "chosen" : ""} aria-pressed={s.cover === id} onClick={() => choose(id)}>
            {pic(id, "scene", t)}
            <span>
              <b>{t}</b>
              <small>{sub}</small>
              {s.cover === id && <CheckCircle2 />}
            </span>
          </button>
        ))}
      </div>
      <Note icon={Nfc}>
        SAIG 配图和信一起用开启密码加密，只存在本机。NFC 卡只有约 500 字节，卡里不放图片：别的设备打开卡片页时，卡面显示预设封面「{coverName(s.face)}」。
      </Note>
      <B className="full primary" icon={Check} onClick={back}>
        使用这张图
      </B>
    </section>
  );
}

function Darkroom({ status }) {
  return (
    <div className="cp-dark" role="status">
      <span className="cp-grain" />
      <span className="cp-sweep" />
      <b>{status === "scene" ? "构思画面…" : "显影中…"}</b>
    </div>
  );
}

/* ---------------- 右栏：信件预览 ---------------- */
function Polaroid({ s, onClick }) {
  const a = s.art;
  const busy = (a.status === "scene" || a.status === "image") && (s.cover === "ai" || !s.picked);
  const ai = !busy && s.cover === "ai" && a.dataUrl;
  return (
    <figure className={"cp-pola" + (busy ? " dev" : "")} onClick={onClick} title="换配图">
      <span className="cp-tape" aria-hidden="true" />
      <div className="cp-photo">
        {busy ? (
          <Darkroom status={a.status} />
        ) : ai ? (
          <img key={a.key} className="cp-developed" src={a.dataUrl} alt={a.title || "SAIG 配图"} />
        ) : (
          pic(s.cover, "scene", coverName(s.cover))
        )}
      </div>
      <figcaption>
        {busy ? "SAIG 作画中" : ai ? a.title || "SAIG 配图" : coverName(s.cover)}
        {ai && <Sparkles aria-label="SAIG 配图" />}
      </figcaption>
    </figure>
  );
}

const chipOf = (l) => {
  const src = l.from.length ? "答" + l.from.join("+") : "";
  if (l.by === "model") {
    if (l.reverted) return ["back", src + "·退回原话"];
    if (l.restored) return ["back", src + "·补回原话"];
    if (l.kind === "orig") return ["orig", src];
    if (l.kind === "trim") return ["trim", src + "·节选"];
    return ["ai", src + (l.added ? `·衔接${[...l.added].length}字` : "·整理")];
  }
  if (l.kind === "orig") return ["orig", src];
  if (l.kind === "trim") return ["trim", src + "·精简"];
  if (l.kind === "edit") return ["edit", src + "·你改过"];
  return ["edit", "你新写"];
};

function Compare({ l, answers, questions }) {
  const verdict =
    l.by === "model"
      ? l.reverted
        ? ["warn", `模型整理的这一行${l.reverted}，已退回你的原话。`]
        : l.restored
          ? ["warn", "模型漏掉了这段回答，已原样补回。"]
          : ["ok", `校验通过 · 原话片段占 ${Math.round((l.cover ?? 1) * 100)}% · ${l.added ? `衔接字「${l.added}」` : "没有新增任何字"}`]
      : l.by === "draft"
        ? ["ok", "这是你的原话。聊完后由 SAIG 整理（只排版，不添内容）。"]
        : l.by === "rule"
          ? ["ok", "这是你的原话（规则版本：一条回答一行，原样排列）。"]
        : l.kind === "new"
          ? ["mine", "这一行是你编辑时亲手写的。"]
          : l.kind === "edit"
            ? ["mine", "这一行你亲手改过，橙色是你写的字。"]
            : ["ok", "和你的原话一致。"];
  return (
    <div className="cp-cmp">
      {l.from.length ? (
        l.from.map((n) => {
          const a = answers[n - 1] || "";
          const mask = usedMask(l.text, a);
          const segs = [];
          [...a].forEach((c, k) => {
            const u = mask[k] ? "u" : "";
            if (segs.length && segs[segs.length - 1][1] === u) segs[segs.length - 1][0] += c;
            else segs.push([c, u]);
          });
          return (
            <div className="cp-orig" key={n}>
              <small>
                回答 {n}
                {questions[n - 1] ? ` · 问：${questions[n - 1]}` : ""}
              </small>
              <p>
                {segs.map(([t, u], k) => (u ? <mark key={k}>{t}</mark> : <span key={k}>{t}</span>))}
              </p>
            </div>
          );
        })
      ) : (
        <p className="cp-none">这一行和任何回答都对不上。</p>
      )}
      <small className={"cp-verdict " + verdict[0]}>
        {verdict[0] === "ok" ? <CheckCircle2 /> : verdict[0] === "warn" ? <CircleAlert /> : <PenLine />}
        {verdict[1]}
      </small>
    </div>
  );
}

function Preview({ s, lines, stats, answers, questions, hl, setHl, showSrc, Src, open, setOpen, chars, secs, sealed, set, doTidy }) {
  const c = s.composed;
  const badge = s.composing ? (
    <AiBadge source="pending" label="SAIG 整理中" />
  ) : c?.src === "ai" ? (
    c.snap ? (
      <AiBadge source="snapshot" model={c.model} label={snapLabel("整理稿快照", c.snap)} />
    ) : (
      <AiBadge source="ai" model={c.model} ms={c.ms} label="SAIG 整理" />
    )
  ) : c?.src === "rule" ? (
    <AiBadge source="rule" error={c.error || undefined} label={c.local ? "仅本机 · 原话直排" : "规则版本 · 原话直排"} />
  ) : null;
  const pct = stats.total ? Math.round((stats.own / stats.total) * 100) : 0;
  const pass = lines.filter((l) => l.by === "model" && !l.reverted && !l.restored).length;
  const anim = (l, i) => (l.by === "user" ? "" : " cp-ink");
  return (
    <section className="panel result cp-preview">
      <Section
        icon={Mail}
        action={
          <span className="cp-head">
            {badge}
            <span className={"cp-state" + (sealed ? " ok" : "")}>
              {sealed ? <ShieldCheck /> : <EyeOff />}
              {sealed ? "已保存 · 加密 · 仅本人可见" : "草稿 · 只在内存里"}
            </span>
          </span>
        }
      >
        信件预览
      </Section>
      {s.sample && (
        <div className="cp-samplebar">
          <Info />
          示例 · 虚构人物；追问、整理稿和配图是 {DEMO.at} 用 SAIG 对这 5 段回答实际生成的快照，不是这次实时生成（不计时）。点「重新开始」写你自己的。
        </div>
      )}
      <article className={"letter cp-letter" + (showSrc ? " src" : "") + (s.composing ? " busy" : "")}>
        <div className="paper cp-paper">
          <div className="cp-body">
          <Polaroid s={s} onClick={() => !sealed && set(3)} />
          <span className="cp-kicker">Mark印 · 写给十年后的自己</span>
          <p className="cp-salute">{SALUTE}</p>
          {lines.length ? (
            lines.map((l, i) => {
              const [kind, chip] = chipOf(l);
              const on = hl.some((n) => l.from.includes(n));
              const key = l.by === "model" ? `m${c?.id}-${i}` : l.by === "user" ? `u${i}-${l.text}` : `d-${l.text}`;
              return (
                <div key={key} className={"cp-lwrap" + (open === i ? " open" : "")}>
                  <p
                    className={"cp-line " + kind + anim(l, i) + (on ? " hl" : "")}
                    style={{ "--d": l.by === "model" ? i : 0 }}
                    onClick={() => setOpen(open === i ? -1 : i)}
                    onMouseEnter={() => setHl(l.from)}
                    onMouseLeave={() => setHl([])}
                  >
                    {l.segs.map(([t, k], j) => (k ? <mark key={j} className={k}>{t}</mark> : <span key={j}>{t}</span>))}
                    {showSrc && (
                      <button
                        type="button"
                        className={"cp-src " + kind}
                        aria-expanded={open === i}
                        aria-label={`第 ${i + 1} 行 · 原话对照`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpen(open === i ? -1 : i);
                        }}
                        onFocus={() => setHl(l.from)}
                        onBlur={() => setHl([])}
                      >
                        {chip}
                        <ChevronDown />
                      </button>
                    )}
                  </p>
                  <div className="cp-cmpwrap">{open === i && <Compare l={l} answers={answers} questions={questions} />}</div>
                </div>
              );
            })
          ) : (
            <p className="cp-empty">回答左边的问题，你的原话会一句句出现在这里。</p>
          )}
          </div>
          <div className="cp-signrow">
            <span className="cp-postmark" aria-label={`${dot(OPEN)} 开启`}>
              <b>{dot(OPEN)}</b>
              <small>开启</small>
            </span>
            <p className="cp-sign">{sign(OPEN)}</p>
          </div>
          {s.composing && (
            <div className="cp-scan" role="status">
              <span>SAIG 正在用你的原话排版…</span>
            </div>
          )}
        </div>
      </article>
      <div className="cp-provbar">
        {stats.total ? (
          <b>
            <CheckCircle2 />
            原话占 <CountUp value={pct} />%
          </b>
        ) : (
          <b className="muted">回答问题后，这里会标出每句话的出处</b>
        )}
        {stats.model > 0 && (
          <span className="cp-zero" title="模型新增的字只能是虚词（人称、助词、连词），服务端逐句校验">
            SAIG 衔接 {stats.glue} 字 · 新增内容 0
          </span>
        )}
        {stats.model > 0 && (
          <span className="cp-pass">
            <ShieldCheck />
            逐句校验 {pass}/{stats.model}
            {stats.reverted ? ` · 退回 ${stats.reverted} 行` : ""}
          </span>
        )}
        {stats.mine > 0 && <span className="cp-minepct">你亲手写 {Math.round((stats.mine / stats.total) * 100)}%</span>}
        <span className="cp-legend" aria-hidden="true">
          <i className="orig" />
          原话
          <i className="glue" />
          衔接
          <i className="edit" />
          你改的
        </span>
        <button className="link" onClick={() => Src(!showSrc)} aria-pressed={showSrc}>
          {showSrc ? "隐藏来源" : "显示来源"}
        </button>
      </div>
      <div className="tail">
        {sealed ? (
          <div className="op cp-tools">
            <small className="cp-savedtime">
              <ShieldCheck />
              {s.t0 ? `用时 ${mmss(secs)}${secs <= 180 ? " · 3 分钟内完成" : ""}` : "已保存"}
            </small>
          </div>
        ) : (
          <div className="op cp-tools">
            <Action icon={Image} onClick={() => set(3)}>
              换配图
            </Action>
            <Action icon={PenLine} onClick={() => set(1)}>
              编辑
            </Action>
            <Action icon={Scissors} onClick={doTidy}>
              精简
            </Action>
            {s.phase === "done" && !s.composing && !s.sample && !ruleWhy(s) && (
              <Action icon={RefreshCw} onClick={() => organize({ art: false })}>
                重新整理
              </Action>
            )}
          </div>
        )}
        <div className="op">
          {!sealed && (
            <small className={"cp-count" + (chars > LIMIT ? " cp-overtext" : "")}>
              {chars} / {LIMIT} 字
            </small>
          )}
          {sealed ? (
            <B className="primary" icon={SmartphoneNfc} onClick={() => set(5)}>
              NFC 卡页面
            </B>
          ) : (
            <B className="primary" icon={Check} onClick={() => set(4)} disabled={!chars || s.composing || !!s.asking}>
              确认保存
            </B>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------------- 本人确认 ---------------- */
function Confirm({ s, body, chars, secs, close, done }) {
  const [own, O] = useS(false),
    [p1, P1] = useS(""),
    [p2, P2] = useS(""),
    [busy, setBusy] = useS(false),
    [err, E] = useS("");
  const ai = s.cover === "ai" && s.art.dataUrl;
  const usedAi = s.composed?.src === "ai" || s.turns.some((t) => t.src === "ai") || ai;
  const reason = !body.trim()
    ? "信里还没有内容。"
    : chars > LIMIT
      ? `正文 ${chars} 字，超过 ${LIMIT} 字（NFC 卡放不下），请先精简或编辑。`
      : !own
        ? "请先勾选「这是我自己的话」。"
        : !/^\d{4,6}$/.test(p1)
          ? "开启密码需要 4–6 位数字。"
          : p1 !== p2
            ? p2.length >= p1.length
              ? "两次输入的密码不一致。"
              : "请再输一次开启密码。"
            : "";
  return (
    <Dialog title="本人确认后才保存" close={busy ? () => {} : close}>
      <div className="cp-sum">
        {ai ? <img className="scene" src={s.art.dataUrl} alt="SAIG 配图" /> : pic(s.cover, "scene")}
        <div>
          <b>{dot(OPEN)} 开启</b>
          <small>
            正文 {chars} 字{s.t0 ? ` · 已用时 ${mmss(secs)}` : ""}
          </small>
          <small>
            <LockKeyhole />
            可见范围：仅自己可见{ai ? " · 配图加密" : ""}
          </small>
        </div>
      </div>
      <label className="cp-check">
        <input type="checkbox" checked={own} onChange={(e) => O(e.target.checked)} />
        <span>
          <b>这是我自己的话</b>
          <small>我读过一遍，信里每句话都是我的意思{s.composed?.src === "ai" ? "（SAIG 只排了版，每行都对照过原话）" : ""}。</small>
        </span>
      </label>
      <div className="cp-pins">
        <label>
          <span>设置开启密码</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            placeholder="4–6 位数字"
            aria-label="设置开启密码"
            value={p1}
            onChange={(e) => P1(e.target.value.replace(/\D/g, ""))}
          />
        </label>
        <label>
          <span>再输一次</span>
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            maxLength={6}
            placeholder="再输一次"
            aria-label="再输一次开启密码"
            value={p2}
            onChange={(e) => P2(e.target.value.replace(/\D/g, ""))}
          />
        </label>
      </div>
      <small className={"cp-reason" + (reason ? "" : " ok")} role="status">
        {reason ? <Info /> : <CheckCircle2 />}
        {err || reason || "可以保存了。"}
      </small>
      <Note icon={ShieldCheck}>
        保存时用开启密码在本机加密（AES-GCM，PBKDF2 31 万次），只存密文{ai ? "、加密后的配图" : ""}和开启日；密码不保存，忘了无法找回。
        {usedAi ? "整理和配图时对话已发给 SAIG 模型处理，服务端不保存；保存这一步不上传任何内容。" : "不上传任何内容。"}
      </Note>
      {busy ? (
        <div className="cp-sealing" role="status">
          <span className="cp-env">
            <Mail />
            <LockKeyhole className="cp-envlock" />
          </span>
          <b>正在用开启密码加密封存…</b>
        </div>
      ) : (
        <>
          <B
            className="full primary"
            icon={ShieldCheck}
            disabled={!!reason}
            onClick={async () => {
              setBusy(true);
              E("");
              try {
                await done(p1);
              } catch (e) {
                setBusy(false);
                E("保存没成功：" + (e?.message || e) + "。请再试一次。");
              }
            }}
          >
            确认保存
          </B>
          <B className="full" onClick={close}>
            再读一遍
          </B>
        </>
      )}
    </Dialog>
  );
}

/* ---------------- 卡面（不显示正文） ---------------- */
function Face({ cover, open, big, art, locked, sealed }) {
  return (
    <div className={"cp-face" + (big ? " big" : "") + (sealed ? " sealed" : "")}>
      {art ? <img key={art.slice(-32)} className="scene cp-developed" src={art} alt="SAIG 配图" /> : pic(cover, "scene", "卡面配图")}
      <div className="cp-face-top">
        <b>
          Mark<em>印</em>
        </b>
        <Nfc />
      </div>
      <span className="cp-face-mid">TIME CAPSULE · 时间胶囊</span>
      <div className="cp-face-bot">
        <h2>{dot(open)}</h2>
        <small>
          <LockKeyhole />
          开启 · 仅本人可读
        </small>
      </div>
      {locked && (
        <span className="cp-face-lock">
          <Sparkles />
          SAIG 配图已加密
        </span>
      )}
      {sealed && <span className="cp-stamp">封</span>}
    </div>
  );
}

function QrDialog({ url, title, note, close }) {
  const [src, setSrc] = useS("");
  const hint = phoneHint(url);
  useE(() => {
    QRCode.toDataURL(url, { errorCorrectionLevel: "L", margin: 1, width: 360, color: { dark: "#193465" } })
      .then(setSrc)
      .catch(() => setSrc("x"));
  }, [url]);
  return (
    <Dialog title={title} close={close}>
      <div className="center">
        {src && src !== "x" ? <img className="code cp-qr" src={src} alt={title} /> : <p>{src ? "链接太长，生成二维码失败" : "正在生成…"}</p>}
        <p>{note}</p>
      </div>
      {hint.text && (
        <Note icon={hint.ok ? Wifi : CircleAlert} className={hint.ok ? "cp-lan" : "cp-lan warn"}>
          {hint.text}
        </Note>
      )}
    </Dialog>
  );
}

/* ---------------- 可见范围：默认仅自己可见；公开须本人另行同意，可撤回 ---------------- */
function Visibility({ rec, text, toast, changed }) {
  const [ask, A] = useS(false),
    [agree, G] = useS(false),
    [qr, Qr] = useS(false);
  if (!rec) return null;
  const pub = rec.visibility === "public" && rec.pub;
  const url = pub && pubUrl(rec.pub);
  return (
    <div className={"cp-vis" + (pub ? " pub" : "")}>
      <div className="cp-vishead">
        <b>可见范围</b>
        {pub ? (
          <Tag green>已公开 · 你同意于 {hm(rec.consentAt)}</Tag>
        ) : (
          <Tag>
            <LockKeyhole />
            仅自己可见
          </Tag>
        )}
      </div>
      {pub ? (
        <>
          <p>拿到公开链接的人都能读全文。链接里直接带着正文，不经过任何服务器。</p>
          <div className="op">
            <B icon={Copy} onClick={async () => toast((await copy(url)) ? "已复制公开链接" : "复制失败，请手动复制")}>
              复制链接
            </B>
            <B icon={QrCode} onClick={() => Qr(true)}>
              二维码
            </B>
            <B
              icon={Undo2}
              onClick={() => {
                const { pub: _, consentAt, ...r } = rec;
                saveRec({ ...r, visibility: "private", withdrawnAt: new Date().toISOString() });
                changed();
                toast("已撤回公开，恢复为仅自己可见");
              }}
            >
              撤回公开
            </B>
          </div>
          <small className="cp-fine">撤回后本机不再提供公开链接；已经发出去的链接无法远程收回。</small>
        </>
      ) : (
        <>
          <p>只有知道开启密码的你能读。想公开，需要你单独同意。</p>
          <B icon={Globe} onClick={() => (text ? A(true) : toast("先用开启密码打开这封信，才能生成公开版"))}>
            公开这封信…
          </B>
        </>
      )}
      {ask && (
        <Dialog title="公开这封信？" close={() => A(false)}>
          <div className="cp-consent">
            <Globe />
            <p>
              公开后会生成一个<b>公开链接</b>，拿到链接的任何人都能读到全文。公开版只有文字和预设封面，SAIG 配图不会公开。不公开也完全不影响使用。
            </p>
          </div>
          <label className="cp-check">
            <input type="checkbox" checked={agree} onChange={(e) => G(e.target.checked)} />
            <span>
              <b>我同意公开这封信的内容</b>
              <small>随时可以撤回；已发出的链接无法收回。</small>
            </span>
          </label>
          <B
            className="full primary"
            icon={Globe}
            disabled={!agree}
            onClick={() => {
              saveRec({
                ...rec,
                visibility: "public",
                consentAt: new Date().toISOString(),
                pub: pubPack(text, coverIdx(faceOf(rec)), rec.open),
              });
              A(false);
              G(false);
              changed();
              toast("已公开 · 随时可以撤回");
            }}
          >
            确认公开
          </B>
          <B className="full" onClick={() => A(false)}>
            不公开
          </B>
        </Dialog>
      )}
      {qr && url && <QrDialog url={url} title="公开链接二维码" note="扫码可读这封信的公开版。" close={() => Qr(false)} />}
    </div>
  );
}

/* ---------------- NFC 卡页面 ---------------- */
function NfcPanel({ rec, toast, sample, art, fresh }) {
  const [qr, Qr] = useS(false),
    [st, St] = useS(""),
    [err, E] = useS("");
  const url = cardUrl(rec.payload),
    nd = ndef(url),
    fit = smallest(nd.tlv),
    can = canWriteNfc();
  async function write() {
    if (!can) {
      St("no");
      return toast("这台设备不能直接写 NFC，请用下面的方法");
    }
    St("writing");
    try {
      await writeNfc(url);
      St("done");
      toast("已写入 NFC 卡");
    } catch (e) {
      St("error");
      E(e?.message || String(e));
    }
  }
  const msg =
    st === "writing"
      ? "请把 NFC 卡贴近手机背面，保持不动…"
      : st === "done"
        ? "已写入。以后用手机轻触卡片，就会打开卡片页。"
        : st === "error"
          ? `写入没成功（${err}）。可以改用「复制写卡链接」，用写卡 App 写入。`
          : can
            ? "这台设备支持 Web NFC：点「写入 NFC 卡」，再把卡贴近手机背面。"
            : "这台设备不能直接写 NFC（Web NFC 只在 Android 版 Chrome 的 HTTPS 页面可用）。可以复制写卡链接，用手机写卡 App（如 NFC Tools：写 → 添加记录 → 网址）写入；或扫二维码在手机上看卡片页。";
  return (
    <section className="panel result cp-nfc">
      <Section
        icon={SmartphoneNfc}
        action={
          <Tag>
            <EyeOff />
            卡面和链接里没有明文
          </Tag>
        }
      >
        {sample ? "NFC 卡页面 · 示例卡" : "NFC 卡页面"}
      </Section>
      <div className="cp-nfcgrid">
        <div className={"nfcstage cp-stage " + (st || "idle") + (fresh ? " fresh" : "")}>
          <div className="cp-waves" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <Face cover={faceOf(rec)} open={rec.open} art={art} locked={!art && rec.cover === "ai"} sealed={fresh} />
          <span className="cp-phone" aria-hidden="true">
            <Smartphone />
          </span>
          {st === "done" && (
            <span className="cp-burst" aria-hidden="true">
              <Check />
            </span>
          )}
        </div>
        <div className="cp-cap">
          <small>写入 NFC 卡需要</small>
          <div className="cp-bytes">
            <b>
              <CountUp value={nd.tlv} />
            </b>{" "}
            字节
          </div>
          <small className="cp-bdetail">
            1 条 NDEF URL 记录 {nd.record} B + TLV 封装 {nd.tlv - nd.record} B
          </small>
          {fits(nd.tlv).map(([name, cap, ok], k) => (
            <div className={"cp-tagrow" + (ok ? " ok" : "")} key={name} style={{ "--d": k }}>
              <span>{name}</span>
              <div className="cp-bar">
                <i style={{ width: Math.min(100, (nd.tlv / cap) * 100) + "%" }} />
              </div>
              <small>{cap} B</small>
              {ok ? <Check aria-label="放得下" /> : <X aria-label="放不下" />}
            </div>
          ))}
          <p className={"cp-fit" + (fit ? "" : " bad")}>{fit ? `用 ${fit[0]} 或更大的卡即可` : "超出 NTAG216，请先精简正文"}</p>
          {rec.cover === "ai" && <small className="cp-artnote">SAIG 配图约 {Math.round((rec.artBytes || 0) / 1024)} KB，放不进卡，只加密存在本机</small>}
        </div>
      </div>
      <div className="cp-url">
        <small>写卡链接 · {nd.url} 个字符 · 只含密文、盐、IV、配图编号和开启日</small>
        <code>{url}</code>
      </div>
      <div className="cp-nfcops">
        <B className="primary" icon={Nfc} onClick={write} disabled={st === "writing"}>
          {st === "writing" ? "等待贴卡…" : "写入 NFC 卡"}
        </B>
        <B icon={Copy} onClick={async () => toast((await copy(url)) ? "已复制写卡链接" : "复制失败，请长按链接手动复制")}>
          复制写卡链接
        </B>
        <B icon={QrCode} onClick={() => Qr(true)}>
          二维码
        </B>
        <B icon={ExternalLink} onClick={() => window.open(hereCardUrl(rec.payload), "_blank", "noopener")}>
          新窗口打开卡片页
        </B>
      </div>
      <Note icon={can ? Nfc : Info}>{msg}</Note>
      {qr && <QrDialog url={url} title="卡片页二维码" note="和写进 NFC 卡的是同一个链接；扫码打开后仍要输入开启密码。" close={() => Qr(false)} />}
    </section>
  );
}

/* ---------------- 保存后：已保存说明 + NFC 卡页面 ---------------- */
function Saved({ id, list, mem, secs, set, toast, refresh }) {
  const found = list.find((r) => r.id === id) || list[0];
  const sample = !found;
  const rec = found || { id: "sample", payload: SAMPLE_CARD, cover: "wuhan", open: C.parse(C.unb64u(SAMPLE_CARD)).open, bytes: C.unb64u(SAMPLE_CARD).length, chars: 100 };
  const mine = mem.saved?.id === rec.id;
  const text = mine ? mem.saved.text : null;
  const art = mine ? mem.saved.art : null;
  const check = useMemo(() => (text ? storageHits(text, art) : null), [text, art, rec.visibility]);
  const seconds = rec.seconds ?? (mine && mem.t0 ? secs : null);
  return (
    <div className="work cp-work cp-savedwork">
      <section className="panel result cp-saved">
        {sample ? (
          <>
            <Section icon={Info}>还没有保存的胶囊</Section>
            <div className="cp-sealed demo">
              {pic("capsule", "art")}
              <h2>右边是一张示例卡</h2>
              <p>
                虚构内容，开启密码 <b>{SAMPLE_PIN}</b>。写完信并「确认保存」后，这里会换成你自己的卡。
              </p>
            </div>
            <B className="full primary" icon={PenLine} onClick={() => set(0)}>
              去写一封
            </B>
          </>
        ) : (
          <>
            <Section icon={ShieldCheck} action={<small>封存于 {hm(rec.created)}</small>}>
              胶囊已封存
            </Section>
            <div className={"cp-sealed row" + (mine ? " fresh" : "")}>
              <div className="cp-sealic">
                <ShieldCheck />
              </div>
              <div>
                <h2>已保存 · 加密 · 仅本人可见</h2>
                <p>
                  {dot(rec.open)} 开启{rec.sample ? " · 示例回答" : ""}
                  {rec.cover === "ai" ? " · 含 SAIG 配图" : ""}
                </p>
              </div>
            </div>
            <div className="cp-kv">
              <div>
                <span>本次用时</span>
                <b>{seconds == null ? "—" : mmss(seconds)}</b>
                <small className={seconds != null && seconds <= 180 ? "ok" : ""}>
                  {seconds == null ? "示例不计时" : seconds <= 180 ? "✓ 3 分钟内完成" : "超过 3 分钟"}
                </small>
              </div>
              <div>
                <span>正文</span>
                <b>{rec.chars} 字</b>
                <small>
                  本机只存密文 {rec.bytes} B{rec.artBytes ? ` + 配图密文 ${Math.round(rec.artBytes / 1024)} KB` : ""}
                </small>
              </div>
            </div>
            <ul className="cp-facts">
              <li>
                <Check />
                本机只存：密文、盐、IV、{rec.cover === "ai" ? "加密后的配图、" : "配图编号、"}开启日、可见范围
              </li>
              {check && rec.visibility !== "public" && (
                <li className={check.hits || check.artHits ? "bad" : "ok"}>
                  <SearchCheck />
                  存储自检：在本机全部存储里搜这封信的 {check.parts} 句原话{art ? "和配图原图" : ""}，命中 {check.hits + check.artHits} 处
                </li>
              )}
              <li>
                <KeyRound />
                开启密码不保存，忘了无法找回
              </li>
            </ul>
            <Visibility rec={rec} text={text} toast={toast} changed={refresh} />
            <div className="op cp-row">
              <B icon={Mail} onClick={() => set(0)}>
                回到信件
              </B>
              <B icon={Archive} onClick={() => set("mine")}>
                我的胶囊
              </B>
            </div>
          </>
        )}
      </section>
      <NfcPanel rec={rec} toast={toast} sample={sample} art={art} fresh={mine} />
    </div>
  );
}

/* ---------------- 读信：输入开启密码，在本机解密 ---------------- */
function Unlock({ payload, art, onOpen, sample }) {
  const [pin, P] = useS(""),
    [busy, setBusy] = useS(false),
    [err, E] = useS("");
  async function go(e) {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) return E("请输入 4–6 位数字的开启密码。");
    setBusy(true);
    E("");
    try {
      const r = await C.unsealCapsule(C.unb64u(payload), art ? C.unb64u(art) : null, pin);
      const img = r.art && C.unpackArt(r.art);
      onOpen({ text: r.text, art: img ? C.bytesDataUrl(img.jpeg) : null, title: img?.meta?.title || "" });
    } catch {
      E("密码不对，再试一次。");
    }
    setBusy(false);
    P("");
  }
  return (
    <form className="cp-pinform" onSubmit={go}>
      <input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={6}
        aria-label="开启密码"
        placeholder="开启密码（4–6 位数字）"
        value={pin}
        onChange={(e) => P(e.target.value.replace(/\D/g, ""))}
      />
      <B className="primary" type="submit" icon={LockKeyholeOpen} disabled={busy}>
        {busy ? "正在解锁…" : "开启"}
      </B>
      {err && (
        <p className="cp-err" role="alert">
          <CircleAlert />
          {err}
        </p>
      )}
      {sample && <small className="cp-fine">示例卡（虚构内容）的开启密码是 {SAMPLE_PIN}。</small>}
    </form>
  );
}

function Paper({ text, open, label = "Mark印 · 写给十年后的自己" }) {
  return (
    <div className="paper cp-paper cp-read">
      <span className="cp-kicker">{label}</span>
      <p className="cp-salute">{SALUTE}</p>
      {text
        .split("\n")
        .filter(Boolean)
        .map((t, i) => (
          <p className="cp-line cp-ink" key={i} style={{ "--d": i }}>
            {t}
          </p>
        ))}
      <p className="cp-sign">{sign(open)}</p>
    </div>
  );
}

/* ---------------- NFC 卡打开的页面：#capsule/card/<密文> ---------------- */
function CardPage({ payload, toast }) {
  const bytes = useMemo(() => C.unb64u(payload || ""), [payload]);
  const meta = bytes && C.parse(bytes);
  const [got, T] = useS(null),
    [, refresh] = useS(0);
  useE(() => T(null), [payload]);
  const local = loadAll().find((r) => r.payload === payload);
  const sample = payload === SAMPLE_CARD;
  if (!meta)
    return (
      <>
        <Title i={4} title="Mark印 · 时间胶囊卡" desc="这张卡的链接不完整，可能没有写全。" />
        <section className="panel cp-unlock cp-bad">
          <CircleAlert />
          <h2>打不开这张卡</h2>
          <p>链接里的密文不完整。请回到写信的设备，重新复制写卡链接或重新写卡。</p>
        </section>
      </>
    );
  const cover = coverOf(meta.cover);
  const hasArt = !!(meta.cover & 0x80);
  return (
    <>
      <Title
        i={4}
        title="Mark印 · 时间胶囊卡"
        desc="轻触 NFC 卡打开的页面：卡面只有配图和开启日，正文要用开启密码解锁。"
        extra={
          <Tag>
            <LockKeyhole />
            仅本人可读
          </Tag>
        }
      />
      <div className="cp-cardpage">
        <div className="cp-cardstage">
          <Face cover={cover} open={meta.open} big art={got?.art} locked={hasArt && !got?.art} />
          <p>
            封存于 {Number(meta.open.slice(0, 4)) - 10} 年 · 约定 {dot(meta.open)} 开启
          </p>
        </div>
        <section className={"panel cp-unlock" + (got ? " open" : "")}>
          {!got ? (
            <>
              <div className="cp-lockic">
                <LockKeyhole />
              </div>
              <h2>一封写给十年后的信</h2>
              <p>这张卡只存着密文。输入写信时设置的开启密码，才能在这台设备上解开。</p>
              <Unlock payload={payload} art={local?.art} onOpen={T} sample={sample} />
              <Note icon={ShieldCheck}>
                解密在本机完成，不联网、不上传。没有密码看不到任何正文。
                {hasArt && !local ? "这封信的 SAIG 配图只加密保存在写信的设备上（NFC 卡放不下图片）。" : ""}
              </Note>
            </>
          ) : (
            <>
              <Paper text={got.text} open={meta.open} />
              <div className="op cp-row">
                <B icon={LockKeyhole} onClick={() => T(null)}>
                  合上信
                </B>
              </div>
              {local && <Visibility rec={local} text={got.text} toast={toast} changed={() => refresh((x) => x + 1)} />}
            </>
          )}
        </section>
      </div>
    </>
  );
}

/* ---------------- 公开版（本人同意后才有）：#capsule/pub/<正文> ---------------- */
function PublicPage({ payload }) {
  const p = pubParse(payload);
  return (
    <>
      <Title i={4} title="一封公开的时间胶囊信" desc="作者本人同意公开后生成的链接。" extra={p && <Tag green>作者已同意公开</Tag>} />
      {p ? (
        <div className="cp-cardpage">
          <div className="cp-cardstage">
            <Face cover={coverOf(p.cover)} open={p.open} big />
          </div>
          <section className="panel cp-unlock open">
            <Paper text={p.text} open={p.open} />
          </section>
        </div>
      ) : (
        <section className="panel cp-unlock cp-bad">
          <CircleAlert />
          <h2>链接不完整</h2>
          <p>这个公开链接缺了内容，请向作者重新要一次。</p>
        </section>
      )}
    </>
  );
}

/* ---------------- 我的胶囊：只列元数据，读信要密码 ---------------- */
function Mine({ id, list, set, toast, refresh }) {
  const [sel, Sel] = useS(id || list[0]?.id),
    [got, T] = useS(null);
  const r = list.find((x) => x.id === sel) || list[0];
  useE(() => T(null), [sel]);
  const raw = r && { ...r, payload: r.payload.slice(0, 18) + `…（共 ${r.payload.length} 字符密文）` };
  if (raw?.art) raw.art = raw.art.slice(0, 12) + `…（配图密文 ${r.art.length} 字符）`;
  if (raw?.pub) raw.pub = raw.pub.slice(0, 12) + "…（公开版，你同意的）";
  return (
    <div className="work cp-work cp-minework">
      <section className="panel result cp-mine">
        <Section icon={Archive} action={<small>{list.length} 枚 · 只存密文</small>}>
          我的胶囊
        </Section>
        {list.length ? (
          <div className="cp-list">
            {list.map((x) => (
              <button key={x.id} className={"cp-item" + (x.id === r?.id ? " on" : "")} aria-pressed={x.id === r?.id} onClick={() => Sel(x.id)}>
                <span className="cp-thumb">
                  {pic(faceOf(x), "scene")}
                  {x.cover === "ai" && <Sparkles aria-label="含加密的 SAIG 配图" />}
                </span>
                <span className="cp-itemtext">
                  <b>封存于 {hm(x.created)}</b>
                  <small>
                    {dot(x.open)} 开启 · {x.chars} 字
                  </small>
                </span>
                {x.visibility === "public" ? (
                  <Tag green>已公开</Tag>
                ) : (
                  <Tag>
                    <LockKeyhole />
                    仅自己
                  </Tag>
                )}
              </button>
            ))}
          </div>
        ) : (
          <div className="cp-sealed demo">
            {pic("capsule", "art")}
            <h2>还没有保存的胶囊</h2>
            <p>写完信、本人确认并设置开启密码后，才会出现在这里。</p>
          </div>
        )}
        <Note icon={EyeOff}>列表只显示元数据（时间、开启日、字数）。草稿从不保存；读信和看 SAIG 配图都要输入开启密码。</Note>
        <B className="full primary" icon={Plus} onClick={() => set(0)}>
          写一封新的
        </B>
      </section>
      <section className="panel result cp-detail">
        {r ? (
          <>
            <Section
              icon={LockKeyhole}
              action={
                <div className="op">
                  <Action icon={SmartphoneNfc} onClick={() => (location.hash = "capsule/5/" + r.id)}>
                    NFC 卡页面
                  </Action>
                  <Action icon={ExternalLink} onClick={() => (location.hash = "capsule/card/" + r.payload)}>
                    卡片页
                  </Action>
                </div>
              }
            >
              胶囊详情
            </Section>
            <div className="cp-detailtop">
              <div className="cp-mini">
                <Face cover={faceOf(r)} open={r.open} art={got?.art} locked={r.cover === "ai" && !got?.art} />
              </div>
              <div className="cp-open">
                {!got ? (
                  <>
                    <h3>输入开启密码读信</h3>
                    <p>在本机解密，不联网。密码错了什么也看不到。</p>
                    <Unlock payload={r.payload} art={r.art} onOpen={T} />
                  </>
                ) : (
                  <>
                    <Paper text={got.text} open={r.open} />
                    <Action icon={LockKeyhole} onClick={() => T(null)}>
                      合上信
                    </Action>
                  </>
                )}
              </div>
            </div>
            <Visibility rec={r} text={got?.text} toast={toast} changed={refresh} />
            <div className="cp-raw">
              <small>
                <SearchCheck />
                本机 localStorage 里这枚胶囊的全部内容（键名 spu-{KEY + r.id}）
              </small>
              <pre>{JSON.stringify(raw, null, 1)}</pre>
            </div>
          </>
        ) : (
          <div className="cp-sealed demo">
            <h2>本机存储里没有任何信件</h2>
            <p>换一台电脑或浏览器打开，这里同样是空的：草稿和明文都不会落盘。</p>
            <B icon={ExternalLink} onClick={() => (location.hash = "capsule/card/" + SAMPLE_CARD)}>
              看一张示例卡
            </B>
          </div>
        )}
      </section>
    </div>
  );
}
