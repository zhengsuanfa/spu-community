import React, { useState as useS, useEffect as useE, useRef, useMemo } from "react";
import { Mic, Accessibility, Contrast, Volume2, Timer as TimerIcon, CalendarDays, BookOpenCheck, Wallet, Megaphone } from "lucide-react";
import { Title, B, useStored } from "../ui.jsx";
import { COURSES, ME, WEEK, SLOTS, EMPLOYEES, stationName } from "./coffee/data.js";
import {
  mergeAvail,
  schedule,
  verify,
  diff,
  adjustSummary,
  nameOf,
  nowSec,
  effective,
  yuan,
  spoken,
  todayIndex,
  COMMANDS,
  range,
  describe,
  clock,
  windowsText,
} from "./coffee/logic.js";
import { canon, ACTION_IDS } from "./coffee/assist.js";
import { understand } from "./coffee/ai.js";
import { Workbench } from "./coffee/Workbench.jsx";
import { ScheduleCenter, AvailDialog } from "./coffee/Schedule.jsx";
import { Training } from "./coffee/Training.jsx";
import { VoiceDialog, CommandBox, SettleDialog, Heard, Wave } from "./coffee/Dialogs.jsx";
import { speak, stopSpeaking } from "../tts.js";
import { SpeechBadge } from "../ai-ui.jsx";
import "./coffee.css";

const VIEWS = ["grid", "staff", "mine", "audit", "pay"];
const freshPlan = (over) => ({ ...schedule(mergeAvail(over)), at: nowSec(), changes: [], mode: "首次排班" });

export function CoffeePage({ n, args = [], set }) {
  const [large, setLarge] = useStored("coffee-large", false);
  const [hc, setHc] = useStored("coffee-hc", false);
  const [tts, setTts] = useStored("coffee-tts", true);
  useE(() => {
    if (!tts) stopSpeaking();
  }, [tts]);
  useE(() => () => stopSpeaking(), []); // 离开本页时停止朗读
  const [over, setOver] = useStored("coffee-avail", {});
  const avail = useMemo(() => mergeAvail(over), [over]);
  const [plan, setPlan] = useStored("coffee-plan", () => freshPlan({}));
  const check = useMemo(() => verify(plan, avail), [plan, avail]);
  const [train, setTrain] = useStored("coffee-training", {});
  const [shift, setShift] = useStored("coffee-shift", null);
  const [hist, setHist] = useStored("coffee-history", []);
  const [live, setLive] = useS({ text: "", k: 0 });
  const [, tick] = useS(0);
  const [listening, setListening] = useS(false);
  const [heard, setHeard] = useS(null);
  const [voiceErr, setVoiceErr] = useS("");
  const [availDraft, setAvailDraft] = useS(null); // 口令里说到的可用时段，交给「可用时段」对话框整理
  const [quizPick, setQuizPick] = useS(null); // 口令回答培训小题时，同步到培训页的选项
  const rec = useRef(null);
  const talk = useRef([]); // 最近两轮口令（多轮澄清用）
  const latest = useRef(null);
  const today = todayIndex();

  const running = !!shift && !shift.pending && shift.segs.some((g) => g.end == null);
  const paused = !!shift && !shift.pending && !running;
  const required = COURSES.filter((c) => c.required);
  const missing = required.filter((c) => !train[c.id]);
  const gateOK = missing.length === 0;
  const mine = plan.assign.filter((a) => a.id === ME);

  // 计时中每秒刷新一次画面（时长永远由时间戳算出，不会因刷新或切页丢失、重复）
  useE(() => {
    if (!running) return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // 演示预置：#coffee/0/demo 或 #coffee/4/demo（只给截图和演示者用，所有记录都标「演示预置」）
  const seeded = useRef(false);
  useE(() => {
    if (args[0] !== "demo" || seeded.current) return;
    seeded.current = true;
    const t = nowSec();
    setTrain((v) => {
      const out = { ...v };
      for (const c of required) if (!out[c.id]) out[c.id] = { at: t - 600, answer: c.answer, demo: true };
      return out;
    });
    // 与「演示：从已工作 90 分钟开始」相同：一段标明「演示预置」的 90 分钟，再从现在起正常计时
    let s = shift || { id: t, demo: true, segs: [{ start: t - 5400, end: t, demo: true }, ...(n === 4 ? [] : [{ start: t, end: null }])] };
    if (n === 4 && !s.pending) s = { ...s, pending: true, segs: s.segs.map((g) => (g.end == null ? { ...g, end: t } : g)) };
    setShift(s);
    window.history.replaceState(null, "", location.pathname + location.search + "#coffee" + (n ? "/" + n : ""));
  }, [args[0], n]);

  // 语音朗读：经本机后端调用火山引擎 豆包语音 Seed-TTS 3.0（不用浏览器自带的语音合成）；
  // 失败时文字仍在「读屏播报」里，旁边的指示写明原因
  function say(text) {
    if (!tts) return;
    speak(text, { lang: "zh" });
  }
  function announce(text, voice = false) {
    setLive((x) => ({ text, k: x.k + 1 }));
    if (voice) say(text);
    return text;
  }

  /* ---------- 上岗计时 ---------- */
  const gateText = () =>
    "完成两门必修课后即可上岗，还差：" + missing.map((c) => c.name).join("、") + "。";
  // at：说出口令的时刻（模型理解需要 1–3 秒，计时以说话那一刻为准，不多算也不少算）
  const lastEnd = () => Math.max(0, ...(shift?.segs || []).map((g) => g.end ?? g.start));
  const openStart = () => shift?.segs.find((g) => g.end == null)?.start ?? 0;
  function start(demo = false, voice, at) {
    if (!gateOK) {
      announce(gateText(), voice);
      return false;
    }
    if (shift) return announce(shift.pending ? "本班正在等待确认结算。" : running ? "已经在计时了。" : "当前已暂停，可以说「继续」。", voice);
    const t = Math.min(nowSec(), at ?? nowSec());
    setShift({
      id: t,
      demo,
      segs: demo ? [{ start: t - 5400, end: t, demo: true }, { start: t, end: null }] : [{ start: t, end: null }],
    });
    return announce(demo ? "已开始计时，含演示预置 90 分钟。" : "已开始计时。", voice);
  }
  function pause(voice, at) {
    if (!running) return announce(shift ? "当前没有在计时。" : "还没有开始上岗。", voice);
    const t = Math.max(openStart(), Math.min(nowSec(), at ?? nowSec()));
    setShift({ ...shift, segs: shift.segs.map((g) => (g.end == null ? { ...g, end: t } : g)) });
    return announce("已暂停，暂停期间不计工时。", voice);
  }
  function resume(voice, at) {
    if (!paused) return announce(running ? "已经在计时了。" : shift?.pending ? "本班正在等待确认结算，可以点「继续工作」。" : "还没有开始上岗。", voice);
    setShift({ ...shift, segs: [...shift.segs, { start: Math.max(lastEnd(), Math.min(nowSec(), at ?? nowSec())), end: null }] });
    return announce("已继续计时。", voice);
  }
  function end(voice, at) {
    if (!shift) return announce("还没有开始上岗。", voice);
    const t = running ? Math.max(openStart(), Math.min(nowSec(), at ?? nowSec())) : nowSec();
    const segs = shift.segs.map((g) => (g.end == null ? { ...g, end: t } : g));
    setShift({ ...shift, pending: true, segs });
    set(4);
    const sec = effective(segs, t);
    return announce("已停止计时。本班有效工时 " + spoken(sec) + "，计薪 " + yuan(sec) + " 元，请确认结束上岗。", voice);
  }
  function backToWork(voice, at) {
    if (!shift?.pending) return resume(voice, at);
    setShift({ ...shift, pending: false, segs: [...shift.segs, { start: Math.max(lastEnd(), Math.min(nowSec(), at ?? nowSec())), end: null }] });
    set(0);
    return announce("已继续计时。", voice);
  }
  function confirm(voice) {
    if (!shift?.pending) return announce(shift ? "请先说「结束上岗」。" : "当前没有待确认的结算。", voice);
    const sec = effective(shift.segs);
    setHist([{ ...shift, sec, endedAt: shift.segs[shift.segs.length - 1].end, settled: nowSec() }, ...hist].slice(0, 20));
    setShift(null);
    set(0);
    return announce("已结束上岗。本班有效工时 " + spoken(sec) + "，计薪 " + yuan(sec) + " 元。", voice);
  }
  function readTime(voice = true) {
    if (!shift) {
      const next = mine.find((a) => a.d >= today);
      return announce(
        "现在没有在上岗。" + (next ? "下一个班次：" + WEEK[next.d][0] + " " + range(SLOTS[next.s]) + "，" + stationName(next.st) + "。" : ""),
        voice,
      );
    }
    const sec = effective(shift.segs);
    return announce(
      (shift.pending ? "已停止计时，待确认结算。" : running ? "正在上岗。" : "已暂停。") + "本班有效工时 " + spoken(sec) + "，计薪 " + yuan(sec) + " 元。",
      voice,
    );
  }

  /* ---------- 排班 ---------- */
  function replan(mode = "重新排班", nextOver = over, focus = null) {
    const av = mergeAvail(nextOver);
    const next = schedule(av, mode === "从头重排" ? null : plan, { focus });
    const changes = diff(plan, next);
    const adjust = adjustSummary(plan, next, focus);
    const v = verify(next, av);
    setPlan({ ...next, at: nowSec(), changes, mode, adjust });
    const ch = changes.length
      ? "变化 " + changes.length + " 处：" + changes.slice(0, 2).map(describe).join("；") + (changes.length > 2 ? "等" : "") + "。"
      : "与上一版相比没有变化。";
    const fx = focus && adjust ? nameOf(focus) + " 本周 " + adjust.hoursBefore + " 小时 → " + adjust.hoursAfter + " 小时；" : "";
    const gx = adjust && adjust.gapsBefore != null && adjust.gapsBefore !== adjust.gapsAfter ? "缺口 " + adjust.gapsBefore + " → " + adjust.gapsAfter + " 个。" : "缺口 " + v.gaps.length + " 个。";
    return announce(
      "已排班：" + v.total + " 个班次" + (v.ok ? "全部在本人可用时段内" : "中有 " + (v.total - v.inside) + " 个不在可用时段内") + "，" + gx + fx + ch,
    );
  }
  function saveAvail(id, hours, max) {
    const nextOver = { ...over, [id]: { hours, max } };
    setOver(nextOver);
    return replan("重新排班", nextOver, id);
  }
  function resetAvail(id) {
    const nextOver = { ...over };
    delete nextOver[id];
    setOver(nextOver);
    return replan("重新排班", nextOver, id);
  }
  function resetAll() {
    setOver({});
    setPlan(freshPlan({}));
    announce("已恢复 20 位伙伴的默认可用时段，并按默认数据重新排班。");
  }

  /* ---------- 培训 ---------- */
  function checkIn(c, answer) {
    const t = nowSec();
    const next = { ...train, [c.id]: { at: t, answer } };
    setTrain(next);
    const left = required.filter((r) => !next[r.id]);
    announce(
      "已打卡：" + c.name + "。" + (left.length ? "还差必修：" + left.map((r) => r.name).join("、") + "。" : "两门必修课已完成，可以上岗了。"),
    );
  }

  /* ---------- 培训：口令回答小题（与培训页提交同一套判定） ---------- */
  function answerCourse(id, option, voice = true) {
    const c = COURSES.find((x) => x.id === id);
    if (!c || !option) return announce("要回答哪一门课的小题？例如「设备安全选第二个」。", voice);
    location.hash = "coffee/2/" + c.id;
    setQuizPick({ id: c.id, choice: option - 1, k: Date.now() });
    if (option - 1 !== c.answer) return announce("「" + c.name + "」选第 " + option + " 个：还差一点。" + c.hint + "再选一次就好。", voice);
    const t = nowSec();
    const nextTrain = { ...train, [c.id]: { at: t, answer: c.answer } };
    setTrain(nextTrain);
    const left = required.filter((r) => !nextTrain[r.id]);
    return announce(
      "回答正确，已打卡：" + c.name + "。" + (left.length ? "还差必修：" + left.map((r) => r.name).join("、") + "。" : "两门必修课已完成，可以上岗了。"),
      voice,
    );
  }

  /* ---------- 朗读当前页面（确定性拼出，内容和屏幕一致） ---------- */
  function readPage() {
    let t;
    if (n === 1 || n === 3) {
      t =
        "排班中心。" +
        check.total +
        " 个班次" +
        (check.ok ? "全部在本人可用时段内" : "中有 " + (check.total - check.inside) + " 个不在本人可用时段内") +
        "，缺口 " +
        check.gaps.length +
        " 个。我的本周排班 " +
        mine.length +
        " 个班次：" +
        (mine.map((a) => WEEK[a.d][0] + " " + range(SLOTS[a.s]) + " " + stationName(a.st)).join("，") || "暂无") +
        "。我的可用时段：" +
        WEEK.map(([w], d) => (avail[ME].hours[d].length ? w + " " + windowsText(avail[ME].hours[d]) : null))
          .filter(Boolean)
          .join("，") +
        "。";
    } else if (n === 2) {
      const c = COURSES.find((x) => x.id === args[0]) || COURSES.find((x) => !train[x.id]) || COURSES[0];
      t =
        "岗前培训：" +
        c.name +
        "，" +
        (c.required ? "必修" : "选修") +
        "，" +
        (train[c.id] ? "已打卡" : "待学习") +
        "。要点：" +
        c.points.map((p, i) => "第 " + (i + 1) + " 条，" + p).join("") +
        "小题：" +
        c.q +
        c.options.map((o, i) => "第 " + (i + 1) + " 个，" + o + "。").join("") +
        "可以说「" +
        c.name +
        "选第几个」来回答。";
    } else if (n === 5) {
      t = "语音操作与口令。可以说：" + COMMANDS.map((c) => c[1]).join("、") + "。也可以用自己的话说，例如「我想歇一会儿」「我周二下午两点到五点可以」。";
    } else {
      const sec = shift ? effective(shift.segs) : 0;
      const todays = mine.filter((a) => a.d === today);
      t =
        "上岗计时。" +
        (!shift ? "现在没有在上岗。" : shift.pending ? "已停止计时，待确认结算。" : running ? "正在上岗。" : "已暂停。") +
        (shift ? "本班有效工时 " + spoken(sec) + "，计薪 " + yuan(sec) + " 元。" : "") +
        "今天 " +
        WEEK[today][0] +
        "：" +
        (todays.length ? todays.map((a) => range(SLOTS[a.s]) + " " + stationName(a.st)).join("，") : "没有排班") +
        "。" +
        (gateOK ? "两门必修课已完成。" : gateText());
    }
    return announce(t, true);
  }

  /* ---------- 口令：完整口令本机直达；其他说法交给 SAIG 理解，失败时回到规则解析器 ---------- */
  function exec(action, it = {}, text = "", voice = true, at) {
    switch (action) {
      case "start":
        if (n !== 0) set(0);
        return start(false, voice, at);
      case "pause":
        return pause(voice, at);
      case "resume":
        return shift?.pending ? backToWork(voice, at) : resume(voice, at);
      case "end":
        return shift?.pending ? (set(4), announce("请确认本班结算，可以说「确认结束」。", voice)) : end(voice, at);
      case "confirm":
        return confirm(voice);
      case "schedule": {
        location.hash = "coffee/1/mine";
        const list = mine.map((a) => WEEK[a.d][0] + " " + range(SLOTS[a.s]) + " " + stationName(a.st)).join("，");
        return announce("已打开我的排班。本周 " + mine.length + " 个班次：" + (list || "暂无") + "。", voice);
      }
      case "training": {
        const c = COURSES.find((x) => x.id === it.course);
        if (c) {
          location.hash = "coffee/2/" + c.id;
          return announce("已打开岗前培训：" + c.name + "（" + (train[c.id] ? "已打卡" : "待学习") + "）。可以说「朗读页面」听要点。", voice);
        }
        set(2);
        return announce("已打开岗前培训。" + (gateOK ? "两门必修课已完成。" : gateText()), voice);
      }
      case "answer":
        return answerCourse(it.course, it.option, voice);
      case "read":
        return readTime(true);
      case "read_page":
        return readPage();
      case "large":
        setLarge(true);
        return announce("已切换到大字模式。", voice);
      case "normal":
        setLarge(false);
        return announce("已恢复标准字号。", voice);
      case "contrast": {
        const on = typeof it.on === "boolean" ? it.on : !hc;
        setHc(on);
        return announce(on === hc ? (on ? "高对比已经打开。" : "高对比已经关闭。") : on ? "已打开高对比。" : "已关闭高对比。", voice);
      }
      case "home":
        set(0);
        return announce("已回到上岗计时。", voice);
      case "help":
        set(5);
        return announce("可以说：" + COMMANDS.map((c) => c[1]).join("、") + "。也可以用自己的话说。", voice);
      case "availability":
        setAvailDraft({ text: it.availability || text, k: Date.now() });
        location.hash = "coffee/3/" + ME + "/mine";
        return announce("已打开「我的可用时段」，正在整理你说的时间；核对无误、点确认后才会重新排班。", voice);
      default:
        return announce("没有听懂「" + text + "」。" + (it.reply || "可以说「帮助」查看全部口令。"), voice);
    }
  }
  latest.current = exec;

  async function run(text, via = "text") {
    const voice = via !== "button";
    const direct = via === "button" || via === "chip" ? (ACTION_IDS.includes(text) ? text : canon(text)) : canon(text);
    if (direct) {
      if (via !== "button") setHeard({ text, action: direct, source: "direct" });
      return exec(direct, {}, text, voice);
    }
    const at = nowSec();
    const k = Date.now();
    setHeard({ text, pending: true, k });
    const context = {
      page: n === 1 || n === 3 ? "schedule" : n === 2 ? "training" : n === 4 ? "settle" : n === 5 ? "voice" : "work",
      status: !shift ? "idle" : shift.pending ? "pending" : running ? "running" : "paused",
      gateOK,
      missing: missing.map((c) => c.id),
      course: n === 2 ? args[0] || null : null,
      large,
      hc,
    };
    const r = await understand(text, context, talk.current.slice(-4));
    const it = r.intent;
    talk.current = [...talk.current, { role: "user", text }, { role: "assistant", action: it.action, reply: it.reply }].slice(-4);
    if (it.action !== "clarify") talk.current = [];
    setHeard((h) => (h?.k === k ? { text, action: it.action, reply: it.reply, source: r.source, model: r.model, ms: r.ms, error: r.error } : h));
    return latest.current(it.action, it, text, voice, at);
  }

  const Recognition = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);
  const voiceError = (e) =>
    e.error === "not-allowed" || e.error === "service-not-allowed"
      ? "麦克风权限未开启。"
      : e.error === "no-speech"
        ? "没有听到声音。"
        : e.error === "network"
          ? "语音识别需要联网，当前无法连接。"
          : e.error === "aborted"
            ? ""
            : "语音识别出错（" + e.error + "）。";
  // 听一句话：onText 收到识别结果（口令或可用时段的原话）
  function hear(onText, focusId) {
    setVoiceErr("");
    if (!Recognition) {
      const m = "这个浏览器不支持语音识别。请在「输入口令」里输入同样的话，效果相同。";
      setVoiceErr(m);
      announce(m);
      document.getElementById(focusId || (n === 5 ? "cf-cmd-dialog" : "cf-cmd-bar"))?.focus();
      return;
    }
    try {
      rec.current?.abort?.();
      const r = new Recognition();
      r.lang = "zh-CN";
      r.interimResults = false;
      r.maxAlternatives = 3;
      r.onstart = () => {
        setListening(true);
        announce("正在聆听，请说话。");
      };
      r.onend = () => setListening(false);
      r.onerror = (e) => {
        setListening(false);
        const m = voiceError(e);
        if (!m) return;
        setVoiceErr(m + "可以改用文字输入，效果相同。");
        announce(m + "可以改用文字输入。");
      };
      r.onresult = (e) => {
        const alts = Array.from(e.results[0] || []).map((a) => a.transcript);
        onText(alts.find((t) => canon(t)) || alts[0] || "");
      };
      rec.current = r;
      r.start();
    } catch (err) {
      const m = "无法启动语音识别。请改用文字输入。";
      setVoiceErr(m);
      announce(m);
    }
  }
  const listen = () => hear((t) => run(t, "voice"));
  useE(() => () => rec.current?.abort?.(), []);

  const view = VIEWS.includes(args[n === 3 ? 1 : 0]) ? args[n === 3 ? 1 : 0] : "grid";
  const ctx = {
    n,
    args,
    set,
    plan,
    avail,
    over,
    check,
    train,
    shift,
    hist,
    running,
    paused,
    gateOK,
    missing,
    today,
    mine,
    large,
    start,
    pause,
    resume,
    end,
    confirm,
    backToWork,
    readTime,
    replan,
    resetAll,
    saveAvail,
    resetAvail,
    checkIn,
    announce,
    run,
    listen,
    hear,
    listening,
    heard,
    voiceErr,
    Recognition,
    tts,
    setTts,
    availDraft,
    setAvailDraft,
    quizPick,
    answerCourse,
    readPage,
    hc,
  };
  const nav = [
    ["上岗计时", "coffee", TimerIcon, n === 0 || n === 4],
    ["排班中心", "coffee/1", CalendarDays, (n === 1 || n === 3) && view !== "pay"],
    ["岗前培训", "coffee/2", BookOpenCheck, n === 2],
    ["周结算（预估）", "coffee/1/pay", Wallet, n === 1 && view === "pay"],
  ];
  return (
    <main className={"cf" + (large ? " large cf-large" : "") + (hc ? " cf-hc" : "")} aria-label="机器人咖啡厅">
      <Title
        i={5}
        desc="按每位伙伴自己的可用时段排班，在家远程上岗；支持读屏、大字和语音口令。"
        extra={
          <>
            <B icon={Accessibility} aria-pressed={large} className={large ? "cf-on" : ""} onClick={() => run(large ? "normal" : "large", "button")}>
              大字模式
            </B>
            <B icon={Contrast} aria-pressed={hc} className={hc ? "cf-on" : ""} onClick={() => run("contrast", "button")}>
              高对比
            </B>
            <B className="primary" icon={Mic} onClick={() => set(5)}>
              语音操作
            </B>
          </>
        }
      />
      <div className="cf-bar">
        <nav aria-label="咖啡厅功能">
          {nav.map(([t, h, I, on]) => (
            <a key={t} href={"#" + h} aria-current={on ? "page" : undefined} className={on ? "on" : ""}>
              <I aria-hidden="true" />
              {t}
            </a>
          ))}
        </nav>
        <div className="cf-say">
          <button
            type="button"
            className={"cf-mic" + (listening ? " on" : "")}
            aria-label={listening ? "正在聆听" : "说口令"}
            title="说口令（语音识别）"
            onClick={listen}
          >
            {listening ? <Wave /> : <Mic aria-hidden="true" />}
          </button>
          <CommandBox id="cf-cmd-bar" run={run} busy={!!heard?.pending} hint="如：开始上岗，或「我想歇一会儿」" />
        </div>
      </div>
      <div className={"cf-live" + (heard?.pending ? " busy" : "")}>
        <Megaphone aria-hidden="true" />
        <span className="cf-live-k">读屏播报</span>
        <div role="status" aria-live="polite" aria-atomic="true" id="cf-live">
          <span key={live.k} className="cf-live-t">
            {live.text || "操作结果会在这里显示，并由读屏软件播报。"}
          </span>
        </div>
        {n !== 5 && <Heard heard={heard} />}
        {tts && <SpeechBadge className="cf-tts" />}
        <button type="button" className="link" onClick={() => readTime(true)}>
          <Volume2 aria-hidden="true" />
          朗读时长
        </button>
      </div>
      <div className="cf-main">
        {n === 1 || n === 3 ? (
          <ScheduleCenter ctx={ctx} view={view} />
        ) : n === 2 ? (
          <Training ctx={ctx} />
        ) : (
          <Workbench ctx={ctx} />
        )}
      </div>
      <p className="cf-fict">
        说明：20 位伙伴（员工 01–20）的编号、昵称、可用时段均为虚构示例，不对应任何真实的人；本页不收集真实员工信息，不涉及真实支付。
      </p>
      {/* 给核验脚本和导师审阅用：当前生效的可用时段、技能、上限与排班结果（只读数据，不执行） */}
      <script
        type="application/json"
        id="cf-json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            week: WEEK,
            slots: SLOTS,
            employees: EMPLOYEES.map((e) => ({ id: e.id, name: e.name, skills: e.skills, max: avail[e.id].max, hours: avail[e.id].hours })),
            assign: plan.assign,
            gaps: check.gaps,
          }).replace(/</g, "\\u003c"),
        }}
      />
      {n === 3 && <AvailDialog ctx={ctx} id={args[0]} back={"coffee/1/" + view} demo={args[2] === "demo"} />}
      {n === 4 && <SettleDialog ctx={ctx} />}
      {n === 5 && <VoiceDialog ctx={ctx} />}
    </main>
  );
}
