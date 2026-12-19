import React, { useState as useS, useEffect as useE, useRef } from "react";
import { ClipboardCheck, ArrowLeft, Play, CircleCheck, CircleX, MessageCircle, Square, Timer, History } from "lucide-react";
import { B, Title } from "../../ui.jsx";
import { runTask } from "../../ai.js";
import { AiBadge, CountUp, snapLabel } from "../../ai-ui.jsx";
import { KB } from "./kb.js";
import { match } from "./match.js";
import { TESTS, grade } from "./grade.js";
import { sleep, transient } from "./net.js";

const kbCount = KB.filter((e) => e.cat !== "chat").length;
const enCount = TESTS.filter((t) => t.lang === "en").length;
const POOL = 2; // 同时作答的题数（上游对同一密钥的并发有限制）
const HARD = new Set(["offline", "unreachable", "not_configured", "disabled", "auth", "forbidden", "not_found", "local_only"]);

// 一道题：模型繁忙或后端重启时最多再试两次（1.5 秒、3 秒后），不无限重试
async function ask(t, signal) {
  let last;
  for (let a = 0; a < 3; a++) {
    try {
      const t0 = performance.now();
      const r = await runTask("guest.answer", { question: t.q, lang: t.lang }, { signal, timeoutMs: 90000 });
      return { ...r, clientMs: Math.round(performance.now() - t0) };
    } catch (e) {
      last = e;
      if (!transient(e, signal) || a === 2) throw e;
      await sleep(1500 * (a + 1));
    }
  }
  throw last;
}

// 自测 20 问：#guest/test。每题通过真实调用链让 SAIG 模型作答，按要点判分
export function SelfTest({ back, tryQ }) {
  const [rows, setRows] = useS(() => TESTS.map(() => ({ state: "idle" })));
  const [run, setRun] = useS(null); // { state: "running"|"done"|"stopped", source, started, ms, model, error }
  const [record, setRecord] = useS(null);
  const [now, setNow] = useS(0);
  const ac = useRef(null);
  useE(() => () => ac.current?.abort(), []);

  // 最近一次检查脚本的真实运行记录（public/docs/32/selftest.json），打开页面时先展示
  useE(() => {
    let live = true;
    fetch("./docs/32/selftest.json", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && j && Array.isArray(j.rows) && j.rows.length === TESTS.length && setRecord(j))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // 运行中的计时（每秒刷新一次显示，不做位移动画）
  useE(() => {
    if (run?.state !== "running") return;
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, [run?.state]);

  const patchRow = (i, f) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...f } : r)));

  function ruleRun(error) {
    const t0 = performance.now();
    setRows(
      TESTS.map((t) => {
        const r = match(t.q);
        const text = r.entry ? r.entry[t.lang] : "";
        const g = grade(t, text);
        return { state: "done", text, ok: g.ok, checks: g.checks, got: r.id };
      }),
    );
    setRun({ state: "done", source: "rule", error, ms: performance.now() - t0 });
  }

  async function start() {
    ac.current?.abort();
    const ctl = new AbortController();
    ac.current = ctl;
    setRecord(null);
    setRows(TESTS.map(() => ({ state: "queued" })));
    const started = performance.now();
    setNow(started);
    setRun({ state: "running", source: "ai", started });
    let next = 0, hard = null, model = "", got = 0;
    async function worker() {
      while (next < TESTS.length && !ctl.signal.aborted && !hard) {
        const i = next++;
        const t = TESTS[i];
        patchRow(i, { state: "running" });
        try {
          const r = await ask(t, ctl.signal);
          model = r.model || model;
          got++;
          const g = grade(t, r.text);
          patchRow(i, { state: "done", text: r.text, ok: g.ok, checks: g.checks, ms: r.clientMs, handoff: r.handoff, top: r.sources?.[0]?.id });
        } catch (e) {
          if (ctl.signal.aborted) return;
          // 一题都还没答出来就遇到不会好转的错误（没配置密钥、离线等）：整轮回到规则版本；否则只记这一题出错
          if (HARD.has(e?.code) && !got) {
            hard = e;
            return;
          }
          patchRow(i, { state: "done", ok: false, error: e?.friendly || e?.message || "出错", checks: [] });
        }
      }
    }
    await Promise.all(Array.from({ length: POOL }, worker));
    if (ctl.signal.aborted) {
      setRun((r) => ({ ...r, state: "stopped", ms: performance.now() - started }));
      return;
    }
    if (hard) return ruleRun(hard);
    setRun({ state: "done", source: "ai", model, ms: performance.now() - started });
  }
  function stop() {
    ac.current?.abort();
    setRows((rs) => rs.map((r) => (r.state === "done" ? r : { state: "idle" })));
  }

  // 显示：实时运行 > 最近一次记录
  const shown = run ? rows : record ? record.rows.map((r) => ({ ...r, state: "done" })) : rows;
  const done = shown.filter((r) => r.state === "done").length;
  const okN = shown.filter((r) => r.ok).length;
  const finished = (run && run.state === "done") || (!run && record);
  const pass = finished && okN >= 17;
  const running = run?.state === "running";
  const elapsed = running ? now - run.started : run?.ms ?? (record ? record.ms : 0);
  const avg = (() => {
    const ms = shown.filter((r) => r.ms).map((r) => r.ms);
    return ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0;
  })();

  return (
    <div className="gs">
      <Title
        i={3}
        title="自测 20 问 · Self-test"
        desc={`20 个住客常问的问题（中英各 ${enCount} 道），由 SAIG 模型经页面真实调用链作答，按要点自动判分：语言对、要点全、历史题带出处、不编造、不索要证件。要求 ≥ 17 问答对。`}
        extra={
          <>
            <B icon={ArrowLeft} onClick={back}>
              返回对话
            </B>
            {running ? (
              <B icon={Square} onClick={stop}>
                停止
              </B>
            ) : (
              <B className="primary" icon={Play} onClick={start}>
                一键自测
              </B>
            )}
          </>
        }
      />
      <section className="panel gs-test">
        <div className={"gs-score" + (finished ? (pass ? " pass" : " fail") : running ? " busy" : "")} data-state={running ? "running" : finished ? "done" : run?.state || "idle"} data-source={run?.source || (record ? "record" : "")}>
          <ClipboardCheck />
          <strong data-testid="gs-score">
            {finished || running ? (
              <>
                <CountUp value={okN} ms={500} /> / {TESTS.length}
              </>
            ) : (
              "— / 20"
            )}
          </strong>
          <div className="gs-scoretxt">
            <b>
              {running
                ? `模型作答中 · 已完成 ${done} / ${TESTS.length}`
                : finished
                  ? pass
                    ? "通过（要求 ≥ 17）"
                    : "未通过（要求 ≥ 17）"
                  : run?.state === "stopped"
                    ? "已停止 · 点「一键自测」重新开始"
                    : "尚未运行 · 点右上角「一键自测」"}
            </b>
            <small>
              知识库 {kbCount} 条 · 英文题 {enCount} 道
              {(running || finished) && (
                <>
                  {" · "}
                  <Timer className="gs-ico" />
                  用时 {(elapsed / 1000).toFixed(1)} 秒{avg ? ` · 平均每题 ${(avg / 1000).toFixed(1)} 秒` : ""}
                </>
              )}
            </small>
            {!run && record && (
              <small className="gs-record">
                <History className="gs-ico" />
                显示的是 {record.date} 检查脚本的真实运行记录（{record.model}）· 点「一键自测」重新实时运行
              </small>
            )}
          </div>
          <div className="gs-scorebadge">
            {running ? (
              <AiBadge source="pending" label="SAIG 模型作答中" />
            ) : run?.source === "rule" ? (
              <AiBadge source="rule" error={run.error} label="规则版本" />
            ) : finished && run ? (
              <AiBadge source="ai" model={run.model} ms={avg || undefined} label="SAIG 实测" />
            ) : finished && record ? (
              // 还没在本页运行：显示的是检查脚本保存的运行记录，标「历史记录 · 日期」，不当作这次实时结果
              <AiBadge source="snapshot" model={record.model} label={snapLabel("历史记录", record.date)} title={"检查脚本 " + (record.date || "") + " 真实调用 SAIG 的运行记录，不是这次实时运行"} />
            ) : null}
          </div>
          <div className="gs-progress" aria-hidden="true">
            <i style={{ width: (done / TESTS.length) * 100 + "%" }} />
          </div>
        </div>
        <ol className="gs-tgrid">
          {TESTS.map((t, i) => {
            const r = shown[i] || {};
            const st = r.state === "done" ? (r.ok ? "ok" : "bad") : r.state;
            return (
              <li key={i} className={st} data-q={t.q} data-exp={t.exp} data-state={r.state} data-ok={r.state === "done" ? String(!!r.ok) : ""} data-ms={r.ms || undefined} title={r.text || ""}>
                <span className="gs-no">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <p>
                    <i className={t.lang === "en" ? "en" : ""}>{t.lang === "en" ? "EN" : "中"}</i>
                    {t.q}
                  </p>
                  {r.state === "done" ? (
                    <>
                      <small className="gs-ans">{r.error ? "出错：" + r.error : r.text}</small>
                      <span className="gs-checks">
                        {(r.checks || []).map((c, j) => (
                          <em key={j} className={(c.ok ? "y" : "n") + " " + c.kind} style={{ "--j": j }}>
                            {c.ok ? "✓" : "✗"} {c.label}
                          </em>
                        ))}
                        {r.ms ? <em className="t">{(r.ms / 1000).toFixed(1)}s</em> : null}
                      </span>
                    </>
                  ) : r.state === "running" ? (
                    <span className="gs-rowwait">
                      <span className="skeleton" />
                      <span className="skeleton" />
                    </span>
                  ) : (
                    <small className="gs-exp">要点：{(t.points || []).map((p) => p[0]).join(" · ")}{t.cite ? " · 出处 " + t.cite.map((x) => `[${x}]`).join("") : ""}</small>
                  )}
                </div>
                {r.state === "done" && (r.ok ? <CircleCheck className="gs-ok" /> : <CircleX className="gs-bad" />)}
                <button className="gs-try" onClick={() => tryQ(t.q)} title="在对话里问这一句">
                  <MessageCircle />
                  试问
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
