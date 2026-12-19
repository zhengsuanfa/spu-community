import React, { useState as useS, useEffect as useE, useRef } from "react";
import { BookOpenCheck, ShieldCheck, CheckCircle2, Circle, ChevronRight, ArrowLeft, Check, Play, MessageCircleQuestion, Send } from "lucide-react";
import { B, Tag, Section, Note, Stripe } from "../../ui.jsx";
import { AiBadge, Thinking, StreamText } from "../../ai-ui.jsx";
import { COURSES } from "./data.js";
import { dateStamp } from "./logic.js";
import { askTraining } from "./ai.js";

/* 培训答疑：SAIG 只依据培训材料回答（流式）；模型不可用时检索本机要点 */
function AskBox({ course, announce }) {
  const [q, setQ] = useS("");
  const [a, setA] = useS(null);
  const ctrl = useRef(null);
  useE(() => () => ctrl.current?.abort(), []);
  useE(() => setA(null), [course.id]);
  async function ask(e) {
    e.preventDefault();
    const question = q.trim();
    if (!question || a?.streaming) return;
    ctrl.current?.abort();
    const c = (ctrl.current = new AbortController());
    setA({ question, text: "", streaming: true });
    try {
      const r = await askTraining(course.id, question, (text) => setA({ question, text, streaming: true }), c.signal);
      setA({ question, ...r, streaming: false });
      announce("答疑：" + r.text, true);
    } catch {
      setA(null);
    }
  }
  return (
    <div className="cf-ask">
      <form onSubmit={ask} className="cf-askrow">
        <label htmlFor="cf-ask-q">
          <MessageCircleQuestion aria-hidden="true" />
          有疑问？问 SAIG
        </label>
        <input id="cf-ask-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="例如：机器人突然发出怪声怎么办？" maxLength={100} autoComplete="off" />
        <B type="submit" icon={Send} disabled={a?.streaming}>
          提问
        </B>
      </form>
      {a && (
        <div className="cf-answer" aria-live="polite" aria-busy={a.streaming || undefined}>
          <div className="cf-answerhead">
            <q>{a.question}</q>
            {a.streaming ? <AiBadge source="pending" label="SAIG 正在查培训材料" /> : <AiBadge source={a.source} model={a.model} ms={a.ms} error={a.error} label={a.source === "rule" ? "本机检索要点" : undefined} />}
          </div>
          {a.streaming && !a.text ? <Thinking compact label="只依据本页培训材料作答…" /> : <StreamText text={a.text} streaming={a.streaming} as="p" />}
        </div>
      )}
      <small className="cf-askhint">只依据培训材料回答，材料里没有的会如实说明；你的问题会发给 SAIG 模型处理。</small>
    </div>
  );
}

export function Training({ ctx }) {
  const { args, train, checkIn, gateOK, missing, set, announce, shift, quizPick } = ctx;
  const idx = Math.max(
    0,
    COURSES.findIndex((x) => x.id === args[0]),
  );
  const [pin, setPin] = useS(null);
  useE(() => setPin(null), [args[0]]);
  const c = args[0] ? COURSES[idx] : COURSES.find((x) => x.id === pin) || COURSES.find((x) => !train[x.id]) || COURSES[0];
  const i = COURSES.indexOf(c);
  const rec = train[c.id];
  const [choice, setChoice] = useS(rec ? rec.answer : null);
  const [fb, setFb] = useS("");
  useE(() => {
    setChoice(train[c.id] ? train[c.id].answer : null);
    setFb("");
  }, [c.id]);
  // 用口令回答（「设备安全选第二个」）时，把选择同步到这里，结果与点「提交并打卡」相同
  useE(() => {
    if (!quizPick || quizPick.id !== c.id) return;
    setChoice(quizPick.choice);
    setFb(quizPick.choice === c.answer ? "回答正确，已打卡。" : "还差一点。" + c.hint + "再选一次就好。");
    if (quizPick.choice === c.answer) setPin(c.id);
  }, [quizPick?.k, c.id]);
  const done = COURSES.filter((x) => x.required && train[x.id]).length;
  const next = COURSES.find((x) => x.id !== c.id && !train[x.id]);
  function submit(e) {
    e.preventDefault();
    if (choice === null) {
      setFb("请先选择一个答案。");
      announce("请先选择一个答案。");
      return;
    }
    if (choice !== c.answer) {
      const t = "还差一点。" + c.hint + "再选一次就好。";
      setFb(t);
      announce(t);
      return;
    }
    setFb("回答正确，已打卡。");
    setPin(c.id); // 停在这门课上，方便看到打卡结果
    checkIn(c, choice);
  }
  return (
    <div className="work cf-trainwrap">
      <section className="panel result cf-courses" aria-labelledby="cf-courses-h">
        <Section icon={BookOpenCheck}>
          <span id="cf-courses-h">岗前培训</span>
        </Section>
        <div className={"cf-gatecard" + (gateOK ? " ok" : "")}>
          <b>
            上岗条件：必修 {done} / 2
          </b>
          <span className="cf-prog" aria-hidden="true">
            <i style={{ width: (done / 2) * 100 + "%" }} />
          </span>
          <span>{gateOK ? "两门必修课已完成，可以上岗。" : "完成两门必修课后即可上岗。还差：" + missing.map((x) => x.name).join("、") + "。"}</span>
        </div>
        <ul className="cf-courselist">
          {COURSES.map((x, j) => {
            const r = train[x.id];
            return (
              <li key={x.id}>
                <a href={"#coffee/2/" + x.id} aria-current={x.id === c.id ? "page" : undefined} className={x.id === c.id ? "on" : ""}>
                  {r ? <CheckCircle2 className="good cf-stamp" aria-hidden="true" key={"ok" + r.at} /> : <Circle aria-hidden="true" />}
                  <span>
                    <b>
                      第 {j + 1} 课 {x.name}
                    </b>
                    <small>
                      {x.required ? "必修" : "选修"} · {r ? "已打卡 " + dateStamp(r.at) + (r.demo ? "（演示预置）" : "") : "待学习"}
                    </small>
                  </span>
                  <ChevronRight aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
        <Note icon={ShieldCheck}>每门课读完要点后答 1 道小题，答对即打卡，记录日期和时间。答错可以再选，不扣分。</Note>
        <B icon={gateOK && !shift ? Play : ArrowLeft} className="full" onClick={() => set(0)}>
          {gateOK && !shift ? "去上岗计时" : "返回上岗计时"}
        </B>
      </section>
      <section className="panel result lesson cf-lesson" aria-labelledby="cf-lesson-h">
        <Stripe id={c.id === "etiquette" ? "tt-bubble" : c.id === "remote" ? "ic-laptop" : "coffee"} title={c.name} sub={c.sub}>
          <span className="mini">
            第 0{i + 1} 课 / {c.required ? "必修" : "选修"}
          </span>
        </Stripe>
        <h3 id="cf-lesson-h">
          {c.name} · 要点
          {rec && (
            <span className="cf-stampin" key={"t" + rec.at}>
              <Tag green>已打卡 {dateStamp(rec.at)}</Tag>
            </span>
          )}
        </h3>
        <ol className="cf-points">
          {c.points.map((p, j) => (
            <li key={c.id + j} style={{ "--i": j }}>
              {p}
            </li>
          ))}
        </ol>
        <form onSubmit={submit} className="cf-quizform">
          <fieldset className="cf-quiz">
            <legend>小题：{c.q}</legend>
            {c.options.map((o, j) => (
              <label key={o} className={choice === j ? "on" : ""}>
                <input type="radio" name={"cf-q-" + c.id} checked={choice === j} onChange={() => setChoice(j)} />
                {o}
              </label>
            ))}
          </fieldset>
          <div className="tail">
            <p className={"cf-fb" + (fb.startsWith("回答正确") ? " good" : "")} key={fb}>{fb || (rec ? "已打卡，可以再答一次复习。" : "选好答案后点「提交并打卡」。")}</p>
            {rec && next ? (
              <B onClick={() => (location.hash = "coffee/2/" + next.id)}>下一课：{next.name}</B>
            ) : null}
            <B type="submit" className="primary" icon={Check}>
              提交并打卡
            </B>
          </div>
        </form>
        <AskBox course={c} announce={announce} />
      </section>
    </div>
  );
}
