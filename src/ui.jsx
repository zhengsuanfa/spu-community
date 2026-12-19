import React, { useState as useS, useEffect as useE, useRef } from "react";
import {
  Sparkles,
  Send,
  X,
  ArrowUp,
  Info,
} from "lucide-react";

export const svc = [
  ["home", "社区首页", ""],
  [
    "market",
    "市集开店",
    "说三句话，生成你的店铺",
    "市集摊主开店",
    "说说摊位和商品，豚豚帮你整理成一家小店。",
  ],
  [
    "diagnosis",
    "企业诊断",
    "找到适合企业的 AI 用法",
    "企业 AI 转型诊断",
    "从日常工作聊起，找出值得先试的三件事。",
  ],
  [
    "guest",
    "住客助手",
    "中英文畅游巴公房子",
    "巴公房子住客助手",
    "入住、早餐、交通和街角故事，都可以问豚豚。",
  ],
  [
    "capsule",
    "时间胶囊",
    "写封信给十年后的自己",
    "Mark印时间胶囊",
    "和豚豚聊三分钟，把今天的心情留给十年后的你。",
  ],
  [
    "coffee",
    "远程上岗",
    "查看排班与计时结算",
    "机器人咖啡厅",
    "按你的可用时间排班，在家也能远程上岗。",
  ],
];
export const path = (i) => "./art/" + i + ".png";
export const pic = (i, c = "art", alt = "") => (
  <img className={c} src={path(i)} alt={alt} />
);
export const goto = (i, n = 0) => {
  location.hash = svc[i][0] + (n ? "/" + n : "");
};
// 路由：#服务/子页/参数…  子页是数字时 n 为数字，否则为字符串（如 #guest/desk）；其余段落放在 args
export const getRoute = () => {
  const [slug, v, ...args] = location.hash.slice(1).split("/").map(decodeURIComponent);
  const i = Math.max(
    0,
    svc.findIndex((x) => x[0] === slug),
  );
  const n = v === undefined || v === "" ? 0 : /^\d+$/.test(v) ? Number(v) : v;
  return [i, n, args];
};
// 本地存储：统一加 spu- 前缀；?reset 清空全部演示数据，?reset=market 只清该前缀
export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem("spu-" + key);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem("spu-" + key, JSON.stringify(value));
    } catch {}
  },
  del(key) {
    try {
      localStorage.removeItem("spu-" + key);
    } catch {}
  },
  clear(prefix = "") {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("spu-" + prefix))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
  },
};
// 与 useState 相同，但会写入 localStorage，刷新或换页后保留
export function useStored(key, initial) {
  const [v, setV] = useS(() =>
    store.get(key, typeof initial === "function" ? initial() : initial),
  );
  useE(() => store.set(key, v), [key, v]);
  return [v, setV];
}
export const Tag = ({ children, green = false }) => (
  <span className={"tag" + (green ? " green" : "")}>{children}</span>
);
export function B({ children, className = "", onClick, icon: I, ...rest }) {
  return (
    <button
      type="button"
      className={"btn " + className}
      onClick={onClick}
      {...rest}
    >
      {I && <I />}
      {children}
    </button>
  );
}
export const Action = ({ children, onClick, icon: I }) => (
  <button className="link" onClick={onClick}>
    {I && <I />}
    {children}
  </button>
);
export function Section({ icon: I, children, action }) {
  return (
    <div className="sect">
      <h3>
        {I && <I />}
        {children}
      </h3>
      {action}
    </div>
  );
}
export function Tabs({ items, selected, change }) {
  return (
    <div className="seg">
      {items.map((x, i) => (
        <button
          key={x}
          className={selected === i ? "on" : ""}
          aria-pressed={selected === i}
          onClick={() => change(i)}
        >
          {x}
        </button>
      ))}
    </div>
  );
}
export function Note({ children, icon: I = Info, className = "" }) {
  return (
    <div className={"note" + (className ? " " + className : "")}>
      <I />
      {children}
    </div>
  );
}
export function Bubble({ user, children }) {
  return (
    <div className={"bubble" + (user ? " mine" : "")}>
      {pic(user ? "av-lin" : "tt-chat", "portrait")}
      <div>{children}</div>
    </div>
  );
}
export function Ask({ hint = "继续输入…", send, hero = false }) {
  const [q, Q] = useS("");
  return (
    <form
      className={"ask" + (hero ? " big" : "")}
      onSubmit={(e) => {
        e.preventDefault();
        send(q.trim());
        Q("");
      }}
    >
      {hero && <Sparkles className="spark" />}
      <input
        aria-label={hint}
        value={q}
        onChange={(e) => Q(e.target.value)}
        placeholder={hint}
        maxLength={300}
      />
      <button aria-label="发送" type="submit">
        {hero ? <Send fill="white" /> : <ArrowUp />}
      </button>
    </form>
  );
}
export function Bot({ children, tools, title = "豚豚助手", badge, foot, aside = "" }) {
  return (
    <section className={"panel bot " + aside}>
      <div className="botbar">
        {pic("tt-avatar", "bigav")}
        <div>
          <h3>{title}</h3>
          <small>
            <i /> {badge || "在线"}
          </small>
        </div>
        {tools}
      </div>
      <div className="thread">{children}</div>
      {foot && <div className="foot">{foot}</div>}
    </section>
  );
}
export function Dialog({ title, close, children, wide }) {
  let el = useRef();
  useE(() => {
    const d = el.current;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={el}
      className={wide ? "wide" : ""}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal">
        <div className="sect">
          <h2>{title}</h2>
          <button className="round" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Title({ i, extra, desc, title }) {
  return (
    <div className="title">
      {pic(svc[i][0])}
      <div>
        <h1>{title || svc[i][3]}</h1>
        <p>{desc || svc[i][4]}</p>
      </div>
      <div className="op">{extra}</div>
    </div>
  );
}
export function Stripe({ id, title, sub, children }) {
  return (
    <div className="stripe">
      <div>
        {children}
        <h2>{title}</h2>
        <p>{sub}</p>
      </div>
      {pic(id)}
    </div>
  );
}
export function Product({ id, name, val }) {
  return (
    <div className="product">
      {pic(id, "photo", name)}
      <div>
        <b>{name}</b>
        <strong>¥{val}</strong>
      </div>
    </div>
  );
}
