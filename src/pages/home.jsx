import React, { useState as useS, useEffect as useE, useRef } from "react";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  History,
  MapPin,
  CalendarDays,
} from "lucide-react";
import { svc, pic, goto, Tag, Action, Section, Ask } from "../ui.jsx";
import { AiPill, AiBadge, Thinking } from "../ai-ui.jsx";
import { runTask } from "../ai.js";

export const recent = [
  [1, 2, "小满陶作", "店铺预览", "14:30"],
  [2, 2, "江城精工", "诊断报告", "11:20"],
  [4, 2, "写给十年后的自己", "私密草稿", "昨天"],
];
export function Home({ open }) {
  const [say, setSay] = useS(null); // { q, state: "pending"|"ai"|"rule", reply, model, ms, error }
  const live = useRef(0);
  useE(() => () => (live.current = -1), []);
  // 规则版本：模型不可用时按关键词带路
  const byRule = (q) =>
    [
      /开.{0,3}店|摆摊|摊|商品|店铺|市集|卖/,
      /诊断|企业|公司|转型|工厂/,
      /巴公|英语|英文|住|周边|早餐|酒店|交通|breakfast|check|room|hotel/i,
      /写|信|十年|胶囊|NFC/i,
      /咖啡|计时|培训|远程|班/,
    ].findIndex((r) => r.test(q));
  const go = (k, q) => {
    if (k !== -1) goto(1 + k, k === 0 ? 1 : k === 2 && /早餐/.test(q) ? 1 : 0);
    else open("服务导航");
  };
  const route = async (q) => {
    if (!q) return;
    const id = ++live.current;
    setSay({ q, state: "pending" });
    try {
      const r = await runTask("home.route", { text: q }, { timeoutMs: 15000 });
      if (live.current !== id) return;
      const k = svc.slice(1).findIndex(([s]) => s === r.service);
      setSay({ q, state: "ai", reply: r.reply, model: r.model, ms: r.ms });
      setTimeout(() => live.current === id && go(k, q), 1100);
    } catch (error) {
      if (live.current !== id) return;
      const k = byRule(q);
      setSay({ q, state: "rule", error, reply: k === -1 ? "我没太听懂，先打开服务导航看看。" : "好的，带你去「" + svc[k + 1][1] + "」。" });
      setTimeout(() => live.current === id && go(k, q), 1300);
    }
  };
  return (
    <main className="home">
      <div className="land">
        <div className="wrap greeting">
          <div className="place">
            <MapPin />
            武汉 · 黎黄陂路
          </div>
          <h1>
            你好，我是<span>豚豚</span>
          </h1>
          <p>今天在社区里，想做点什么？</p>
          <Ask hero send={route} hint="告诉我你想做的事，比如帮我开个小店" />
          {say ? (
            <div className="home-say pop" aria-live="polite">
              {say.state === "pending" ? (
                <Thinking compact label="豚豚正在理解你的意思…" />
              ) : (
                <>
                  <span className="home-say__q">“{say.q}”</span>
                  <b>{say.reply}</b>
                  <AiBadge source={say.state} model={say.model} ms={say.ms} error={say.error} />
                </>
              )}
            </div>
          ) : (
          <div className="quick">
            <span>试试问我</span>
            {[
              ["怎么开店？", 1],
              ["早餐几点？", 3],
              ["今天有班吗？", 5],
            ].map(([a, i]) => (
              <button
                key={a}
                onClick={() => goto(i, i === 3 || i === 1 ? 1 : 0)}
              >
                {a}
              </button>
            ))}
          </div>
          )}
        </div>
      </div>
      <div className="wrap deck">
        <div className="cards rise">
          {svc.slice(1).map(([id, n, d], i) => (
            <button key={id} className="portal" onClick={() => goto(i + 1)}>
              {pic(id)}
              <h2>{n}</h2>
              <p>{d}</p>
              <span className="enter">
                进入服务 <ArrowRight />
              </span>
            </button>
          ))}
        </div>
        <div className="homebottom rise">
          <section className="panel">
            <Section
              icon={History}
              action={
                <Action onClick={() => open("最近使用")}>
                  全部记录 <ChevronRight />
                </Action>
              }
            >
              最近使用
            </Section>
            <div className="shortcuts">
              {recent.map(([i, j, n, d, t]) => (
                <button key={n} onClick={() => goto(i, j)}>
                  {pic(svc[i][0])}
                  <div>
                    <b>{n}</b>
                    <small>
                      {d} · {t}
                    </small>
                  </div>
                  <ChevronRight />
                </button>
              ))}
            </div>
          </section>
          <section className="panel today">
            <Section
              icon={CalendarDays}
              action={
                <Action onClick={() => goto(5, 1)}>
                  查看排班
                  <ChevronRight />
                </Action>
              }
            >
              今日安排
            </Section>
            <button onClick={() => goto(5)}>
              {pic("coffee")}
              <div>
                <b>机器人咖啡厅</b>
                <small>14:00 – 16:00　·　远程值班</small>
              </div>
              <Tag green>进行中</Tag>
            </button>
          </section>
        </div>
      </div>
    </main>
  );
}
export function Header({ i, open }) {
  return (
    <header>
      <div className="wrap bar">
        <button className="logo" onClick={() => goto(0)}>
          {pic("tt-chat", "brand")}数命 <strong>SPU</strong> 社区
        </button>
        <nav>
          {svc.map(([k, n], m) => (
            <a key={k} href={"#" + k} className={i === m ? "active" : ""}>
              {n}
            </a>
          ))}
        </nav>
        <div className="acct">
          <AiPill />
          <button
            className="bell"
            aria-label="社区消息"
            onClick={() => open("社区消息")}
          >
            <Bell />
            <i />
          </button>
          <button onClick={() => open("个人中心")}>
            {pic("av-lin", "portrait")}小林
            <ChevronDown />
          </button>
        </div>
      </div>
    </header>
  );
}
