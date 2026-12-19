import React, { useState as useS, useEffect as useE, useRef } from "react";
import { Headset, Inbox, ShieldCheck, Radio, ArrowLeft, Check, LogOut, Clock, Languages, DoorOpen, Plus, WandSparkles, Send, RotateCcw, X, Sparkles, ListChecks } from "lucide-react";
import { pic, B, Note, Ask, Title, Tag } from "../../ui.jsx";
import { runTask } from "../../ai.js";
import { AiBadge, Thinking } from "../../ai-ui.jsx";
import { mask } from "./match.js";
import { sleep, transient } from "./net.js";
import { QUICK, STAFF, clock, sysText, waitingQueue, nextId } from "./desk.js";

// 「AI 建议回复」：模型根据工单起草一条回复，前台确认（可修改）后才发给住客。模型不可用时给一条规则版草稿。
function Draft({ cur, send, toast }) {
  const [d, setD] = useS(null); // { state, reply, zh, source, model, ms, error }
  const ac = useRef(null);
  useE(() => () => ac.current?.abort(), []);
  useE(() => {
    ac.current?.abort();
    setD(null);
  }, [cur.id]);
  async function make() {
    ac.current?.abort();
    const ctl = new AbortController();
    ac.current = ctl;
    setD({ state: "loading" });
    const input = {
      lang: cur.lang,
      note: cur.note,
      recent: cur.recent,
      msgs: cur.msgs.filter((m) => m.from === "guest" || (m.from === "staff" && m.text)).slice(-6).map((m) => ({ from: m.from, text: m.text })),
    };
    try {
      let r;
      for (let a = 0; ; a++) {
        try {
          r = await runTask("guest.suggest", input, { signal: ctl.signal, timeoutMs: 60000 });
          break;
        } catch (e) {
          // 模型繁忙：等一下再试一次，不无限重试
          if (a >= 1 || !transient(e, ctl.signal)) throw e;
          await sleep(2000);
        }
      }
      setD({ state: "ready", reply: r.reply, zh: r.zh, source: "ai", model: r.model, ms: r.ms });
    } catch (e) {
      if (ctl.signal.aborted || e?.code === "aborted") return;
      const q = QUICK[0];
      setD({ state: "ready", reply: q[cur.lang === "en" ? "en" : "zh"], zh: q.zh, source: "rule", error: e });
    }
  }
  if (cur.status !== "active") return null;
  if (!d)
    return (
      <button type="button" className="gs-aibtn" onClick={make} aria-label="AI 建议回复" title="模型起草，你确认后才发送">
        <WandSparkles />
        AI 建议回复
        <small>模型起草 · 你确认后才发送</small>
      </button>
    );
  if (d.state === "loading")
    return (
      <div className="gs-draft loading">
        <Thinking compact label="SAIG 正在根据工单起草回复…" />
        <button type="button" className="gs-x" aria-label="取消" onClick={() => (ac.current?.abort(), setD(null))}>
          <X />
        </button>
      </div>
    );
  return (
    <div className="gs-draft" data-source={d.source}>
      <div className="gs-drafthead">
        {/* 模型不可用时草稿来自本机规则模板，标题跟着来源切换，不写成「AI 建议」 */}
        <b>
          {d.source === "rule" ? <ListChecks /> : <Sparkles />}
          {d.source === "rule" ? "规则模板回复 · 草稿" : "AI 建议回复 · 草稿"}
        </b>
        <AiBadge source={d.source} model={d.model} ms={d.ms} error={d.error} label={d.source === "rule" ? "规则草稿" : undefined} />
      </div>
      <textarea
        rows={3}
        maxLength={400}
        value={d.reply}
        aria-label="回复草稿（可修改）"
        onChange={(e) => setD({ ...d, reply: e.target.value })}
      />
      {cur.lang === "en" && d.zh && <small className="gs-gloss">中文意思：{d.zh}</small>}
      <div className="gs-draftops">
        <B className="primary gs-small" icon={Send} onClick={() => {
          const m = mask(d.reply.trim());
          if (!m.text) return;
          send({ text: m.text, ai: true });
          if (m.masked) toast("回复里的长串号码已自动隐藏");
          setD(null);
        }}>
          确认发送
        </B>
        <B className="gs-small" icon={RotateCcw} onClick={make}>
          重新起草
        </B>
        <B className="gs-small" icon={X} onClick={() => setD(null)}>
          不用了
        </B>
      </div>
    </div>
  );
}

const STATUS = { waiting: "等待接单", active: "处理中", closed: "已结束" };

// 前台工作台：#guest/desk，演示时在另一个窗口打开，由工作人员扮演前台
export function Desk({ list, update, toast, back }) {
  const [sel, setSel] = useS(null);
  const waiting = waitingQueue(list);
  const active = list.filter((t) => t.status === "active");
  const closed = list.filter((t) => t.status === "closed").reverse();
  const cur = list.find((t) => t.id === sel);

  // 新工单提醒 + 自动选中
  const seen = useRef(null);
  useE(() => {
    if (!seen.current) {
      seen.current = new Set(list.map((t) => t.id));
    } else {
      for (const t of list)
        if (!seen.current.has(t.id)) {
          seen.current.add(t.id);
          if (t.status === "waiting") {
            toast("新的转人工请求 · " + t.id);
            setSel(t.id);
          }
        }
    }
    if (!sel || !list.some((t) => t.id === sel)) setSel((waiting[0] || active[0] || closed[0] || {}).id || null);
  }, [list]);

  // 对话滚动到底部
  const box = useRef();
  useE(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [sel, cur && cur.msgs.length]);

  const patch = (id, fn) => update((all) => all.map((t) => (t.id === id ? fn(t) : t)));
  const accept = (t) =>
    patch(t.id, (x) => ({ ...x, status: "active", staff: STAFF.zh, msgs: [...x.msgs, { from: "system", kind: "accept", t: Date.now() }] }));
  const finish = (t) =>
    patch(t.id, (x) => ({ ...x, status: "closed", msgs: [...x.msgs, { from: "system", kind: "end", t: Date.now() }] }));
  const reply = (t, m) => patch(t.id, (x) => ({ ...x, msgs: [...x.msgs, { from: "staff", ...m, t: Date.now() }] }));
  const sample = () => {
    let id = "";
    update((all) => {
      id = nextId(all);
      const now = Date.now();
      return [
        ...all,
        {
          id,
          demo: true,
          created: now,
          lang: "en",
          room: "205",
          note: "Could someone bring up an extra pillow, please?",
          recent: ["What time is breakfast?", "Can I get a late check-out?"],
          masked: 0,
          status: "waiting",
          staff: "",
          msgs: [{ from: "system", kind: "created", id, t: now }],
        },
      ];
    });
    setSel(id);
  };

  // 普通函数调用（不是组件），列表更新时已有的卡片不会重新挂载，只有新工单播放入场动画
  const Item = (t) => (
    <button key={t.id} className={"gs-qi " + t.status + (t.id === sel ? " on" : "")} onClick={() => setSel(t.id)}>
      <div>
        <b>{t.id}</b>
        <span className={"gs-st " + t.status}>{STATUS[t.status]}</span>
        {t.demo && <span className="gs-st demo">示例</span>}
        {t.via === "ai" && <span className="gs-st ai">AI 判断转人工</span>}
      </div>
      <p>{t.note || t.recent[t.recent.length - 1] || "（住客未留言）"}</p>
      <small>
        <Clock />
        {clock(t.created)}
        <Languages />
        {t.lang === "en" ? "English" : "中文"}
        <DoorOpen />
        {t.room ? t.room + " 房" : "未填房间号"}
      </small>
    </button>
  );
  const Group = (title, items, empty) => (
    <div className="gs-qg">
      <h4>
        {title} <i>{items.length}</i>
      </h4>
      {items.length ? items.map(Item) : <p className="gs-qempty">{empty}</p>}
    </div>
  );

  const first = cur && cur.lang === "en" ? "en" : "zh";
  return (
    <div className="gs gs-deskpage">
      <Title
        i={3}
        title="前台工作台 · Front desk"
        desc="演示：前台由另一个窗口里的工作人员扮演，与住客页实时同步（同一浏览器内）。"
        extra={
          <>
            <Tag green>
              <Radio /> 实时同步中
            </Tag>
            <B icon={ArrowLeft} onClick={back}>
              返回住客页
            </B>
          </>
        }
      />
      <div className="gs-desk">
        <section className="panel gs-queue">
          <div className="sect">
            <h3>
              <Inbox /> 转人工队列
            </h3>
            <small>当班：{STAFF.zh}</small>
          </div>
          <div className="gs-qscroll">
            {Group("等待接单", waiting, "暂无等待中的住客")}
            {Group("处理中", active, "—")}
            {Group("已结束", closed, "—")}
          </div>
          <B icon={Plus} className="full gs-sample" onClick={sample}>
            放入一条示例请求
          </B>
        </section>
        <section className="panel gs-ticket">
          {!cur ? (
            <div className="center gs-none">
              {pic("tt-bubble", "bubbles")}
              <h2>暂无转人工请求</h2>
              <p>
                在住客页点「转人工」，请求会实时出现在这里。
                <br />
                也可以先放入一条示例请求练习。
              </p>
            </div>
          ) : (
            <>
              <div className="gs-thead">
                <div>
                  <h2>
                    {cur.id}
                    <span key={cur.status} className={"gs-st " + cur.status}>{STATUS[cur.status]}</span>
                    {cur.demo && <span className="gs-st demo">示例</span>}
                    {cur.via === "ai" && <span className="gs-st ai">AI 判断转人工</span>}
                  </h2>
                  <small>
                    <Clock />
                    {clock(cur.created)} 发起
                    <Languages />
                    {cur.lang === "en" ? "住客语言：English" : "住客语言：中文"}
                    <DoorOpen />
                    {cur.room ? "房间 " + cur.room : "未填房间号"}
                  </small>
                </div>
                {cur.status === "waiting" && (
                  <B className="primary" icon={Headset} onClick={() => accept(cur)}>
                    接单
                  </B>
                )}
                {cur.status === "active" && (
                  <B icon={LogOut} onClick={() => finish(cur)}>
                    结束
                  </B>
                )}
              </div>
              <div className="gs-tinfo">
                <div>
                  <b>住客最近的问题</b>
                  {cur.recent.length ? cur.recent.map((q, i) => <span key={i}>{q}</span>) : <span className="muted">（无）</span>}
                </div>
                <div>
                  <b>住客留言</b>
                  <span>{cur.note || "（未填写）"}</span>
                </div>
              </div>
              <Note icon={ShieldCheck}>
                不收集证件信息：本单没有证件字段；住客输入中的长串号码已在住客端隐藏
                {cur.masked ? `（本单 ${cur.masked} 处）` : ""}，前台看不到原始号码。
              </Note>
              <div className="thread gs-dthread" ref={box}>
                {cur.msgs.map((m, i) =>
                  m.from === "system" ? (
                    <div className={"gs-sys " + m.kind} key={i}>
                      {sysText({ ...m, id: cur.id }, "zh")}
                      {m.kind === "created" ? `（${clock(m.t)}）` : ""}
                    </div>
                  ) : m.from === "guest" ? (
                    <div className="bubble gs-dguest" key={i} data-from="guest">
                      {pic("av-lin", "portrait")}
                      <div>
                        <small className="gs-who">住客 · {clock(m.t)}</small>
                        {m.text}
                      </div>
                    </div>
                  ) : (
                    <div className="bubble mine gs-dstaff" key={i}>
                      {pic("av-chen", "portrait")}
                      <div>
                        <small className="gs-who">
                          {STAFF.zh} · {clock(m.t)}
                          {m.ai && <span className="gs-aitag">AI 草稿 · 已确认发送</span>}
                        </small>
                        {m.text || m[first]}
                        {!m.text && <small className="gs-alt">{m[first === "en" ? "zh" : "en"]}</small>}
                      </div>
                    </div>
                  ),
                )}
              </div>
              {cur.status === "waiting" && <Note>住客正在等待。点右上角「接单」后，住客页会显示「前台已接入 · {STAFF.zh}」。</Note>}
              {cur.status === "active" && (
                <div className="foot gs-dfoot">
                  <Draft cur={cur} send={(m) => reply(cur, m)} toast={toast} />
                  <div className="picks">
                    {QUICK.map((q, i) => (
                      <button key={i} title={q[first === "en" ? "zh" : "en"]} onClick={() => reply(cur, { zh: q.zh, en: q.en })}>
                        {q[first]}
                      </button>
                    ))}
                  </div>
                  <Ask
                    hint={first === "en" ? "Reply to the guest… (sent as typed)" : "回复住客…（原样显示给住客）"}
                    send={(t) => {
                      const m = mask(t);
                      if (m.text) reply(cur, { text: m.text });
                      if (m.masked) toast("回复里的长串号码已自动隐藏");
                    }}
                  />
                </div>
              )}
              {cur.status === "closed" && <Note icon={Check}>本次服务已结束。</Note>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
