import React from "react";
import {
  Play,
  Pause,
  Square,
  Volume2,
  ShieldCheck,
  CheckCircle2,
  Circle,
  ChevronRight,
  CalendarDays,
  BookOpenCheck,
  ListOrdered,
  Lock,
  Receipt,
  Sparkles,
} from "lucide-react";
import { pic, B, Tag, Section, Note } from "../../ui.jsx";
import { COURSES, ME, EMPLOYEES, WEEK, SLOTS, RATE, stationName } from "./data.js";
import { effective, clock, spoken, yuan, exact, stamp, dateStamp, segSec, range } from "./logic.js";

/** 滚动数字：只有变化的那一位从上方滑入（纯 CSS，减少动态效果时直接显示） */
export function Roll({ text, className = "" }) {
  return (
    <span className={"cf-roll " + className}>
      {[...String(text)].map((ch, i) =>
        /\d/.test(ch) ? (
          <span className="cf-dg" key={i + "-" + ch}>
            {ch}
          </span>
        ) : (
          <span className="cf-sep" key={i}>
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

/** 进度环：本班进度（一个班次 2 小时），每秒平滑推进 */
export function Ring({ sec, state }) {
  const pct = Math.min(100, (sec / 7200) * 100);
  const full = sec >= 7200;
  return (
    <div className={"cf-ringbox " + state + (full ? " full" : "")}>
      <svg className="cf-ring" viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id="cf-ring-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5b8dff" />
            <stop offset="1" stopColor="#19b6d2" />
          </linearGradient>
        </defs>
        <circle className="bg" cx="50" cy="50" r="42" />
        <circle className="fg" cx="50" cy="50" r="42" pathLength="100" style={{ strokeDashoffset: 100 - pct }} />
      </svg>
      <div className="cf-ringtxt">
        <b>{Math.floor(pct)}%</b>
        <small>{full ? "已满一班" : "一班 2 小时"}</small>
      </div>
    </div>
  );
}

// 计时分段表：运行段 + 中间的暂停段（暂停不计入）
export function SegTable({ segs, caption = "本班计时分段（暂停时段不计入有效工时）" }) {
  const rows = [];
  segs.forEach((g, i) => {
    if (i > 0 && segs[i - 1].end != null && g.start > segs[i - 1].end)
      rows.push({ pause: true, start: segs[i - 1].end, end: g.start });
    rows.push({ ...g, no: i + 1 });
  });
  return (
    <div className="cf-scroll">
      <table className="cf-table cf-segtable">
        <caption className="cf-sr">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">段</th>
            <th scope="col">开始</th>
            <th scope="col">结束</th>
            <th scope="col">时长</th>
            <th scope="col">说明</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) =>
            r.pause ? (
              <tr key={"p" + i} className="cf-pause">
                <th scope="row">暂停</th>
                <td>{stamp(r.start)}</td>
                <td>{stamp(r.end)}</td>
                <td>{clock(r.end - r.start)}</td>
                <td>不计入</td>
              </tr>
            ) : (
              <tr key={i} className={r.end == null ? "cf-run" : r.demo ? "cf-demo-row" : ""}>
                <th scope="row">第 {r.no} 段</th>
                <td>{stamp(r.start)}</td>
                <td>{r.end == null ? "计时中" : stamp(r.end)}</td>
                <td>{clock(segSec(r))}</td>
                <td>{r.demo ? "演示预置" : r.end == null ? "进行中，计入" : "计入"}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}

export function Formula({ sec }) {
  return (
    <div className="cf-formula" aria-label="结算公式">
      <p>
        有效工时 = 各段时长之和（暂停不计）= <b>{clock(sec)}</b> = <b>{sec} 秒</b>
      </p>
      <p>
        计薪 = {sec} 秒 × {RATE} 元/小时 ÷ 3600 = {exact(sec)} 元 → 四舍五入到分 <strong>¥{yuan(sec)}</strong>
      </p>
    </div>
  );
}

export function Workbench({ ctx }) {
  const { shift, running, paused, gateOK, missing, train, today, mine, set, start, pause, resume, end, backToWork, readTime, hist } = ctx;
  const me = EMPLOYEES.find((e) => e.id === ME);
  const segs = shift?.segs || [];
  const sec = effective(segs);
  const todays = mine.filter((a) => a.d === today);
  const status = !shift ? "未上岗" : shift.pending ? "待确认结算" : running ? "正在上岗" : "已暂停";
  const state = !shift ? "idle" : shift.pending ? "pending" : running ? "running" : "paused";
  const last = hist[0];
  const total = hist.reduce((t, h) => t + h.sec, 0);
  return (
    <div className="cf-work">
      <section className="panel timer cf-timer" aria-labelledby="cf-timer-h">
        <div className="tcontent">
          <div className="cf-who">
            <h2 id="cf-timer-h">上岗计时</h2>
            <span className="muted">
              员工 {ME} · {me.name}（虚构演示账号）
            </span>
            <span className={"cf-state " + state}>
              <Tag green={running}>{status}</Tag>
            </span>
          </div>
          <p className="cf-today">
            今天 {WEEK[today][0]} {WEEK[today][1]}：
            {todays.length ? todays.map((a) => range(SLOTS[a.s]) + " " + stationName(a.st)).join("，") : "今天没有排班"}
          </p>
          <div className="cf-clockrow">
            <div className={"digits cf-digits " + state} role="timer" aria-label={"本班有效工时 " + spoken(sec)}>
              <Roll text={clock(sec)} />
            </div>
            <Ring sec={sec} state={state} />
          </div>
          <p>
            本班计薪{" "}
            <strong>
              ¥<Roll text={yuan(sec)} />
            </strong>
            <em /> 时薪 {RATE} 元
          </p>
          <div className="op">
            {!shift ? (
              <B
                className={"primary" + (gateOK ? "" : " cf-locked")}
                icon={gateOK ? Play : Lock}
                aria-disabled={!gateOK}
                aria-describedby={gateOK ? undefined : "cf-gate-msg"}
                onClick={() => start(false)}
              >
                开始上岗
              </B>
            ) : shift.pending ? (
              <>
                <B className="primary" icon={Receipt} onClick={() => set(4)}>
                  查看结算
                </B>
                <B icon={Play} onClick={() => backToWork()}>
                  继续工作
                </B>
              </>
            ) : (
              <>
                {running ? (
                  <B icon={Pause} onClick={() => pause()}>
                    暂停
                  </B>
                ) : (
                  <B icon={Play} onClick={() => resume()}>
                    继续
                  </B>
                )}
                <B className="primary" icon={Square} onClick={() => end()}>
                  结束上岗
                </B>
              </>
            )}
            <B icon={Volume2} onClick={() => readTime(true)}>
              朗读时长
            </B>
          </div>
          {!shift && (
            <button
              type="button"
              className={"link cf-demo" + (gateOK ? "" : " cf-locked")}
              aria-disabled={!gateOK}
              onClick={() => start(true)}
            >
              <Sparkles aria-hidden="true" />
              演示：从已工作 90 分钟开始
            </button>
          )}
          {!gateOK && !shift && (
            <p id="cf-gate-msg" className="cf-gatemsg">
              完成两门必修课后即可上岗，还差：{missing.map((c) => c.name).join("、")}。
              <a className="link" href={"#coffee/2/" + missing[0].id}>
                去培训
                <ChevronRight aria-hidden="true" />
              </a>
            </p>
          )}
        </div>
        {pic("coffee")}
      </section>

      <section className="panel train cf-gate" aria-labelledby="cf-gate-h">
        <Section
          icon={BookOpenCheck}
          action={
            <a className="link" href="#coffee/2">
              去培训
              <ChevronRight aria-hidden="true" />
            </a>
          }
        >
          <span id="cf-gate-h">岗前培训 · 上岗条件</span>
        </Section>
        {COURSES.map((c) => {
          const r = train[c.id];
          return (
            <button key={c.id} type="button" onClick={() => (location.hash = "coffee/2/" + c.id)}>
              {r ? <CheckCircle2 className="good" aria-hidden="true" /> : <Circle aria-hidden="true" />}
              <b>{c.name}</b>
              <small>
                <span className="cf-nowrap">
                  {c.required ? "必修" : "选修"} · {r ? "已打卡" : "待学习"}
                </span>
                {r && (
                  <span className="cf-gatetime">
                    {dateStamp(r.at)}
                    {r.demo ? " · 演示预置" : ""}
                  </span>
                )}
              </small>
            </button>
          );
        })}
        <Note icon={ShieldCheck}>
          {gateOK ? "两门必修课已完成，可以上岗。" : "完成两门必修课后即可上岗。还差：" + missing.map((c) => c.name).join("、") + "。"}
        </Note>
      </section>

      <section className="panel cf-segs" aria-labelledby="cf-seg-h">
        <Section icon={ListOrdered} action={shift ? <Tag>{status}</Tag> : null}>
          <span id="cf-seg-h">{shift ? "本班计时记录" : last ? "上一班结算" : "本班计时记录"}</span>
        </Section>
        {shift || last ? (
          <>
            <SegTable segs={(shift || last).segs} />
            <Formula sec={shift ? sec : last.sec} />
          </>
        ) : (
          <p className="cf-empty">还没有开始上岗。完成两门必修课后点「开始上岗」，每一段开始、暂停、继续的时间都会记在这里，刷新或换页也不会丢。</p>
        )}
        <p className="cf-histline">
          本机已结算 {hist.length} 班
          {hist.length ? "，合计有效工时 " + clock(total) + "，计薪 ¥" + yuan(total) : ""}
          {hist.some((h) => h.demo) ? "（含演示预置）" : ""}。计时以时间戳保存在本机浏览器，示例不涉及真实支付。
        </p>
      </section>

      <section className="panel cf-myweek" aria-labelledby="cf-myweek-h">
        <Section
          icon={CalendarDays}
          action={
            <a className="link" href="#coffee/1/mine">
              查看排班
              <ChevronRight aria-hidden="true" />
            </a>
          }
        >
          <span id="cf-myweek-h">我的本周排班</span>
        </Section>
        <ul className="cf-shifts">
          {mine.map((a) => (
            <li key={a.d + "-" + a.s} className={a.d === today ? "cf-now" : ""}>
              <b>
                {WEEK[a.d][0]} {WEEK[a.d][1]}
              </b>
              <span className="cf-shifttxt">
                <span className="cf-nowrap">{range(SLOTS[a.s])} ·</span> <span className="cf-nowrap">{stationName(a.st)}</span>
              </span>
              <Tag green={a.d === today}>{a.d < today ? "已过" : a.d === today ? "今天" : "待上岗"}</Tag>
            </li>
          ))}
          {!mine.length && <li>本周暂无排班。</li>}
        </ul>
        <Note icon={CalendarDays}>排班按你自己填写的可用时段自动生成；时段有变化，可在排班中心修改后重新排班。</Note>
      </section>
    </div>
  );
}
