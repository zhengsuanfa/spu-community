import React, { useState as useS, useEffect as useE, useRef, useMemo } from "react";
import {
  ChevronRight,
  ShieldCheck,
  Download,
  FileText,
  RefreshCw,
  ReceiptText,
  NotebookPen,
  Package,
  BookOpen,
  Printer,
  CalendarClock,
  MessagesSquare,
  Calculator,
  FileCheck2,
  Users,
  ShoppingCart,
  Scale,
  UserSearch,
  ClipboardCheck,
  Megaphone,
  GitCompare,
  Clock3,
  PencilLine,
  ArrowRight,
  ArrowLeft,
  Check,
  Lightbulb,
  ListChecks,
  Sparkles,
  ExternalLink,
  Timer,
  ScanSearch,
  CircleStop,
  Quote,
  Gauge,
  Workflow,
  Database,
  Server,
  Target,
  Flag,
  Wand2,
  LoaderCircle,
  CircleDashed,
  CheckCircle2,
  History,
} from "lucide-react";
import { pic, Tag, B, Section, Note, Bubble, Dialog, Title, Tabs, useStored, getRoute } from "../ui.jsx";
import { streamTask, runTask, aiStatus, AiClientError, AI_MESSAGES } from "../ai.js";
import { AiBadge, Thinking, StreamText, useCountUp, useAiStatus, snapLabel } from "../ai-ui.jsx";
import {
  QUESTIONS as Q,
  DATA,
  SYSTEMS,
  GUARDS,
  RATE,
  blank,
  isAnswered,
  optionsFor,
  summarize,
  diagnose,
  formulaTable,
  redlineScan,
  reportText,
  range,
  yuanRange,
  money,
  fmtNum,
  fmtDuration,
  answersFromTurns,
  labels,
} from "./diagnosis/engine.js";
import { TOPICS, topicOf, nextStep, MAX_TOTAL, MAIN_COUNT, emptyProfile, mergeProfile, ruleProfile } from "./diagnosis/ai-report.js";
import { SAMPLES } from "./diagnosis/samples.js";
import SNAP from "./diagnosis/sample-ai.json";
import { DOC_CSS, reportBody, reportHTML, htmlText, timingText, sourceText, genText, modelFixText, methodText } from "./diagnosis/report.js";
import "./diagnosis.css";

const ICON = {
  order: ReceiptText,
  stock: Package,
  delivery: CalendarClock,
  faq: MessagesSquare,
  quote: Calculator,
  doc: FileCheck2,
  minutes: NotebookPen,
  dedupe: Users,
  purchase: ShoppingCart,
  recon: Scale,
  resume: UserSearch,
  kb: BookOpen,
  inspect: ClipboardCheck,
  copy: Megaphone,
  bomdiff: GitCompare,
};
const NO = ["①", "②", "③"];
const TABS = [
  ["overview", "诊断概览"],
  ["agents", "智能体建议"],
  ["price", "工期与价格"],
  ["run", "运行成本与自检"],
];
const STEPS = ["整理画像", "现状诊断", "选定 3 个智能体", "逐项细化方案", "公式计价", "红线扫描"];
const NONE = [SYSTEMS.find((x) => x.id === "none").label, GUARDS.find((x) => x.id === "none").label];
// 这些错误说明模型这一场都用不了，后面直接用规则版本，不再反复请求
const HARD = ["offline", "unreachable", "not_configured", "disabled", "auth", "forbidden", "local_only"];
const FIRST = () => ({ topic: "base", kind: "main", ask: Q[0].ask, src: "fixed", answer: null });
const fresh = () => ({
  v: 2,
  id: Date.now(),
  turns: [FIRST()],
  profile: emptyProfile(),
  profileSrc: "",
  startedAt: null,
  finishedAt: null,
  loadedAt: null,
  source: "live",
  sample: null,
  report: null,
  reportSrc: "",
  reportErr: "",
  reportAt: null,
  mode: "ai",
  modeWhy: "",
});
const clone = (x) => JSON.parse(JSON.stringify(x));
const stamp = (t) => {
  const d = new Date(t || Date.now());
  const p = (x) => String(x).padStart(2, "0");
  return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
};
const setHash = (h) => history.replaceState(null, "", location.pathname + location.search + "#diagnosis" + h);
const strip = (turns) => turns.map(({ topic, kind, ask, answer }) => ({ topic, kind, ask, answer }));
const friendly = (e) => (e instanceof AiClientError ? e.friendly : AI_MESSAGES[e?.code] || e?.message || "模型暂不可用");
const isCalm = () => typeof document !== "undefined" && document.documentElement.classList.contains("calm");
const qOf = (id) => Q.find((x) => x.id === id);

// 样例企业：优先用「同一流程由模型生成后保存的快照」，没有快照时用固定问法 + 规则报告
function sampleData(k) {
  const snap = Array.isArray(SNAP) ? SNAP[k] : null;
  if (snap && snap.turns && snap.report) return { ...snap, snap: true };
  const sm = SAMPLES[k];
  const turns = Q.map((q) => ({ topic: q.id, kind: "main", ask: q.ask, src: "rule", answer: clone(sm.answers[q.id]) }));
  return { turns, profiles: [], profile: ruleProfile(sm.answers), report: null, snap: false };
}

/* ---------- 小部件 ---------- */
function Roll({ value, f = fmtNum, ms = 900 }) {
  const [to, setTo] = useS(() => (isCalm() ? value : 0));
  useE(() => {
    const id = requestAnimationFrame(() => setTo(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  const v = useCountUp(to, ms);
  const snap = Number.isInteger(value) ? Math.round(v) : Math.round(v * 2) / 2;
  return <span className="count-up">{f(v === value ? value : snap)}</span>;
}
const RollRange = ({ v, f = fmtNum }) =>
  v[0] === v[1] ? (
    <Roll value={v[0]} f={f} />
  ) : (
    <>
      <Roll value={v[0]} f={f} />–<Roll value={v[1]} f={f} />
    </>
  );
const yuanF = (x) => "¥" + money(x);

function useTick(on) {
  const [, tick] = useS(0);
  useE(() => {
    if (!on) return;
    const id = setInterval(() => tick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [on]);
}

function Ring({ value, max, children }) {
  const R = 25,
    C = 2 * Math.PI * R;
  return (
    <div className="dg-ring" role="img" aria-label={"访谈进度 " + value + " / " + max}>
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle className="bg" r={R} cx="30" cy="30" />
        <circle className="fg" r={R} cx="30" cy="30" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - Math.min(1, value / max)) }} />
      </svg>
      <span>{children}</span>
    </div>
  );
}

function Clock({ s, phase }) {
  const live = s.source !== "sample" && s.startedAt && !s.reportAt;
  useTick(Boolean(live));
  if (s.source === "sample")
    return (
      <span className="dg-clock">
        <Sparkles /> 样例企业 · {s.reportSrc === "snap" ? "模型访谈快照" : "回答一键载入"}
      </span>
    );
  if (!s.startedAt)
    return (
      <span className="dg-clock">
        <Clock3 /> 开始作答后计时 · 标准 ≤20 分钟
      </span>
    );
  const done = Boolean(s.reportAt);
  const ms = (done ? s.reportAt : Date.now()) - s.startedAt;
  const ok = ms <= 20 * 60000;
  return (
    <span className={"dg-clock" + (done ? " done" : "") + (ok ? "" : " over")} data-ms={ms}>
      <Clock3 /> {done ? "出报告用时 " : phase === "report" ? "生成报告中 · " : "用时 "}
      {fmtDuration(ms)} · 标准 ≤20 分钟{done && ok ? " ✓" : ""}
    </span>
  );
}

function StepBar({ turns, busy }) {
  const answered = new Set(turns.filter((t) => t.kind === "main" && t.answer).map((t) => t.topic));
  const last = turns[turns.length - 1];
  const cur = busy?.step?.topic || (last && !last.answer ? last.topic : "");
  return (
    <div className="dg-stepbar" aria-hidden="true">
      {TOPICS.map((t) => {
        const clar = turns.filter((x) => x.topic === t.id && x.kind === "clarify").length;
        return (
          <i key={t.id} className={answered.has(t.id) && cur !== t.id ? "ok" : cur === t.id ? "cur" : ""} title={t.label}>
            {Array.from({ length: clar }, (_, k) => (
              <b key={k} />
            ))}
          </i>
        );
      })}
    </div>
  );
}

function Chips({ topic, draft, answers, toggle }) {
  const q = qOf(topic);
  const opts = optionsFor(q, answers);
  return (
    <div className="dg-chips">
      {q.groups.map((g, gi) => (
        <div key={g.key} className="dg-group" role="group" aria-label={g.label || q.short}>
          {g.label && <span className="dg-glabel">{g.label}</span>}
          {opts[gi].map((o) => {
            const on = (draft.picks[g.key] || []).includes(o);
            return (
              <button type="button" key={o} className={"dg-chip" + (on ? " on" : "")} aria-pressed={on} onClick={() => toggle(g, o)}>
                {on && <Check />}
                {o}
              </button>
            );
          })}
        </div>
      ))}
      {!q.groups.some((g) => g.single) && <span className="dg-multi">可多选，也可以只打字</span>}
    </div>
  );
}

function SrcMark({ t }) {
  // 样例快照：事先用同一流程由 SAIG 写的问法，标「快照」，不显示耗时（不是这次实时生成）
  if (t.src === "snap")
    return (
      <span className="dg-src snap" title="样例快照：事先用同一访谈流程由 SAIG 模型写的问法，不是这次实时生成">
        <History /> 快照 · SAIG 问法
      </span>
    );
  if (t.src === "ai")
    return (
      <span className="dg-src ai" title="SAIG 模型根据前面的回答现场写的问法">
        <Sparkles /> SAIG{t.ms ? " · " + (t.ms / 1000).toFixed(1) + "s" : ""}
      </span>
    );
  // 模型这次写的问法没通过服务端校验（太短、红线词、报价），换成了固定问法
  if (t.src === "fixed")
    return (
      <span className="dg-src fixed" title="SAIG 这次写的问法没通过校验，已换成固定问法">
        <ListChecks /> 固定问法（模型输出未通过校验）
      </span>
    );
  if (t.src === "rule")
    return (
      <span className="dg-src rule" title={t.err ? "模型暂不可用：" + t.err : "固定问法（规则版本）"}>
        <ListChecks /> 固定问法{t.err ? " · " + t.err : ""}
      </span>
    );
  return null;
}

/* ---------- 右侧：访谈中的企业画像 ---------- */
function Profile({ s, answers, busy, sample }) {
  const model = useAiStatus()?.model || "";
  const p = useMemo(() => mergeProfile(ruleProfile(answers), s.profile), [answers, s.profile]);
  const mainsDone = s.turns.filter((t) => t.kind === "main" && t.answer).length;
  const asked = s.turns.length;
  const any = s.turns.some((t) => t.answer);
  const field = (label, Icon, body, has) => (
    <div className={"dg-pf" + (has ? " has" : "")} key={label}>
      <h5>
        <Icon /> {label}
      </h5>
      {has ? (
        <div className="dg-pfv" key={typeof body === "string" ? body : JSON.stringify(has)}>
          {body}
        </div>
      ) : (
        <small className="dg-pfe">待了解</small>
      )}
    </div>
  );
  const chips = (list, cls = "") => (
    <div className="dg-pchips">
      {list.map((x) => (
        <span key={x} className={cls}>
          {x}
        </span>
      ))}
    </div>
  );
  const badge =
    s.profileSrc === "snap" ? (
      <AiBadge source="snapshot" label="抽取快照 · 样例" />
    ) : s.profileSrc === "ai" ? (
      <AiBadge source="ai" label="SAIG 每轮抽取" />
    ) : busy?.kind === "turn" ? (
      <AiBadge source="pending" label="SAIG 抽取中" />
    ) : s.profileSrc === "rule" ? (
      <AiBadge source="rule" label="点选与关键词识别" error={s.modeWhy ? { friendly: s.modeWhy } : undefined} />
    ) : (
      <Tag>随答随记</Tag>
    );
  const flows = [...p.roles, ...p.flows];
  return (
    <section className="panel dg-notes" aria-label="企业画像">
      <Section icon={ScanSearch} action={badge}>
        诊断画像
      </Section>
      <div className="dg-co">
        <Ring value={mainsDone} max={MAIN_COUNT}>
          <b>{mainsDone}</b>/{MAIN_COUNT}
        </Ring>
        <div>
          <span className="mini">
            {p.industry || "行业待了解"} · {p.headcount ? p.headcount + " 人" : answers.base?.picks?.size?.[0] || "人数待了解"}
          </span>
          <h2>{(answers.base?.name || "").trim() || p.company || "贵公司"}</h2>
          <p>{p.business || "8 个主题、最多 10 问（含追问），答完自动生成报告。"}</p>
        </div>
        {pic("diagnosis")}
      </div>
      <div className="dg-prof">
        {field("岗位与流程", Workflow, chips(flows), flows.length ? flows.join() : 0)}
        {field(
          "痛点（原话）",
          Target,
          <ul className="dg-pains">
            {p.pains.slice(0, 3).map((x) => (
              <li key={x.what}>
                <b>{x.what}</b>
                {x.quote && <q>{x.quote}</q>}
              </li>
            ))}
          </ul>,
          p.pains.length ? p.pains.map((x) => x.what).join() : 0,
        )}
        {field("数据在哪里", Database, chips(p.dataSources.map((d) => labels(DATA, [d]))), p.dataSources.join())}
        {field("已有系统", Server, chips(p.systems.length ? p.systems.map((d) => labels(SYSTEMS, [d])) : ["没有系统，靠表格和聊天"]), p.systems.length || p.noSystems ? p.systems.join() + p.noSystems : 0)}
        {field("人工把关与合规", ShieldCheck, chips(p.constraints.map((d) => labels(GUARDS, [d])), "warn"), p.constraints.join())}
        {field("预算与上线时间", Gauge, <p>{[p.budget && "预算 " + p.budget, p.timeline && "上线 " + p.timeline].filter(Boolean).join(" · ")}</p>, p.budget || p.timeline)}
        {field("最想先解决", Flag, <p>{p.priority}</p>, p.priority)}
      </div>
      {!any && (
        <div className="dg-empty">
          <p>也可以直接载入样例企业（虚构）：问题与报告由 SAIG 模型按同一流程生成。</p>
          <div className="dg-samplebtns">
            {SAMPLES.map((x, k) => (
              <button type="button" key={x.name} onClick={() => sample(k)}>
                <b>{x.name}</b>
                <small>{x.sector}</small>
              </button>
            ))}
          </div>
        </div>
      )}
      <Note icon={ShieldCheck}>
        {s.mode === "ai"
          ? "回答会发给 SAIG 模型" + (model ? "（" + model + "）" : "") + "出题和写报告；手机号、证件号、邮箱发送前打码，服务端不保存访谈内容。已问 " + asked + " / " + MAX_TOTAL + " 问。"
          : "模型暂不可用（" + (s.modeWhy || "未连接") + "），本场用规则版本：固定问法、本机生成报告，不上传数据。"}
      </Note>
    </section>
  );
}

/* ---------- 右侧：报告生成中（分节依次出现） ---------- */
function Generating({ gen, cancel }) {
  useTick(true);
  const sec = Math.max(0, Math.round((Date.now() - gen.t0) / 1000));
  const done = gen.agents.filter(Boolean).length;
  const st = [
    gen.profiling ? "run" : "ok",
    gen.diag || gen.diagErr ? "ok" : gen.profiling ? "wait" : "run",
    gen.plan ? "ok" : gen.profiling ? "wait" : "run",
    !gen.plan ? "wait" : done === 3 ? "ok" : "run",
    gen.plan ? "ok" : "wait",
    gen.report ? "ok" : done === 3 && (gen.diag || gen.diagErr) ? "run" : "wait",
  ];
  const plan = gen.plan;
  return (
    <section className="panel dg-report dg-gen" aria-label="诊断报告生成中" aria-busy="true">
      <div className="sect">
        <h3>
          <FileText />
          AI 转型诊断报告
        </h3>
        <AiBadge source="pending" label={"SAIG 正在生成 · " + sec + " 秒"} />
      </div>
      <ol className="dg-steps" data-testid="gen-steps">
        {STEPS.map((x, i) => (
          <li key={x} className={st[i]}>
            {st[i] === "ok" ? <CheckCircle2 /> : st[i] === "run" ? <LoaderCircle /> : <CircleDashed />}
            <span>
              {x}
              {i === 3 && plan ? " " + done + "/3" : ""}
              {i === 1 && gen.diagErr ? "（规则补全）" : ""}
            </span>
          </li>
        ))}
      </ol>
      <div className="dg-gbody">
        <div className="dg-gsum">
          {gen.diag ? (
            <div className="dg-sumcard pop">
              <Quote />
              <p>{gen.diag.summary}</p>
            </div>
          ) : gen.diagErr ? (
            <div className="dg-sumcard rule">现状一节模型暂不可用，将按访谈原话整理。</div>
          ) : (
            <Thinking label={gen.profiling ? "SAIG 正在按修改后的回答更新企业画像…" : gen.retry ? "连接中断（" + gen.retry + "），正在自动重试一次…" : "SAIG 正在写现状诊断…"} lines={2} />
          )}
          {gen.diag && (
            <div className="dg-gitems rise">
              {gen.diag.items.slice(0, 4).map((x) => (
                <div key={x.aspect}>
                  <b>{x.aspect}</b>
                  <p>{x.finding}</p>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="dg-gcards">
          {[0, 1, 2].map((i) => {
            const a = plan?.agents[i];
            if (!a)
              return (
                <div className="dg-gcard skel" key={i}>
                  <i>{NO[i]}</i>
                  <span className="skeleton" style={{ width: "70%" }} />
                  <span className="skeleton" style={{ width: "50%" }} />
                  <span className="skeleton" style={{ width: "86%" }} />
                </div>
              );
            const I = ICON[a.tpl] || Sparkles;
            const ok = gen.agents[i];
            return (
              <div className={"dg-gcard in" + (ok ? " ok glow-once" : "")} key={i} style={{ "--d": i * 120 + "ms" }}>
                <div className="dg-gtop">
                  <i>{NO[i]}</i>
                  <I />
                  <b>{a.name}</b>
                </div>
                <small>{a.stage}</small>
                <div className="dg-gnum">
                  <strong>
                    <RollRange v={a.price} f={yuanF} />
                  </strong>
                  <span>
                    {range(a.days)} 人天 · {range(a.weeks)} 周
                  </span>
                </div>
                <em className={ok ? "ok" : ""}>
                  {ok ? (
                    <>
                      <Check /> {ok === "rule" ? "方案按模板补全" : "方案已细化"}
                    </>
                  ) : (
                    <>
                      <LoaderCircle /> 细化落地方案…
                    </>
                  )}
                </em>
              </div>
            );
          })}
        </div>
        {plan && (
          <p className="dg-gtotal pop">
            三项合计 <b>{range(plan.days)}</b> 人天 × {money(RATE[0])}–{money(RATE[1])} 元/人天 ={" "}
            <strong>
              <RollRange v={plan.price} f={yuanF} />
            </strong>
            <small>价格由公式计算，模型不报价</small>
          </p>
        )}
      </div>
      <div className="dg-gfoot">
        <small>现状诊断与选型并行，3 个方案并行细化；可随时取消，取消后先给出规则版本报告。</small>
        <B icon={CircleStop} onClick={cancel} className="dg-mini">
          取消生成
        </B>
      </div>
    </section>
  );
}

/* ---------- 报告各分页 ---------- */
function Overview({ r, goAgent }) {
  const c = r.company;
  return (
    <div className="dg-tab rise">
      <div className="dg-hero">
        <div>
          <span className="mini">
            {c.industry} · {c.size} · {sourceText(r)}
          </span>
          <h2>{c.name}</h2>
          <p>
            <Timer /> {timingText(r)}
          </p>
        </div>
        {pic("diagnosis")}
      </div>
      {r.diag?.summary && (
        <p className="dg-summary" data-testid="summary">
          <Quote /> {r.diag.summary}
        </p>
      )}
      <div className="dg-route">
        <span>试点顺序</span>
        {r.sugs.map((x, i) => (
          <button type="button" key={x.id} onClick={() => goAgent(i)} data-tpl={x.id}>
            <b>{NO[i]}</b>
            {x.name}
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="dg-stats">
        <div>
          <small>实施人天</small>
          <b>
            <RollRange v={r.days} />
          </b>
        </div>
        <div>
          <small>价格区间（公式）</small>
          <b className="blue">
            <RollRange v={r.price} f={yuanF} />
          </b>
        </div>
        <div>
          <small>工期（逐项试点）</small>
          <b>
            <RollRange v={r.weeks} /> 周
          </b>
        </div>
        <div>
          <small>运行成本</small>
          <b>{range(r.run.total, money)} 元/月</b>
        </div>
      </div>
      <h4 className="dg-h">
        <ListChecks /> {r.diag ? "现状诊断" : "现状"} <small>{r.diag ? "模型判断 + 受访者原话（原话已逐字核对）" : "按访谈原话整理，未补充访谈以外的信息"}</small>
      </h4>
      {r.diag ? (
        <div className="dg-statusgrid ai rise" data-testid="status">
          {r.diag.items.map((x) => (
            <div key={x.aspect}>
              <b>{x.aspect}</b>
              <p>{x.finding}</p>
              {x.quote && <q>{x.quote}</q>}
            </div>
          ))}
        </div>
      ) : (
        <div className="dg-statusgrid" data-testid="status">
          {r.status.map(([k, v]) => (
            <div key={k}>
              <b>{k}</b>
              <p>{v}</p>
            </div>
          ))}
        </div>
      )}
      {r.diag && (
        <>
          <h4 className="dg-h">
            <Gauge /> AI 落地准备度 <small>模型按访谈判断</small>
          </h4>
          <div className="dg-ready" data-testid="readiness">
            {r.diag.readiness.map((x) => (
              <div key={x.dim} className={"lv" + ["较好", "一般", "薄弱"].indexOf(x.level)}>
                <b>
                  {x.dim}
                  <em>{x.level}</em>
                </b>
                <i>
                  <span />
                </i>
                <small>{x.note}</small>
              </div>
            ))}
          </div>
        </>
      )}
      <p className="dg-disc">
        <ShieldCheck /> {r.disclaimer}
      </p>
    </div>
  );
}

function Agents({ r, agent, setAgent }) {
  const x = r.sugs[agent] || r.sugs[0];
  const ai = Boolean(x.week1);
  return (
    <div className="dg-tab">
      <div className="dg-pick rise" role="tablist" aria-label="三项智能体建议">
        {r.sugs.map((s, i) => {
          const I = ICON[s.id];
          return (
            <button type="button" role="tab" aria-selected={i === agent} key={s.id} data-tpl={s.id} className={"dg-sug" + (i === agent ? " on" : "")} onClick={() => setAgent(i)}>
              <span className="dg-sugtop">
                <i>{NO[i]}</i>
                <I />
                <b>{s.name}</b>
              </span>
              <small>
                {range(s.weeks)} 周 · {yuanRange(s.price)}
              </small>
            </button>
          );
        })}
      </div>
      <div className="dg-detail rise" data-testid="agent-detail" key={agent + x.id}>
        {ai && (
          <div className="dg-facts">
            <span>
              <Target /> 解决环节<b>{x.stage}</b>
            </span>
            <span>
              <Users /> 谁在用<b>{x.users}</b>
            </span>
            <span>
              <Wand2 /> 复杂度<b>{x.cx?.level || "标准"}</b>
            </span>
            <span className="tpl">
              模板：{x.tpl}
              {x.source === "rule" ? " · 按模板补全" : ""}
            </span>
          </div>
        )}
        <div className="dg-why">
          <Lightbulb />
          <div>
            <b>为什么推荐它</b>
            <ul>
              {(x.whyQuotes || x.why.map((text) => ({ text }))).map((w) => (
                <li key={w.text}>
                  {w.text}
                  {w.quote && <q>{w.quote}</q>}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="dg-block">
          <h5>做什么</h5>
          <p>{x.task}</p>
        </div>
        <div className="dg-io">
          <div className="dg-block">
            <h5>输入</h5>
            <p>{x.input}</p>
          </div>
          <ArrowRight />
          <div className="dg-block">
            <h5>输出</h5>
            <p>{x.output}</p>
          </div>
        </div>
        <div className="dg-two">
          <div className="dg-block">
            <h5>{ai ? "接哪些系统与数据" : "用到的数据"}</h5>
            <p>{ai ? x.systemsText : x.data}</p>
            {ai && <small className="dg-sub">{x.data}</small>}
          </div>
          <div className="dg-block warn">
            <h5>人工复核点</h5>
            <p>{x.review}</p>
          </div>
        </div>
        {ai && (
          <div className="dg-block dg-w1">
            <h5>
              第一周试点怎么做 <small>第 1 周 · 具体动作</small>
            </h5>
            <ol>
              {x.week1.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ol>
          </div>
        )}
        <div className="dg-block">
          <h5>
            {ai ? "按周推进" : "试点落地步骤"}{" "}
            <small>
              按周 · 共 {range(x.weeks)} 周 · {range(x.days)} 人天
            </small>
          </h5>
          <ol className="dg-weeks">
            {x.plan.map(([w, t]) => (
              <li key={w}>
                <b>{w}</b>
                <span>{t}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="dg-two">
          <div className="dg-block">
            <h5>{ai ? "验收指标（过程指标）" : "验收方式"}</h5>
            {ai ? (
              <ul className="dg-metrics">
                {x.metrics.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            ) : (
              <p>{x.accept}</p>
            )}
          </div>
          <div className="dg-block">
            <h5>风险与前提</h5>
            <p>{x.risk}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Price({ r }) {
  const rows = formulaTable(r);
  const num = (lo, hi, extra) => (
    <td className="n" data-lo={lo} data-hi={hi}>
      {range([lo, hi])}
      {extra}
    </td>
  );
  return (
    <div className="dg-tab">
      <div className="dg-tablewrap">
        <table className="dg-formula" data-testid="formula">
          <thead>
            <tr>
              <th>项目（人天）</th>
              {r.sugs.map((s) => (
                <th key={s.id}>
                  <small>{NO[s.no - 1]}</small>
                  {s.name}
                </th>
              ))}
              <th>合计</th>
            </tr>
          </thead>
          <tbody className="dg-rows">
            {rows.map((row) => (
              <tr key={row.k} data-row={row.k} className={row.k === "复杂度加项" ? "cx" : ""}>
                <td>{row.k}</td>
                {row.cells.map((c, i) => (
                  <React.Fragment key={i}>{num(c.lo, c.hi, c.coef ? <small>{range(c.base)} ×{c.coef.toFixed(1)}</small> : null)}</React.Fragment>
                ))}
                {num(row.total[0], row.total[1])}
              </tr>
            ))}
            {r.common.map((x) => (
              <tr key={x.k} data-row="common">
                <td>{x.k}</td>
                <td colSpan={r.sugs.length} className="n dg-na">
                  —
                </td>
                {num(x.lo, x.hi)}
              </tr>
            ))}
            <tr className="sum" data-row="小计">
              <td>小计（人天）</td>
              {r.sugs.map((s) => (
                <React.Fragment key={s.id}>{num(s.days[0], s.days[1])}</React.Fragment>
              ))}
              {num(r.days[0], r.days[1])}
            </tr>
            <tr className="price" data-row="价格区间">
              <td>价格区间</td>
              {r.sugs.map((s) => (
                <td className="n" key={s.id} data-lo={s.price[0]} data-hi={s.price[1]}>
                  {yuanRange(s.price)}
                </td>
              ))}
              <td className="n" data-lo={r.price[0]} data-hi={r.price[1]}>
                {yuanRange(r.price)}
              </td>
            </tr>
            <tr data-row="工期">
              <td>工期（周）</td>
              {r.sugs.map((s) => (
                <React.Fragment key={s.id}>{num(s.weeks[0], s.weeks[1])}</React.Fragment>
              ))}
              {num(r.weeks[0], r.weeks[1])}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="dg-eq" data-testid="equation" data-rate-lo={RATE[0]} data-rate-hi={RATE[1]} data-lo={r.price[0]} data-hi={r.price[1]}>
        合计 <b>{range(r.days)}</b> 人天 × 单价{" "}
        <b>
          {money(RATE[0])}–{money(RATE[1])}
        </b>{" "}
        元/人天（示例参考价）＝{" "}
        <b className="big">
          <RollRange v={r.price} f={yuanF} />
        </b>
      </p>
      {r.meta.engine === "ai" && (
        <p className="dg-who">
          <Calculator /> 模型只给出：选哪个模板、用哪些数据、对接哪些系统、复杂度；表中每个数字都由公式计算，模型不报价。
        </p>
      )}
      <div className="dg-fit">
        <div>
          <b>与预算对照</b>
          {r.budgetFit}
        </div>
        <div>
          <b>与期望上线时间对照</b>
          {r.timeFit}
        </div>
      </div>
      <h4 className="dg-h">
        <Calculator /> 系数与加项 <small>表中每一格的来历</small>
      </h4>
      <div className="dg-notes3">
        {r.sugs.map((s) => (
          <div key={s.id}>
            <b>
              {NO[s.no - 1]} {s.name}
            </b>
            <ul>
              {s.rows
                .filter((x) => x.note)
                .map((x) => (
                  <li key={x.k}>
                    <em>{x.k}</em>
                    {x.note}
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </div>
      <h4 className="dg-h">
        <BookOpen /> 计算依据
      </h4>
      <ul className="dg-list">
        {r.basis.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

function Run({ r }) {
  const words = reportText(r).replace(/\s/g, "").length;
  return (
    <div className="dg-tab rise">
      <div className={"dg-redcard scan" + (r.redline.ok ? "" : " bad")} data-testid="redline">
        <ShieldCheck />
        <div>
          <b>{r.redline.ok ? "红线自检：未出现收益承诺 ✓" : "红线自检未通过：" + r.redline.hits.join("、")}</b>
          <p>
            已扫描报告全文 {words} 字。检查项：{r.redline.rules.join("、")}。
          </p>
          <p>{r.rewritten ? "访谈原话中有 " + r.rewritten + " 处效益期望数字，已改写为「待试点验证」，不写进报告。" : "访谈原话中没有出现效益期望数字。"}</p>
          {r.meta.engine === "ai" && <p data-testid="model-fix">{modelFixText(r)}</p>}
        </div>
      </div>
      <div className={"dg-method" + (r.meta.engine === "ai" ? " ai" : "")} data-testid="method">
        {r.meta.engine === "ai" ? <Sparkles /> : <ListChecks />}
        <div>
          <b>{genText(r)}</b>
          <p>{methodText(r)}</p>
          {r.ai?.errors?.length ? <p className="dg-err">模型部分失败：{r.ai.errors.join("；")}</p> : null}
        </div>
      </div>
      <h4 className="dg-h">
        <Clock3 /> 运行成本（每月估算）
      </h4>
      <div className="dg-tablewrap">
        <table className="dg-formula dg-run" data-testid="run">
          <thead>
            <tr>
              <th>项目</th>
              <th>每天调用</th>
              <th>每月调用</th>
              <th>每月费用（元）</th>
            </tr>
          </thead>
          <tbody>
            {r.run.rows.map((x, i) => (
              <tr key={x.name}>
                <td>
                  {NO[i]} {x.name} · 模型调用
                </td>
                <td className="n">{x.calls} 次</td>
                <td className="n">{money(x.month)} 次</td>
                <td className="n">{range(x.cost, money)}</td>
              </tr>
            ))}
            <tr>
              <td>服务器 / 托管 · {r.run.serverNote}</td>
              <td className="n dg-na">—</td>
              <td className="n dg-na">—</td>
              <td className="n">{range(r.run.server, money)}</td>
            </tr>
            <tr className="sum">
              <td>合计</td>
              <td />
              <td />
              <td className="n">约 {range(r.run.total, money)} 元/月</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul className="dg-list">
        {r.assumptions.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <p className="dg-disc">
        <ShieldCheck /> {r.disclaimer}
      </p>
    </div>
  );
}

function ReportBadge({ s }) {
  const r = s.report;
  if (s.reportSrc === "ai") return <AiBadge source="ai" model={r.meta.model} ms={r.meta.genMs} />;
  if (s.reportSrc === "snap") return <AiBadge source="snapshot" model={r.meta.model} label={snapLabel("报告快照", r.meta.date)} />;
  return <AiBadge source="rule" error={s.reportErr ? { friendly: s.reportErr } : undefined} />;
}

/* ---------- 页面 ---------- */
export function Diagnosis({ toast }) {
  const [raw, S] = useStored("diagnosis-session", fresh);
  const s = raw && raw.v === 2 ? raw : null;
  const [tab, setTab] = useS("overview");
  const [agent, setAgent] = useS(0);
  const [dlg, setDlg] = useS(null);
  const [draft, setDraft] = useS(blank);
  const [editing, setEditing] = useS(null);
  const [busy, setBusy] = useS(null); // { kind: "turn", step, text } | { kind: "report" }
  const [gen, setGen] = useS(null);
  const thread = useRef(),
    body = useRef(),
    abort = useRef(null),
    alive = useRef(true),
    resumed = useRef(0);

  useE(() => {
    if (!s) S(fresh());
  }, [s]);
  useE(
    () => () => {
      alive.current = false;
      abort.current?.abort();
    },
    [],
  );

  const st = s || fresh();
  const turns = st.turns;
  const answers = useMemo(() => answersFromTurns(turns), [turns]);
  const last = turns[turns.length - 1];
  const pend = last && !last.answer ? turns.length - 1 : -1;
  const finished = Boolean(st.finishedAt);
  const r = st.report;
  const cur = editing != null ? turns[editing] : pend >= 0 ? turns[pend] : null;
  const mainNo = (i) => turns.slice(0, i + 1).filter((t) => t.kind === "main").length;

  // 换题、换会话时：输入区回到对应回答
  useE(() => {
    setDraft(editing != null && turns[editing]?.answer ? clone(turns[editing].answer) : blank());
  }, [editing, st.id, pend]);
  // 对话区滚到最新
  useE(() => {
    const el = thread.current;
    if (!el) return;
    if (editing != null) return;
    if (turns.length <= 1 && !busy) el.scrollTop = 0;
    else el.scrollTop = el.scrollHeight;
  }, [st.id, turns.length, pend, busy?.text, busy?.step, finished, editing]);

  // 刷新或换页回来：接着上次没完成的那一步
  useE(() => {
    if (!s || busy || resumed.current === s.id) return;
    resumed.current = s.id;
    if (!s.finishedAt && last && last.answer) advance(s.turns, s.profile, s.mode);
    else if (s.finishedAt && !s.report) generate(s.turns, s.profile);
  }, [s?.id]);

  function startNew() {
    abort.current?.abort();
    S(fresh());
    setBusy(null);
    setGen(null);
    setEditing(null);
    setTab("overview");
    setAgent(0);
    setDlg(null);
    setHash("");
  }
  function loadSample(k, upto = null) {
    abort.current?.abort();
    setBusy(null);
    setGen(null);
    setEditing(null);
    const d = sampleData(k);
    const base = { ...fresh(), sample: k, loadedAt: Date.now() };
    if (upto == null) {
      const report = d.report || diagnose(SAMPLES[k].answers, { source: "sample", sample: k, date: stamp(), questions: d.turns.length });
      S({
        ...base,
        turns: clone(d.turns),
        profile: d.profile,
        profileSrc: d.snap ? "snap" : "rule",
        finishedAt: Date.now(),
        reportAt: Date.now(),
        report: { ...report, meta: { ...report.meta, source: "sample", sample: k, snapshot: d.snap } },
        reportSrc: d.snap ? "snap" : "rule",
        reportErr: d.snap ? "" : "样例快照未生成",
        source: "sample",
      });
    } else {
      const n = Math.min(d.turns.length - 1, Math.max(1, upto));
      const tt = clone(d.turns.slice(0, n + 1));
      tt[n].answer = null;
      const prof = d.profiles?.[n - 1];
      S({
        ...base,
        turns: tt,
        profile: prof || ruleProfile(answersFromTurns(tt)),
        profileSrc: prof ? "snap" : "rule",
        source: "live",
      });
    }
    setAgent(0);
    resumed.current = base.id;
  }
  function go(t) {
    setTab(t);
    setHash(t === "overview" ? "" : "/" + t);
    if (body.current) body.current.scrollTop = 0;
  }
  function closeDlg() {
    setDlg(null);
    if (/^#diagnosis\/[45]/.test(location.hash)) setHash(tab === "overview" ? "" : "/" + tab);
  }

  // 路由：#diagnosis/sample/<0-2>[/agents|price|run|download|q<n>]、#diagnosis/<tab>、#diagnosis/4（样例）、#diagnosis/5（下载）
  useE(() => {
    function sync() {
      if (!/^#diagnosis(\/|$)/.test(location.hash)) return;
      const [, n, args] = getRoute();
      const tabs = TABS.map((t) => t[0]);
      if (n === "sample") {
        const k = Math.min(SAMPLES.length - 1, Math.max(0, parseInt(args[0], 10) || 0));
        const sub = args[1] || "";
        const m = /^q(\d+)$/.exec(sub);
        loadSample(k, m ? +m[1] : null);
        setDlg(sub === "download" ? "download" : null);
        const t = tabs.includes(sub) ? sub : "overview";
        setTab(t);
        setHash(sub === "download" ? "/5" : t === "overview" ? "" : "/" + t);
        return;
      }
      if (n === "new") {
        startNew();
        return;
      }
      setDlg(n === 4 ? "samples" : n === 5 ? "download" : null);
      if (n === 3) setTab("agents");
      else if (tabs.includes(n)) setTab(n);
      else if (n !== 4 && n !== 5) setTab("overview");
    }
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  /* ---------- 访谈：下一问（模型主持；不可用时回到固定问法） ---------- */
  async function ruleTurn(turns2, why) {
    const a = answersFromTurns(turns2);
    const step = nextStep(turns2, { rule: true });
    if (step.finish) {
      S((x) => ({ ...x, turns: turns2, profile: mergeProfile(x.profile, ruleProfile(a)), profileSrc: x.profileSrc || "rule", finishedAt: Date.now(), mode: "rule", modeWhy: why || x.modeWhy }));
      return finishInterview(turns2, null, "rule");
    }
    S((x) => ({
      ...x,
      turns: [...turns2, { topic: step.topic, kind: "main", ask: topicOf(step.topic).ask, src: "rule", err: why, answer: null }],
      profile: mergeProfile(x.profile, ruleProfile(a)),
      profileSrc: x.profileSrc === "ai" ? "ai" : "rule",
    }));
  }
  async function advance(turns2, profile, mode) {
    if (mode !== "ai") return ruleTurn(turns2);
    const status = await aiStatus();
    if (!status.configured) {
      const why = AI_MESSAGES[status.reason] || "模型未连接";
      S((x) => ({ ...x, mode: "rule", modeWhy: why }));
      return ruleTurn(turns2, why);
    }
    const ctl = new AbortController();
    abort.current = ctl;
    const t0 = performance.now();
    let step = null,
      text = "",
      final = null,
      fin = false,
      prof = profile;
    setBusy({ kind: "turn", step: null, text: "" });
    try {
      for await (const ev of streamTask("diagnosis.turn", { turns: strip(turns2), profile }, { signal: ctl.signal, timeoutMs: 90000 })) {
        if (ev.type === "delta") {
          text += ev.text;
          setBusy((b) => b && { ...b, text });
        } else if (ev.type === "data") {
          const d = ev.data || {};
          if (d.ev === "next") {
            step = d;
            setBusy((b) => b && { ...b, step: d });
          } else if (d.ev === "ask") final = d;
          else if (d.ev === "finish") fin = true;
          else if (d.ev === "profile" && d.profile) {
            prof = d.profile;
            S((x) => ({ ...x, profile: d.profile, profileSrc: "ai" }));
          }
        }
      }
      if (fin) {
        setBusy(null);
        S((x) => ({ ...x, turns: turns2, finishedAt: Date.now() }));
        return finishInterview(turns2, prof, "ai");
      }
      if (!step || !final) throw new AiClientError("empty", "模型没有给出下一个问题");
      const ms = Math.round(performance.now() - t0);
      S((x) => ({ ...x, turns: [...turns2, { topic: step.topic, kind: step.kind, ask: final.text, src: final.fixed ? "fixed" : "ai", ms, answer: null }] }));
      setBusy(null);
    } catch (err) {
      if (!alive.current) return;
      setBusy(null);
      if (err?.code === "aborted") return;
      const why = friendly(err);
      if (HARD.includes(err?.code)) S((x) => ({ ...x, mode: "rule", modeWhy: why }));
      // 这一问回到固定问法；模型下一轮再试
      const st2 = step || nextStep(turns2, { rule: HARD.includes(err?.code) });
      if (st2.finish) {
        S((x) => ({ ...x, turns: turns2, finishedAt: Date.now() }));
        return finishInterview(turns2, prof, HARD.includes(err?.code) ? "rule" : "ai");
      }
      S((x) => ({
        ...x,
        turns: [...turns2, { topic: st2.topic, kind: st2.kind, ask: st2.kind === "clarify" ? "能再具体说说吗？" + topicOf(st2.topic).hint : topicOf(st2.topic).ask, src: "rule", err: why, answer: null }],
        profile: x.profileSrc === "ai" ? x.profile : mergeProfile(x.profile, ruleProfile(answersFromTurns(turns2))),
        profileSrc: x.profileSrc === "ai" ? "ai" : "rule",
      }));
    }
  }
  function finishInterview(turns2, profile, mode) {
    setTab("overview");
    setAgent(0);
    setHash("");
    return generate(turns2, profile, mode);
  }

  /* ---------- 报告：模型分节生成；失败或取消时回到规则版本 ---------- */
  async function generate(turns2, profile, mode, { refresh = false } = {}) {
    const ctl = new AbortController();
    abort.current = ctl;
    const now = Date.now();
    const base = s || st;
    const meta = { source: base.source, sample: base.sample, startedAt: base.startedAt, finishedAt: base.finishedAt || now, date: stamp(now) };
    const g = { t0: now, profiling: refresh, diag: null, diagErr: false, plan: null, agents: [], report: null };
    setGen(g);
    setBusy({ kind: "report" });
    const upd = (f) => setGen((x) => (x ? f(x) : x));
    let prof = profile;
    try {
      if ((mode || base.mode) !== "ai") throw new AiClientError("not_configured", base.modeWhy || AI_MESSAGES.not_configured);
      const status = await aiStatus();
      if (!status.configured) throw new AiClientError(status.reason || "not_configured");
      if (refresh) {
        try {
          const p = await runTask("diagnosis.profile", { turns: strip(turns2) }, { signal: ctl.signal, timeoutMs: 60000 });
          prof = p.profile;
          S((x) => ({ ...x, profile: p.profile, profileSrc: "ai" }));
        } catch (e) {
          if (e?.code === "aborted") throw e;
        }
        upd((x) => ({ ...x, profiling: false }));
      }
      let report = null;
      // 连接中断、限流、上游出错时自动重试 1 次（不重试密钥/权限类错误，也不无限重试）
      for (let attempt = 0; ; attempt++) {
        try {
          for await (const ev of streamTask("diagnosis.report", { turns: strip(turns2), profile: prof || {}, meta }, { signal: ctl.signal, timeoutMs: 150000 })) {
            if (ev.type !== "data") continue;
            const d = ev.data || {};
            if (d.ev === "status") upd((x) => ({ ...x, diag: d.diag || null, diagErr: !d.diag }));
            else if (d.ev === "plan") upd((x) => ({ ...x, plan: { agents: d.agents, days: [0, 1].map((j) => d.agents.reduce((a, b) => a + b.days[j], 0)), price: [0, 1].map((j) => d.agents.reduce((a, b) => a + b.price[j], 0)) } }));
            else if (d.ev === "agent") upd((x) => ({ ...x, agents: Object.assign([...x.agents], { [d.i]: d.source || "ai" }) }));
            else if (d.ev === "report") report = d.report;
          }
          if (!report) throw new AiClientError("empty", "模型没有返回报告");
          break;
        } catch (e) {
          if (ctl.signal.aborted || e?.code === "aborted" || HARD.includes(e?.code) || attempt >= 1 || !alive.current) throw e;
          upd((x) => ({ ...x, retry: friendly(e), diag: null, diagErr: false, plan: null, agents: [] }));
          await new Promise((ok) => setTimeout(ok, 1500));
          if (ctl.signal.aborted) throw new AiClientError("aborted");
        }
      }
      upd((x) => ({ ...x, report: true }));
      report.meta.reportAt = Date.now();
      S((x) => ({ ...x, report, reportSrc: "ai", reportErr: "", reportAt: report.meta.reportAt, finishedAt: x.finishedAt || now }));
      toast("诊断报告已生成（SAIG " + report.meta.model + "，" + (report.meta.genMs / 1000).toFixed(1) + " 秒）");
    } catch (err) {
      if (!alive.current) return;
      const why = err?.code === "aborted" ? "已取消，可点「用 SAIG 重新生成」" : friendly(err);
      const rr = diagnose(answersFromTurns(turns2), { ...meta, questions: turns2.length });
      rr.meta.reportAt = Date.now();
      rr.meta.fallback = "模型未参与：" + why;
      S((x) => ({ ...x, report: rr, reportSrc: "rule", reportErr: why, reportAt: rr.meta.reportAt, finishedAt: x.finishedAt || now }));
      toast(err?.code === "aborted" ? "已取消生成，先给出规则版本报告" : "模型暂不可用（" + why + "），已用规则版本生成报告");
    } finally {
      if (alive.current) {
        setBusy(null);
        setGen(null);
      }
    }
  }
  function regenerate() {
    if (busy) return;
    S((x) => ({ ...x, mode: "ai", modeWhy: "", source: x.source === "sample" ? "sample" : x.source }));
    generate(turns, st.profile, "ai");
  }

  /* ---------- 作答 ---------- */
  function begin() {
    if (!st.startedAt && st.source !== "sample") S((x) => ({ ...x, startedAt: x.startedAt || Date.now() }));
  }
  function toggle(g, o) {
    begin();
    setDraft((d) => {
      const c = d.picks[g.key] || [];
      let next;
      if (g.single) next = c[0] === o ? [] : [o];
      else if (c.includes(o)) next = c.filter((x) => x !== o);
      else if (NONE.includes(o)) next = [o];
      else next = [...c.filter((x) => !NONE.includes(x)), o];
      return { ...d, picks: { ...d.picks, [g.key]: next } };
    });
  }
  async function submit(e) {
    e && e.preventDefault();
    if (busy) return;
    if (!isAnswered(draft)) {
      toast("先点选一项，或者用一句话回答");
      return;
    }
    const a = { ...draft, name: (draft.name || "").trim().slice(0, 30), text: (draft.text || "").trim().slice(0, 300) };
    const now = Date.now();
    const source = st.source === "sample" ? "edited" : st.source;
    if (editing != null) {
      const turns2 = turns.map((t, i) => (i === editing ? { ...t, answer: a } : t));
      setEditing(null);
      S((x) => ({ ...x, turns: turns2, source, report: finished ? null : x.report, reportAt: finished ? null : x.reportAt }));
      if (finished) {
        toast("已修改，正在按新的回答重新生成报告");
        setTab("overview");
        go("overview");
        return generate(turns2, st.profile, st.mode, { refresh: st.mode === "ai" });
      }
      if (st.mode === "ai")
        runTask("diagnosis.profile", { turns: strip(turns2.filter((t) => t.answer)) })
          .then((p) => alive.current && S((x) => ({ ...x, profile: p.profile, profileSrc: "ai" })))
          .catch(() => {});
      return;
    }
    if (pend < 0) return;
    const turns2 = turns.map((t, i) => (i === pend ? { ...t, answer: a } : t));
    S((x) => ({ ...x, turns: turns2, source, startedAt: x.startedAt || (source === "live" ? now : null) }));
    setDraft(blank());
    await advance(turns2, st.profile, st.mode);
  }
  function back() {
    if (busy) return;
    const upto = editing != null ? editing : pend >= 0 ? pend : turns.length;
    for (let i = upto - 1; i >= 0; i--)
      if (turns[i].answer) {
        setEditing(i);
        return;
      }
  }
  function sample(k) {
    loadSample(k);
    setDlg(null);
    setTab("overview");
    setHash("");
    toast("已载入样例企业「" + SAMPLES[k].name + "」" + (sampleData(k).snap ? "：SAIG 按同一流程生成的访谈与报告快照" : ""));
  }
  function download() {
    if (!r) return;
    const html = reportHTML(r);
    const hits = redlineScan(htmlText(html));
    if (hits.length) {
      toast("红线自检未通过，已停止下载：" + hits[0]);
      return;
    }
    const name = (st.source === "sample" ? "样例报告-" : "AI诊断报告-") + r.company.name + ".html";
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const link = document.createElement("a");
    link.download = name;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast("已下载「" + name + "」");
  }
  function print() {
    setDlg(null);
    setTimeout(() => window.print(), 250);
  }

  const mainsAnswered = turns.filter((t) => t.kind === "main" && t.answer).length;
  const curNo = cur ? mainNo(turns.indexOf(cur)) : mainsAnswered;
  const willFinish = editing == null && pend >= 0 && nextStep(turns.map((t, i) => (i === pend ? { ...t, answer: draft } : t)), { rule: st.mode !== "ai" }).finish;
  const generating = busy?.kind === "report" && gen;
  const showReport = r && !generating;
  const shownTurns = turns.filter((t, i) => i !== pend);

  return (
    <>
      <Title
        i={2}
        desc="SAIG 模型主持访谈（≤10 问），20 分钟内出报告：现状、3 个智能体建议、工期和价格。"
        extra={
          <>
            <B icon={RefreshCw} onClick={startNew}>
              开始新的诊断
            </B>
            <B icon={BookOpen} onClick={() => setDlg("samples")}>
              样例报告
            </B>
            <B className="primary" icon={Download} onClick={() => setDlg("download")}>
              下载报告
            </B>
          </>
        }
      />
      <div className="work dg-work">
        <section className="panel bot dg-chat" aria-label="诊断访谈">
          <div className="botbar dg-botbar">
            {pic("tt-avatar", "bigav")}
            <div>
              <h3>豚豚诊断顾问</h3>
              <Clock s={st} phase={generating ? "report" : ""} />
            </div>
            <Tag green={finished}>
              <span data-testid="qcount" data-asked={turns.filter((t) => t.answer).length}>
                {finished ? "已完成 " + mainsAnswered + " / " + MAIN_COUNT : "第 " + Math.max(1, Math.min(MAIN_COUNT, curNo || 1)) + " / " + MAIN_COUNT + " 题" + (cur?.kind === "clarify" ? " · 追问" : "")}
              </span>
            </Tag>
            <StepBar turns={turns} busy={busy} />
          </div>
          <div className="thread dg-thread" ref={thread} aria-live="polite">
            <Bubble>
              你好，我是豚豚诊断顾问{st.mode === "ai" ? "，由 SAIG 大模型主持这次访谈" : ""}。一共 {MAIN_COUNT} 个主题，我会根据你的回答追问，最多 {MAX_TOTAL} 个问题；点选或打字都行，答完自动出报告。
            </Bubble>
            {shownTurns.map((t) => {
              const i = turns.indexOf(t);
              return (
                <React.Fragment key={i}>
                  <Bubble>
                    <span className={"dg-qn" + (t.kind === "clarify" ? " clar" : "")}>{t.kind === "clarify" ? "追问" : mainNo(i)}</span>
                    {t.ask}
                    <SrcMark t={t} />
                  </Bubble>
                  {t.answer && (
                    <Bubble user>
                      {summarize(qOf(t.topic), t.answer)}
                      <button type="button" className="dg-edit" onClick={() => !busy && setEditing(i)} aria-label={"修改第 " + (i + 1) + " 问"} disabled={Boolean(busy)}>
                        <PencilLine /> {editing === i ? "修改中" : "修改"}
                      </button>
                    </Bubble>
                  )}
                </React.Fragment>
              );
            })}
            {busy?.kind === "turn" && (
              <div className="dg-current">
                {busy.text ? (
                  <Bubble>
                    <span className={"dg-qn" + (busy.step?.kind === "clarify" ? " clar" : "")}>{busy.step?.kind === "clarify" ? "追问" : busy.step?.n}</span>
                    <StreamText as="span" text={busy.text} streaming />
                  </Bubble>
                ) : (
                  <div className="dg-wait">
                    <Thinking compact label={busy.step ? (busy.step.kind === "clarify" ? "回答有点简短，豚豚想追问一句…" : "豚豚在想第 " + busy.step.n + " 个问题…") : "豚豚在整理你的回答…"} />
                  </div>
                )}
              </div>
            )}
            {pend >= 0 && editing == null && (
              <div className="dg-current" data-topic={turns[pend].topic} data-kind={turns[pend].kind}>
                <Bubble>
                  <span className={"dg-qn" + (turns[pend].kind === "clarify" ? " clar" : "")}>{turns[pend].kind === "clarify" ? "追问" : mainNo(pend)}</span>
                  <b className="dg-ask" data-testid="ask">
                    {turns[pend].ask}
                  </b>
                  <SrcMark t={turns[pend]} />
                  <small className="dg-hint">{turns[pend].kind === "clarify" ? "说具体一点就好，追问不占 8 个主题的名额。" : qOf(turns[pend].topic).hint}</small>
                </Bubble>
                <Chips topic={turns[pend].topic} draft={draft} answers={answers} toggle={toggle} />
              </div>
            )}
            {editing != null && (
              <div className="dg-current dg-editing" data-topic={turns[editing].topic}>
                <Bubble>
                  <span className="dg-qn">改</span>
                  <b className="dg-ask">{turns[editing].ask}</b>
                  <small className="dg-hint">正在修改这一问，改完点「保存修改」{finished ? "，报告会按新回答重新生成" : ""}。</small>
                </Bubble>
                <Chips topic={turns[editing].topic} draft={draft} answers={answers} toggle={toggle} />
              </div>
            )}
            {generating && (
              <div className="dg-wait">
                <Thinking compact label="SAIG 正在生成诊断报告，右侧分节出现…" />
              </div>
            )}
            {finished && r && !busy && editing == null && (
              <Bubble>
                报告已生成：建议按 {r.sugs.map((x, i) => NO[i] + x.name).join("、")} 的顺序试点，合计 {range(r.days)} 人天、{yuanRange(r.price)}（按公式计算）。右侧可以逐项查看，也可以下载。
              </Bubble>
            )}
          </div>
          <div className="foot dg-foot">
            {cur && !busy ? (
              <form onSubmit={submit}>
                {cur.topic === "base" && cur.kind === "main" && (
                  <input
                    className="dg-name"
                    aria-label="公司名称（选填）"
                    placeholder="公司名称（选填，不填就称「贵公司」）"
                    value={draft.name || ""}
                    maxLength={30}
                    onChange={(e) => {
                      begin();
                      setDraft({ ...draft, name: e.target.value });
                    }}
                  />
                )}
                <textarea
                  className="dg-text"
                  rows={2}
                  aria-label="用自己的话回答"
                  placeholder={qOf(cur.topic).ph}
                  value={draft.text || ""}
                  maxLength={300}
                  onChange={(e) => {
                    begin();
                    setDraft({ ...draft, text: e.target.value });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
                  }}
                />
                <div className="dg-actions">
                  {editing != null ? (
                    <B icon={ArrowLeft} onClick={() => setEditing(null)} className="dg-back">
                      取消修改
                    </B>
                  ) : (
                    <B icon={ArrowLeft} onClick={back} disabled={!turns.some((t) => t.answer)} className="dg-back">
                      上一题
                    </B>
                  )}
                  <span className="mini">Enter 发送 · Shift+Enter 换行</span>
                  <B type="submit" className="primary" onClick={submit}>
                    {editing != null ? "保存修改" : willFinish ? "生成报告" : "下一题"}
                    <ArrowRight />
                  </B>
                </div>
              </form>
            ) : busy ? (
              <div className="dg-actions done">
                <span className="dg-busy">
                  <LoaderCircle /> {busy.kind === "turn" ? "SAIG 正在出题，稍等几秒…" : "SAIG 正在生成报告，可在右侧取消"}
                </span>
              </div>
            ) : (
              <div className="dg-actions done">
                <B icon={RefreshCw} onClick={startNew}>
                  开始新的诊断
                </B>
                <B icon={Sparkles} onClick={regenerate} disabled={!finished}>
                  用 SAIG 重新生成
                </B>
              </div>
            )}
          </div>
        </section>

        {generating ? (
          <Generating gen={gen} cancel={() => abort.current?.abort()} />
        ) : showReport ? (
          <section className="panel dg-report" aria-label="诊断报告">
            <div className="sect">
              <h3>
                <FileText />
                AI 转型诊断报告
              </h3>
              <div className="dg-rtags">
                <span data-testid="report-src" data-src={st.reportSrc}>
                  <ReportBadge s={st} />
                </span>
                <span className={"tag" + (r.redline.ok ? " green" : "")} data-testid="redline-tag">
                  {r.redline.ok ? "红线自检 ✓" : "红线自检未通过"}
                </span>
              </div>
            </div>
            <div className="dg-tabbar">
              <Tabs items={TABS.map((t) => t[1])} selected={TABS.findIndex((t) => t[0] === tab)} change={(i) => go(TABS[i][0])} />
              <B icon={Download} onClick={() => setDlg("download")} className="dg-mini">
                下载
              </B>
            </div>
            <div className="dg-body" ref={body} key={st.reportAt + tab}>
              {tab === "overview" && <Overview r={r} goAgent={(i) => (setAgent(i), go("agents"))} />}
              {tab === "agents" && <Agents r={r} agent={agent} setAgent={setAgent} />}
              {tab === "price" && <Price r={r} />}
              {tab === "run" && <Run r={r} />}
            </div>
          </section>
        ) : (
          <Profile s={st} answers={answers} busy={busy} sample={sample} />
        )}
      </div>

      {r && (
        <div className="dg-print" aria-hidden="true">
          <style>{DOC_CSS}</style>
          <div dangerouslySetInnerHTML={{ __html: reportBody(r) }} />
        </div>
      )}

      {dlg === "samples" && (
        <Dialog title="样例报告 · 3 家虚构企业" close={closeDlg}>
          <p className="dg-dlgp">
            {sampleData(0).snap
              ? "样例企业走的是同一条流程：SAIG 模型主持访谈、抽取画像、写报告，价格按公式计算；这里载入的是生成后保存的快照，载入后可以点「用 SAIG 重新生成」现场再跑一遍。"
              : "样例企业只存了访谈回答，点击后由规则引擎现场生成报告；可以点「用 SAIG 重新生成」让模型现场生成。"}
          </p>
          {SAMPLES.map((x, k) => (
            <button className="row listing" key={x.name} onClick={() => sample(k)}>
              {pic("diagnosis")}
              <b>
                {x.name}
                <small>
                  {x.sector} · {x.intro}
                </small>
              </b>
              载入
              <ChevronRight />
            </button>
          ))}
          <div className="dg-files">
            已导出的样例报告文件：
            {SAMPLES.map((x) => (
              <a key={x.name} href={"./docs/31/样例报告-" + x.name + ".html"} target="_blank" rel="noreferrer">
                {x.name}
                <ExternalLink />
              </a>
            ))}
          </div>
        </Dialog>
      )}
      {dlg === "download" && (
        <Dialog title="下载诊断报告" close={closeDlg}>
          {r ? (
            <>
              <div className="center">
                {pic("diagnosis")}
                <h2>{r.company.name} · AI 转型诊断报告</h2>
                <p>{genText(r)} · 含现状诊断、3 个智能体方案、价格公式表和红线自检</p>
              </div>
              <B icon={Download} className="full primary" onClick={download}>
                下载 HTML 报告
              </B>
              <B icon={Printer} className="full" onClick={print}>
                打印 / 另存为 PDF
              </B>
              <Note icon={ShieldCheck}>
                {r.redline.ok ? "红线自检：未出现收益承诺 ✓" : "红线自检未通过"}。单个 HTML 文件，离线可打开、可直接打印；文件里写明生成方式和计算依据，下载前会再扫一遍全文。
              </Note>
            </>
          ) : (
            <>
              <div className="center">
                {pic("diagnosis")}
                <h2>{generating ? "报告正在生成" : "还没有可下载的报告"}</h2>
                <p>
                  {generating ? "SAIG 正在分节生成报告，完成后就能下载。" : "访谈已完成 " + mainsAnswered + " / " + MAIN_COUNT + " 个主题。答完全部问题，或载入一家样例企业，就能下载报告。"}
                </p>
              </div>
              <B className="full primary" icon={ArrowRight} onClick={closeDlg}>
                {generating ? "回到页面" : "继续访谈"}
              </B>
              <B className="full" icon={BookOpen} onClick={() => setDlg("samples")}>
                用样例企业演示
              </B>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
