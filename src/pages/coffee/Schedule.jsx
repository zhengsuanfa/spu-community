import React, { useState as useS, useEffect as useE, useMemo, useRef } from "react";
import { ShieldCheck, AlertTriangle, RefreshCw, RotateCcw, Table2, Users, CalendarDays, ListChecks, Wallet, PenLine, Check, X, Sparkles, Mic, MessageSquareText, Wand2, ArrowRight, ArrowLeftRight } from "lucide-react";
import { B, Tag, Section, Note, Dialog, useStored } from "../../ui.jsx";
import { AiBadge, Thinking, StreamText } from "../../ai-ui.jsx";
import { WEEK, SLOTS, HOURS, STATIONS, DEMAND, EMPLOYEES, ME, RATE, DAY_MAX, stationName } from "./data.js";
import { range, windowsText, toWindows, dateStamp, describe, gapWhy, CHECKS, hm, slotHours, nameOf, defaultAvail } from "./logic.js";
import { planFacts, ruleSummary, applyAvail, availReadback } from "./assist.js";
import { explainPlan, parseAvailability } from "./ai.js";
import { Wave } from "./Dialogs.jsx";

const short = (hours) => toWindows(hours).map(([a, b]) => a + "–" + b).join("、");
const empById = Object.fromEntries(EMPLOYEES.map((e) => [e.id, e]));
const TABS = [
  ["grid", "周排班总表", Table2],
  ["staff", "员工与可用时段", Users],
  ["mine", "我的排班", CalendarDays],
  ["audit", "逐人核验", ListChecks],
  ["pay", "周结算（预估）", Wallet],
];

export function ScheduleCenter({ ctx, view }) {
  const { check, plan, replan, resetAll } = ctx;
  const changes = plan.changes || [];
  return (
    <>
      <section className={"panel cf-verify" + (check.ok ? "" : " bad")} aria-labelledby="cf-verify-h">
        <div className="cf-badge" aria-hidden="true" key={"b" + plan.at}>
          {check.ok ? <ShieldCheck /> : <AlertTriangle />}
        </div>
        <div className="cf-vtext">
          <h2 id="cf-verify-h">
            排班满足每人时段：
            {check.ok
              ? check.total + " 个班次全部在本人可用时段内 ✓"
              : check.total + " 个班次中有 " + (check.total - check.inside) + " 个不在本人可用时段内，请点「重新排班」"}
          </h2>
          <p>
            需求 {check.need} 个岗位 · 已排 {check.covered} · 缺口 {check.gaps.length} · 20 位伙伴（虚构）· {plan.mode} {dateStamp(plan.at)}
          </p>
          <ul className="cf-checks" aria-label="硬约束核验" key={"c" + plan.at}>
            {CHECKS.map(([k, t], i) => (
              <li key={k} className={check.count[k] ? "bad" : ""} style={{ "--i": i }}>
                {check.count[k] ? <X aria-hidden="true" /> : <Check aria-hidden="true" />}
                {t}
                {check.count[k] ? "：" + check.count[k] + " 处不符" : ""}
              </li>
            ))}
          </ul>
          {plan.mode !== "首次排班" && (
            <p className="cf-changes">
              {changes.length
                ? "本次变化 " + changes.length + " 处：" + changes.slice(0, 3).map(describe).join("；") + (changes.length > 3 ? "……（详见周排班总表）" : "")
                : "本次" + plan.mode + "：与上一版相比没有变化。"}
            </p>
          )}
        </div>
        <div className="cf-vops">
          <B className="primary" icon={RefreshCw} onClick={() => replan("重新排班")}>
            重新排班
          </B>
          <B icon={RotateCcw} onClick={() => replan("从头重排")}>
            从头重排
          </B>
          <button type="button" className="link" onClick={resetAll}>
            恢复默认数据
          </button>
        </div>
      </section>
      {plan.adjust && plan.mode !== "首次排班" && <AdjustPanel adjust={plan.adjust} at={plan.at} mode={plan.mode} />}
      <PlanNote ctx={ctx} />
      <nav className="cf-tabs" aria-label="排班视图">
        {TABS.map(([k, t, I]) => (
          <a key={k} href={"#coffee/1/" + k} aria-current={view === k ? "page" : undefined} className={view === k ? "on" : ""}>
            <I aria-hidden="true" />
            {t}
          </a>
        ))}
      </nav>
      {view === "staff" ? (
        <StaffView ctx={ctx} />
      ) : view === "mine" ? (
        <MineView ctx={ctx} />
      ) : view === "audit" ? (
        <AuditView ctx={ctx} />
      ) : view === "pay" ? (
        <PayView ctx={ctx} />
      ) : (
        <GridView ctx={ctx} />
      )}
    </>
  );
}

/* ---------- 本次调整：调整前 → 调整后（缺口、改了时段的伙伴的时数、谁的班次变了） ---------- */
const slotText = (a) => WEEK[a.d][0] + " " + range(SLOTS[a.s]) + " " + (STATIONS.find((x) => x.id === a.st)?.short || "");
function AdjustPanel({ adjust, at, mode }) {
  const { focus, gapsBefore, gapsAfter, hoursBefore, hoursAfter, people } = adjust;
  const dg = gapsBefore == null ? 0 : gapsAfter - gapsBefore;
  const [all, setAll] = useS(false);
  const shown = all ? people : people.slice(0, 6);
  return (
    <section className="panel cf-adjust" aria-labelledby="cf-adjust-h" key={"adj" + at}>
      <h3 id="cf-adjust-h">
        <ArrowLeftRight aria-hidden="true" />
        本次调整
        <small>{mode} · 调整前 → 调整后</small>
      </h3>
      <dl className="cf-adjstats">
        <div className={"cf-adjstat" + (dg < 0 ? " good" : dg > 0 ? " warn" : "")} style={{ "--i": 0 }}>
          <dt>缺口</dt>
          <dd>
            <s>{gapsBefore ?? "—"}</s>
            <ArrowRight aria-label="变为" />
            <b>{gapsAfter}</b> 个<em>{dg < 0 ? "减少 " + -dg + " 个" : dg > 0 ? "增加 " + dg + " 个" : "没有增加"}</em>
          </dd>
        </div>
        {focus && (
          <div className="cf-adjstat me" style={{ "--i": 1 }}>
            <dt>{nameOf(focus)} 本周时数</dt>
            <dd>
              <s>{hoursBefore}</s>
              <ArrowRight aria-label="变为" />
              <b>{hoursAfter}</b> 小时<em>都在新时段内</em>
            </dd>
          </div>
        )}
        <div className="cf-adjstat" style={{ "--i": 2 }}>
          <dt>班次有变化的伙伴</dt>
          <dd>
            <b>{people.length}</b> 位<em>其他人的班次保持不变</em>
          </dd>
        </div>
      </dl>
      {people.length > 0 && (
        <ul className="cf-adjpeople" aria-label="班次有变化的伙伴">
          {shown.map((x, i) => (
            <li key={x.id} className={x.id === focus ? "me" : ""} style={{ "--i": i }}>
              <span className="cf-adjwho">
                {nameOf(x.id)}
                <small>
                  {x.before} → {x.after} 小时
                </small>
              </span>
              <span className="cf-adjmoves">
                {x.got.map((a) => (
                  <span className="got" key={"g" + slotText(a)}>
                    接过 {slotText(a)}
                  </span>
                ))}
                {x.lost.map((a) => (
                  <span className="lost" key={"l" + slotText(a)}>
                    交出 {slotText(a)}
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {people.length > 6 && (
        <button type="button" className="link cf-adjmore" onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? "收起" : "展开其余 " + (people.length - 6) + " 位"}
        </button>
      )}
    </section>
  );
}

/* ---------- 排班说明：SAIG 把确定性排班结果讲成一段平实的话（事实由服务端重算，数字逐个核对） ---------- */
const sigOf = (assign) => assign.map((a) => a.d + "" + a.s + a.st[0] + a.id).join("");
function PlanNote({ ctx }) {
  const { plan, over, avail, n } = ctx;
  const sig = useMemo(() => sigOf(plan.assign) + "|" + (plan.changes || []).length, [plan]);
  const facts = useMemo(() => planFacts(plan, avail), [plan, avail]);
  const [cache, setCache] = useStored("coffee-explain", {});
  const [run, setRun] = useS({ sig: null, text: "", streaming: false });
  const [fb, setFb] = useS(null); // 本次失败时的降级摘要（不写入缓存，下次进来会再试）
  const [again, setAgain] = useS(0);
  const done = cache[sig];
  useE(() => {
    if (n !== 1 || done) return;
    setFb(null);
    const ctrl = new AbortController();
    let retry;
    const go = () => {
      setRun({ sig, text: "", streaming: true });
      explainPlan(
        { assign: plan.assign, over, changes: plan.changes || [], mode: plan.mode },
        (text) => setRun({ sig, text, streaming: true }),
        ctrl.signal,
      )
        .then((r) => {
          const verified = r.data?.verified !== false;
          const entry = verified
            ? { text: r.text, source: "ai", model: r.model, ms: r.ms, checked: true }
            : { text: ruleSummary(facts), source: "rule", error: { friendly: "模型说明里的数字（" + (r.data?.bad || []).join("、") + "）与排班结果对不上，已改用本机摘要" } };
          setCache((c) => Object.fromEntries([...Object.entries(c).slice(-5), [sig, entry]]));
          setRun({ sig: null, text: "", streaming: false });
        })
        .catch((e) => {
          if (ctrl.signal.aborted) return;
          if (e?.code === "aborted") {
            retry = setTimeout(go, 1500); // 让路给伙伴主动发起的调用，稍后重新生成
            return;
          }
          setRun({ sig: null, text: "", streaming: false });
          setFb({ text: ruleSummary(facts), error: e });
        });
    };
    const t = setTimeout(go, 1000); // 停留 1 秒再生成，快速切换视图时不浪费调用
    return () => {
      clearTimeout(t);
      clearTimeout(retry);
      ctrl.abort();
    };
  }, [sig, n, !!done, again]);
  const streaming = run.streaming && run.sig === sig;
  const shown = done || (streaming ? null : fb ? { text: fb.text, source: "rule", error: fb.error } : null);
  const regen = () => {
    setCache((c) => {
      const x = { ...c };
      delete x[sig];
      return x;
    });
    setFb(null);
    setAgain((v) => v + 1);
  };
  return (
    <section className={"panel cf-note" + (streaming ? " streaming" : "") + (shown?.source === "ai" ? " ai" : "")} aria-labelledby="cf-note-h">
      <div className="cf-note-ic" aria-hidden="true">
        <Sparkles />
      </div>
      <div className="cf-note-b">
        <h3 id="cf-note-h">
          排班说明
          {streaming ? (
            <AiBadge source="pending" label="SAIG 正在解读这版排班" />
          ) : shown ? (
            <AiBadge source={shown.source} model={shown.model} ms={shown.ms} error={shown.error} label={shown.source === "rule" ? "本机摘要" : undefined} />
          ) : null}
          {shown?.checked && (
            <span className="cf-checked">
              <Check aria-hidden="true" />
              数字已与排班结果逐个核对
            </span>
          )}
        </h3>
        <div className="cf-note-t" aria-live="polite" aria-busy={streaming || undefined}>
          {streaming && !run.text ? (
            <Thinking compact label="SAIG 正在阅读排班结果…" />
          ) : streaming ? (
            <StreamText text={run.text} streaming />
          ) : shown ? (
            <p key={sig}>{shown.text}</p>
          ) : (
            <p className="muted">排班由确定性算法完成；SAIG 只把结果讲清楚，不分配班次。</p>
          )}
        </div>
      </div>
      <button type="button" className="link cf-regen" onClick={regen} disabled={streaming}>
        <RefreshCw aria-hidden="true" />
        重新生成
      </button>
    </section>
  );
}

const edit = (id, from) => (location.hash = "coffee/3/" + id + "/" + from);

function GridView({ ctx }) {
  const { plan, check, avail, today } = ctx;
  const at = {};
  for (const a of plan.assign) (at[a.d + "|" + a.s + "|" + a.st] = at[a.d + "|" + a.s + "|" + a.st] || []).push(a.id);
  const changed = new Set((plan.changes || []).flatMap((c) => c.in.map((id) => c.d + "|" + c.s + "|" + c.st + "|" + id)));
  return (
    <section className="panel cf-gridp" aria-labelledby="cf-grid-h">
      <Section
        icon={Table2}
        action={
          <div className="cf-legend" aria-hidden="true">
            <span className="cf-chip me">07 我</span>
            <span className="cf-chip new">新排入</span>
            <span className="cf-chip gap">缺口</span>
          </div>
        }
      >
        <span id="cf-grid-h">周排班总表 · 2026 年 12 月 14 日—20 日</span>
      </Section>
      <p className="cf-sub">营业 10:00–18:00，每 2 小时一个班次；每格列出三个岗位各排了谁。点名字可查看并修改这位伙伴的可用时段。</p>
      <div className="cf-scroll">
        <table className="cf-grid">
          <caption className="cf-sr">周排班总表：行是时段，列是星期，格内按岗位列出伙伴编号和昵称，缺口单独标出</caption>
          <thead>
            <tr>
              <th scope="col">时段</th>
              {WEEK.map(([w, d], i) => (
                <th scope="col" key={w} className={i === today ? "cf-tcol" : ""}>
                  {w}
                  <small>
                    {d}
                    {i === today ? " 今天" : ""}
                  </small>
                </th>
              ))}
            </tr>
          </thead>
          <tbody key={plan.at} className="cf-fill">
            {SLOTS.map((sl, s) => (
              <tr key={s}>
                <th scope="row">{range(sl)}</th>
                {WEEK.map(([w], d) => (
                  <td key={d} className={d === today ? "cf-tcol" : ""} style={{ "--k": s * 7 + d }}>
                    {STATIONS.map((st, k) => {
                      const need = DEMAND[d][s][k];
                      if (!need) return null;
                      const ids = at[d + "|" + s + "|" + st.id] || [];
                      return (
                        <div className="cf-st" key={st.id}>
                          <span className={"cf-stn " + st.id}>{st.short}</span>
                          {ids.map((id) => (
                            <button
                              type="button"
                              key={id}
                              className={"cf-chip" + (id === ME ? " me" : "") + (changed.has(d + "|" + s + "|" + st.id + "|" + id) ? " new" : "")}
                              data-shift={d + "|" + s + "|" + st.id + "|" + id}
                              aria-label={`${w} ${range(sl)} ${st.name}：员工 ${id} ${empById[id].name}，查看可用时段`}
                              onClick={() => edit(id, "grid")}
                            >
                              {id} {empById[id].name}
                            </button>
                          ))}
                          {need > ids.length && <span className="cf-chip gap">缺 {need - ids.length}</span>}
                        </div>
                      );
                    })}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="cf-gaps" aria-labelledby="cf-gaps-h">
        <h3 id="cf-gaps-h">
          缺口 {check.gaps.length} 个{check.gaps.length ? "（如实列出，不会为了排满而突破任何人的可用时段）" : "：全部岗位都已排满"}
        </h3>
        {check.gaps.map((g) => (
          <div key={g.d + "-" + g.s + "-" + g.st} className="cf-gap">
            <b>
              {WEEK[g.d][0]} {range(SLOTS[g.s])} {stationName(g.st)} 缺 {g.short} 人
            </b>
            <ul>
              {gapWhy(plan, avail, g).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function StaffView({ ctx }) {
  const { avail, check, over = {} } = ctx;
  return (
    <section className="panel cf-staffp" aria-labelledby="cf-staff-h">
      <Section icon={Users} action={<Tag>全部为虚构设定</Tag>}>
        <span id="cf-staff-h">员工与可用时段（20 位伙伴）</span>
      </Section>
      <p className="cf-sub">可用时段、每周上限由伙伴本人填写；界面偏好只用于调整界面，不记录任何身体状况。修改后点「保存并重新排班」。</p>
      <div className="cf-scroll">
        <table className="cf-table cf-staff">
          <caption className="cf-sr">20 位虚构伙伴的岗位、界面偏好、可用时段和本周已排时数</caption>
          <thead>
            <tr>
              <th scope="col">员工</th>
              <th scope="col">会的岗位</th>
              <th scope="col">界面偏好</th>
              <th scope="col">可用时段（点）</th>
              <th scope="col">已排 / 上限</th>
              <th scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            {EMPLOYEES.map((e) => {
              const r = check.per[e.id];
              return (
                <tr key={e.id} className={e.id === ME ? "me" : ""}>
                  <th scope="row">
                    员工 {e.id} {e.name}
                    {e.id === ME && <small>（我）</small>}
                    {over[e.id] && <small className="cf-edited">已修改</small>}
                  </th>
                  <td>{e.skills.map(stationName).join("、")}</td>
                  <td>{e.pref.join("、")}</td>
                  <td className="cf-avail">
                    {WEEK.map(([w], d) =>
                      avail[e.id].hours[d].length ? (
                        <span key={d}>
                          {w} {short(avail[e.id].hours[d])}
                        </span>
                      ) : null,
                    )}
                  </td>
                  <td>
                    {r.hours} / {avail[e.id].max} 小时
                  </td>
                  <td>
                    <button type="button" className="link" onClick={() => edit(e.id, "staff")} aria-label={"编辑员工 " + e.id + " " + e.name + " 的可用时段"}>
                      <PenLine aria-hidden="true" />
                      编辑
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MineView({ ctx }) {
  const { avail, mine, today, check } = ctx;
  const me = empById[ME];
  const r = check.per[ME];
  return (
    <section className="panel cf-minep" aria-labelledby="cf-mine-h">
      <Section
        icon={CalendarDays}
        action={
          <B icon={PenLine} onClick={() => edit(ME, "mine")}>
            修改我的可用时段
          </B>
        }
      >
        <span id="cf-mine-h">
          我的排班 · 员工 {ME} {me.name}
        </span>
      </Section>
      <p className="cf-sub">
        本周 {mine.length} 个班次，共 {r.hours} 小时（本人上限 {avail[ME].max} 小时）。浅蓝色是我填写的可用时段，深蓝色是排到的班次——每个班次都落在浅蓝色里面。
      </p>
      <div className="cf-cal" aria-hidden="true">
        <i style={{ gridColumn: 1, gridRow: 1 }} />
        {WEEK.map(([w, d], i) => (
          <b key={w} className={i === today ? "cf-now" : ""} style={{ gridColumn: i + 2, gridRow: 1 }}>
            {w}
            <small>{d}</small>
          </b>
        ))}
        {HOURS.map((h, j) => (
          <i key={h} style={{ gridColumn: 1, gridRow: j + 2 }}>
            {hm(h)}
          </i>
        ))}
        {WEEK.map((_, d) =>
          HOURS.map((h, j) => (
            <span
              key={d + "-" + h}
              className={avail[ME].hours[d].includes(h) ? "ok" : ""}
              style={{ gridColumn: d + 2, gridRow: j + 2 }}
            />
          )),
        )}
        {mine.map((a, i) => (
          <em key={a.d + "-" + a.s + "-" + ctx.plan.at} style={{ gridColumn: a.d + 2, gridRow: SLOTS[a.s][0] - HOURS[0] + 2 + " / span " + slotHours(a.s), "--i": i }}>
            {range(SLOTS[a.s])}
            <small>{stationName(a.st)}</small>
          </em>
        ))}
      </div>
      <ul className="cf-minelist">
        {WEEK.map(([w, d], i) => {
          const s = mine.filter((a) => a.d === i);
          return (
            <li key={w} className={i === today ? "cf-now" : ""}>
              <b>
                {w} {d}
                {i === today ? "（今天）" : ""}
              </b>
              <span>可用：{windowsText(avail[ME].hours[i])}</span>
              <span>排班：{s.length ? s.map((a) => range(SLOTS[a.s]) + " " + stationName(a.st)).join("，") : "无"}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AuditView({ ctx }) {
  const { avail, check, plan } = ctx;
  return (
    <section className="panel cf-auditp" aria-labelledby="cf-audit-h">
      <Section icon={ListChecks} action={<Tag green={check.ok}>{check.ok ? "全部通过" : check.problems.length + " 处不符"}</Tag>}>
        <span id="cf-audit-h">逐人核验：排班 vs 可用时段</span>
      </Section>
      <p className="cf-sub">
        这张表不复用排班过程，只拿「排班结果」和「当前可用时段」重新逐条比对：每个班次都要完整落在本人某一段可用时段里，同时检查岗位、不重复、每周上限和每天 {DAY_MAX} 小时。
      </p>
      <div className="cf-scroll">
        <table className="cf-table cf-audit">
          <caption className="cf-sr">每位伙伴的排班与可用时段逐条核验</caption>
          <thead>
            <tr>
              <th scope="col">员工</th>
              <th scope="col">本周排班 ⊂ 可用时段</th>
              <th scope="col">时数 / 上限</th>
              <th scope="col">结论</th>
            </tr>
          </thead>
          <tbody>
            {EMPLOYEES.map((e, i) => {
              const r = check.per[e.id];
              const ok = r.bad === 0;
              return (
                <tr key={e.id + plan.at} className={"cf-arow" + (e.id === ME ? " me" : "")} style={{ "--i": i }}>
                  <th scope="row">
                    {e.id} {e.name}
                  </th>
                  <td>
                    {r.shifts.length ? (
                      <ul className="cf-proof">
                        {r.shifts.map((x) => (
                          <li key={x.d + "-" + x.s} className={x.ok ? "" : "bad"}>
                            {WEEK[x.d][0]} {range(SLOTS[x.s])} {stationName(x.st)}
                            {x.win ? " ⊂ 可用 " + range(x.win) : " ✗ " + x.why}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      "本周未排班"
                    )}
                  </td>
                  <td>
                    {r.hours} / {avail[e.id].max}
                  </td>
                  <td className={ok ? "good cf-okcell" : "cf-badtext"}>
                    {ok ? (
                      <>
                        <svg className="cf-tick" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M5 12.5l4.2 4.2L19 7" pathLength="1" />
                        </svg>
                        符合
                      </>
                    ) : (
                      "✗ " + r.bad + " 处不符"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function PayView({ ctx }) {
  const { check, hist } = ctx;
  const rows = EMPLOYEES.map((e) => ({ e, r: check.per[e.id] }));
  const hours = rows.reduce((t, x) => t + x.r.hours, 0);
  const shifts = rows.reduce((t, x) => t + x.r.shifts.length, 0);
  return (
    <section className="panel cf-payp" aria-labelledby="cf-pay-h">
      <Section icon={Wallet} action={<Tag>预估</Tag>}>
        <span id="cf-pay-h">周结算（预估）· 2026 年 12 月 14 日—20 日</span>
      </Section>
      <p className="cf-sub">
        预估金额 = 计划时数 × 时薪 {RATE} 元。实际金额以「上岗计时」记录的有效秒数为准（暂停不计，最后一步四舍五入到分）。示例数字，不涉及真实支付。
      </p>
      <div className="cf-scroll">
        <table className="cf-table cf-pay">
          <caption className="cf-sr">按本周排班计算的每位伙伴预估金额</caption>
          <thead>
            <tr>
              <th scope="col">员工</th>
              <th scope="col">班次</th>
              <th scope="col">计划时数</th>
              <th scope="col">时薪</th>
              <th scope="col">预估金额</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, r }) => (
              <tr key={e.id} className={e.id === ME ? "me" : ""}>
                <th scope="row">
                  {e.id} {e.name}
                </th>
                <td>{r.shifts.length}</td>
                <td>{r.hours} 小时</td>
                <td>{RATE} 元</td>
                <td>¥{(r.hours * RATE).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">合计</th>
              <td>{shifts}</td>
              <td>{hours} 小时</td>
              <td>—</td>
              <td>¥{(hours * RATE).toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <Note icon={Wallet}>
        员工 {ME} 本机实际结算：{hist.length ? hist.length + " 班，合计 ¥" + (hist.reduce((t, h) => t + Math.round((h.sec * RATE * 100) / 3600), 0) / 100).toFixed(2) + (hist.some((h) => h.demo) ? "（含演示预置）" : "") : "暂无"}。
      </Note>
    </section>
  );
}

/* ---------- 一句话说可用时段：SAIG 整理 → 服务端按营业时间校验 → 表格里预览 → 伙伴确认后才重新排班 ---------- */
const SAMPLE = "我周二、周四下午两点到五点可以，周三下午两点到六点也行，周六上午也可以，每周最多 10 小时";
function SayAvail({ ctx, e, hours, max, res, setRes, demo }) {
  const [text, setText] = useS("");
  const busy = res?.pending;
  const seq = useRef(0);
  async function parse(t = text) {
    const s = t.trim();
    if (!s) {
      ctx.announce("请先说一句你哪天几点方便工作，例如「周二下午两点到五点可以」。");
      return;
    }
    const k = ++seq.current;
    setRes({ pending: true, text: s });
    const r = await parseAvailability(s);
    if (k !== seq.current) return;
    const next = applyAvail(hours, max, r.parsed);
    const readback = availReadback(next.hours, next.max, r.parsed);
    setRes({ ...r, text: s, next, readback });
    ctx.announce(
      (r.source === "ai" ? "SAIG 整理好了。" : "已用本机规则整理。") +
        (r.parsed.empty ? "没有整理出营业时间 10:00–18:00 内的时段。" + (r.parsed.notes[0] || "") + "可以换个说法再试。" : readback + (r.parsed.notes.length ? r.parsed.notes.join("") : "") + "请核对，确认后才会重新排班。"),
      true,
    );
  }
  // 口令里说到的时段（例如「我周三下午也能来」）或演示链接：打开对话框后自动整理
  const draft = ctx.availDraft;
  useE(() => {
    const t = draft?.text || (demo ? SAMPLE : "");
    if (!t) return;
    setText(t);
    parse(t);
    if (draft) ctx.setAvailDraft(null);
    if (demo && !/capture/.test(location.search)) history.replaceState(null, "", location.pathname + location.search + "#" + location.hash.slice(1).replace(/\/demo$/, ""));
  }, [draft?.k, demo]);
  return (
    <div className={"cf-sayavail" + (busy ? " busy" : "")}>
      <label htmlFor="cf-say-avail" className="cf-sayl">
        <MessageSquareText aria-hidden="true" />
        用一句话说可用时段
        <small>由 SAIG 整理成表格，你核对、确认后才会重新排班</small>
      </label>
      <div className="cf-sayrow">
        <button
          type="button"
          className={"cf-mic" + (ctx.listening ? " on" : "")}
          aria-label={ctx.listening ? "正在聆听" : "说出可用时段"}
          onClick={() => ctx.hear((t) => (setText(t), parse(t)), "cf-say-avail")}
        >
          {ctx.listening ? <Wave /> : <Mic aria-hidden="true" />}
        </button>
        <input
          id="cf-say-avail"
          value={text}
          onChange={(ev) => setText(ev.target.value)}
          onKeyDown={(ev) => ev.key === "Enter" && (ev.preventDefault(), parse())}
          placeholder={"例如：" + SAMPLE}
          maxLength={200}
          autoComplete="off"
        />
        <B className="primary" icon={Wand2} onClick={() => parse()} disabled={busy}>
          {busy ? "整理中…" : "整理"}
        </B>
      </div>
      {busy && <Thinking compact label="SAIG 正在把这句话整理成时段…" />}
      {res && !busy && (
        <div className={"cf-sayres" + (res.parsed.empty ? " empty" : "")} key={res.ms + res.text}>
          <div className="cf-sayhead">
            <AiBadge source={res.source} model={res.model} ms={res.ms} error={res.error} label={res.source === "ai" ? "SAIG 整理" : "规则版本"} />
            <span className={"cf-mode " + res.parsed.mode}>{res.parsed.mode === "replace" ? "整周替换" : res.parsed.mode === "add" ? "在原来基础上增加" : "去掉部分时段"}</span>
            <span className="cf-ok">
              <Check aria-hidden="true" />
              已按营业时间 10:00–18:00 校验
            </span>
          </div>
          <p className="cf-readback">{res.parsed.empty ? "没有整理出营业时间内的时段，请换个说法再试。" : res.readback}</p>
          {(res.parsed.notes.length > 0 || res.parsed.unclear) && (
            <ul className="cf-notes">
              {res.parsed.notes.map((t) => (
                <li key={t}>{t}</li>
              ))}
              {res.parsed.unclear && <li>{res.parsed.unclear}</li>}
            </ul>
          )}
          {!res.parsed.empty && <p className="cf-legend2">表格里绿色闪动的格子是要新增的时段，红色斜纹是要去掉的时段。</p>}
          <div className="cf-sayops">
            <B
              className="primary"
              icon={Check}
              disabled={res.parsed.empty}
              onClick={() => {
                ctx.saveAvail(e.id, res.next.hours, res.next.max);
                location.hash = ctx.back;
              }}
            >
              确认并重新排班
            </B>
            <B
              disabled={res.parsed.empty}
              onClick={() => {
                res.apply(res.next);
                setRes(null);
                ctx.announce("已填入表格，可以继续微调后再保存。");
              }}
            >
              只填入表格
            </B>
            <button type="button" className="link" onClick={() => setRes(null)}>
              不用了
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function AvailDialog({ ctx, id, back, demo }) {
  const e = empById[id] || empById[ME];
  const { avail, saveAvail, resetAvail, check } = ctx;
  const [hours, setHours] = useS(() => avail[e.id].hours.map((x) => [...x]));
  const [max, setMax] = useS(avail[e.id].max);
  const [res, setRes] = useS(null);
  const close = () => (location.hash = back);
  const toggle = (d, h) => setHours(hours.map((x, i) => (i !== d ? x : x.includes(h) ? x.filter((y) => y !== h) : [...x, h].sort((a, b) => a - b))));
  const mineNow = check.per[e.id].shifts;
  const defaults = defaultAvail()[e.id];
  const prev = res && !res.pending && !res.parsed.empty ? res.next : null;
  const resX = res && !res.pending ? { ...res, apply: (nx) => (setHours(nx.hours), setMax(nx.max)) } : res;
  return (
    <Dialog title={"可用时段 · 员工 " + e.id + " " + e.name} close={close}>
      <div className="cf-wide cf-availd">
        <SayAvail ctx={{ ...ctx, back }} e={e} hours={hours} max={max} res={resX} setRes={setRes} demo={demo} />
        <p className="cf-sub">
          也可以直接勾选方便工作的小时（每格 1 小时）。只有完整落在可用时段里的 2 小时班次才会被排；例如 14:00–17:00 可以排 14:00–16:00，但不会排 16:00–18:00。
        </p>
        <div className="cf-scroll">
          <table className="cf-matrix">
            <caption className="cf-sr">按星期和小时勾选可用时段</caption>
            <thead>
              <tr>
                <th scope="col">星期</th>
                {HOURS.map((h) => (
                  <th scope="col" key={h}>
                    {h} 点
                  </th>
                ))}
                <th scope="col">可用时段</th>
              </tr>
            </thead>
            <tbody>
              {WEEK.map(([w, d], i) => (
                <tr key={w}>
                  <th scope="row">
                    {w}
                    <small>{d}</small>
                  </th>
                  {HOURS.map((h) => {
                    const on = hours[i].includes(h);
                    const has = mineNow.some((x) => x.d === i && SLOTS[x.s][0] <= h && h < SLOTS[x.s][1]);
                    const will = prev ? prev.hours[i].includes(h) : on;
                    const pv = prev && will !== on ? (will ? " add" : " del") : "";
                    return (
                      <td key={h + (prev ? "p" : "")} className={(on ? "on" : "") + (has ? " has" : "") + pv} style={pv ? { "--k": i * 3 + (h - HOURS[0]) } : undefined}>
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => toggle(i, h)}
                          aria-label={w + " " + hm(h) + "–" + hm(h + 1) + (has ? "（当前有班次）" : "")}
                        />
                      </td>
                    );
                  })}
                  <td className={"cf-wins" + (prev && windowsText(prev.hours[i]) !== windowsText(hours[i]) ? " chg" : "")}>
                    {prev && windowsText(prev.hours[i]) !== windowsText(hours[i]) ? (
                      <>
                        <s>{windowsText(hours[i])}</s> → <b>{windowsText(prev.hours[i])}</b>
                      </>
                    ) : (
                      windowsText(hours[i])
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="cf-maxrow">
          <label htmlFor="cf-max">每周最多工作</label>
          <input id="cf-max" type="number" min={2} max={20} step={2} value={max} onChange={(ev) => setMax(Math.max(0, Math.min(40, +ev.target.value || 0)))} />
          <span>小时（每天最多 {DAY_MAX} 小时）</span>
          {prev && prev.max !== max && <b className="cf-maxchg">确认后改为 {prev.max} 小时</b>}
        </div>
        <p className="cf-sub">
          当前排班：
          {mineNow.length ? mineNow.map((x) => WEEK[x.d][0] + " " + range(SLOTS[x.s]) + " " + stationName(x.st)).join("，") : "无"}。默认：
          {WEEK.map(([w], i) => (defaults.hours[i].length ? w + " " + short(defaults.hours[i]) : null))
            .filter(Boolean)
            .join("，")}
          ，上限 {defaults.max} 小时。
        </p>
        <B
          className="full primary"
          icon={RefreshCw}
          onClick={() => {
            saveAvail(e.id, hours, max);
            close();
          }}
        >
          保存并重新排班
        </B>
        <div className="cf-dlgops">
          <B
            icon={RotateCcw}
            onClick={() => {
              resetAvail(e.id);
              close();
            }}
          >
            恢复此人默认并重新排班
          </B>
          <B onClick={close}>取消</B>
        </div>
      </div>
    </Dialog>
  );
}
