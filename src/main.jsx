import React, { useState as useS, useEffect as useE, useRef } from "react";
import { createRoot } from "react-dom/client";
import QRCode from "qrcode";
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Check,
  CheckCircle2,
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  Copy,
  Sparkles,
  Mic,
  History,
  Send,
  X,
  MapPin,
  Clock3,
  Store,
  Volume2,
  LockKeyhole,
  ShieldCheck,
  CalendarDays,
  Download,
  FileText,
  ScanLine,
  PenLine,
  RefreshCw,
  ArrowUp,
  MessagesSquare,
  ReceiptText,
  NotebookPen,
  Package,
  Info,
  BookOpen,
  Headset,
  Play,
  Pause,
  Square,
  BookOpenCheck,
  Map,
  Utensils,
  BedDouble,
  Languages,
  Table2,
  Wifi,
  Mail,
  Image,
  UserRound,
  Coffee,
  House,
  Accessibility,
  Printer,
} from "lucide-react";
import "./style.css";

const svc = [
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
const path = (i) => "./art/" + i + ".png";
const pic = (i, c = "art", alt = "") => (
  <img className={c} src={path(i)} alt={alt} />
);
const goto = (i, n = 0) => {
  location.hash = svc[i][0] + (n ? "/" + n : "");
};
const getRoute = () => {
  const [slug, v] = location.hash.slice(1).split("/");
  return [
    Math.max(
      0,
      svc.findIndex((x) => x[0] === slug),
    ),
    Number(v) || 0,
  ];
};
const Tag = ({ children, green = false }) => (
  <span className={"tag" + (green ? " green" : "")}>{children}</span>
);
function B({ children, className = "", onClick, icon: I, ...rest }) {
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
const Action = ({ children, onClick, icon: I }) => (
  <button className="link" onClick={onClick}>
    {I && <I />}
    {children}
  </button>
);
function Section({ icon: I, children, action }) {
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
function Tabs({ items, selected, change }) {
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
function Note({ children, icon: I = Info }) {
  return (
    <div className="note">
      <I />
      {children}
    </div>
  );
}
function Bubble({ user, children }) {
  return (
    <div className={"bubble" + (user ? " mine" : "")}>
      {pic(user ? "av-lin" : "tt-chat", "portrait")}
      <div>{children}</div>
    </div>
  );
}
function Ask({ hint = "继续输入…", send, hero = false }) {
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
function Bot({ children, tools, title = "豚豚助手", badge, foot, aside = "" }) {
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
function Dialog({ title, close, children, wide }) {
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
const recent = [
  [1, 2, "小满陶作", "店铺预览", "14:30"],
  [2, 2, "江城精工", "诊断报告", "11:20"],
  [4, 2, "写给十年后的自己", "私密草稿", "昨天"],
];
function Home({ open }) {
  const route = (q) => {
    const k = [
      /开店|摊|商品|店铺|市集/,
      /诊断|企业|公司|转型|工厂/,
      /巴公|英语|英文|住|周边|早餐|酒店|交通/,
      /写|信|十年|胶囊|NFC/,
      /咖啡|计时|培训|远程|班/,
    ].findIndex((r) => r.test(q));
    if (k !== -1) goto(1 + k, k === 0 ? 1 : k === 2 && /早餐/.test(q) ? 1 : 0);
    else open("服务导航");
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
        </div>
      </div>
      <div className="wrap deck">
        <div className="cards">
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
        <div className="homebottom">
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
function Header({ i, open }) {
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
function Title({ i, extra, desc, title }) {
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
function Stripe({ id, title, sub, children }) {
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
function Product({ id, name, val }) {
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
const baseShop = [
  "我的摊位叫小满陶作。",
  "在黎黄陂路市集，下午两点出摊。",
  "斑点杯48元，小花瓶68元。",
];
function parseShop(lines) {
  const name =
    lines[0]
      .replace(/^.*?(?:叫做|叫|名为|是)/, "")
      .replace(/[。！]$/, "")
      .slice(0, 18) || "我的店铺";
  const [place = "", time = ""] = lines[1]
    .replace(/^在/, "")
    .replace(/[。！]$/, "")
    .split(/[，,]/);
  const items = lines[2]
    .split(/[,，、。]/)
    .filter(Boolean)
    .map((v) =>
      v.match(/^(.+?)(?:卖|价格|售价|[¥￥])?\s*(\d+(?:\.\d+)?)\s*元?/),
    )
    .filter(Boolean)
    .map((m) => [m[1].trim(), m[2]]);
  return { name, place, time, items };
}
function Qr({ shop, done }) {
  const [qr, set] = useS("");
  useE(() => {
    QRCode.toDataURL(
      shop.name +
        "\n" +
        shop.place +
        " " +
        shop.time +
        "\n" +
        shop.items.map(([k, v]) => k + " ¥" + v).join("\n"),
      { width: 300, margin: 2, color: { dark: "#193465" } },
    ).then(set);
  }, []);
  return (
    <Dialog title="扫码分享店铺" close={done}>
      <div className="center">
        {pic("market")}
        <h2>{shop.name}</h2>
        <p>
          {shop.place} · {shop.time}
        </p>
        {qr && <img className="code" alt="店铺名片二维码" src={qr} />}
        <Note>扫码查看店铺文字名片，包含商品和价格。</Note>
      </div>
    </Dialog>
  );
}
function Market({ n, set, toast }) {
  const [lines, L] = useS(baseShop),
    [temp, T] = useS(lines),
    [ask, A] = useS("斑点杯多少钱？");
  const shop = parseShop(lines),
    item = shop.items.find(([p]) => ask.includes(p)),
    answer = /几点|时间|出摊/.test(ask)
      ? shop.time
      : /哪|位置|地址/.test(ask)
        ? shop.place
        : item && /多少|价格|价钱|贵|钱|售价/.test(ask)
          ? item[0] + " " + item[1] + " 元一个。"
          : "店主还没有提供这条信息，请向摊主确认。";
  function submit() {
    if (!temp.every((a) => a.trim()) || !parseShop(temp).items.length)
      return toast("请写清店名、地点和商品价格");
    L(temp);
    set(2);
  }
  const chat = n === 3;
  return (
    <>
      <Title
        i={1}
        extra={
          <>
            <B
              icon={PenLine}
              onClick={() => {
                T(lines);
                set(1);
              }}
            >
              编辑资料
            </B>
            <B className="primary" icon={ScanLine} onClick={() => set(4)}>
              扫码分享
            </B>
          </>
        }
      />
      <div className="work">
        <Bot
          title={chat ? "店铺助手" : "豚豚开店助手"}
          badge={chat ? "试聊中" : "随时为你服务"}
          tools={<Tag>{chat ? "顾客视角" : "三句话开店"}</Tag>}
          foot={
            chat ? (
              <>
                <div className="picks">
                  {["几点出摊？", "摊位在哪？", "能邮寄吗？"].map((q) => (
                    <button key={q} onClick={() => A(q)}>
                      {q}
                    </button>
                  ))}
                </div>
                <Ask hint="像顾客一样问问…" send={(q) => q && A(q)} />
              </>
            ) : n === 1 ? (
              <B className="primary full" onClick={submit} icon={Sparkles}>
                生成店铺
              </B>
            ) : (
              <B
                icon={PenLine}
                className="full"
                onClick={() => {
                  T(lines);
                  set(1);
                }}
              >
                修改三句话
              </B>
            )
          }
        >
          {chat ? (
            <>
              <Bubble>欢迎光临{shop.name}！想了解哪件商品？</Bubble>
              <Bubble user>{ask}</Bubble>
              <Bubble>{answer}</Bubble>
              <Note icon={ShieldCheck}>仅根据当前店铺的资料回答。</Note>
            </>
          ) : n === 1 ? (
            <>
              <Bubble>告诉我这三件事，就能生成你的店铺。</Bubble>
              {["店铺名称", "地点和营业时间", "商品与价格"].map((t, k) => (
                <label key={t}>
                  {t}
                  <input
                    value={temp[k]}
                    maxLength={40}
                    onChange={(e) =>
                      T(temp.map((v, j) => (j === k ? e.target.value : v)))
                    }
                  />
                </label>
              ))}
              <Note icon={ShieldCheck}>只展示你填写的商品信息。</Note>
            </>
          ) : (
            <>
              <Bubble>店名、出摊地点和商品是什么？</Bubble>
              <Bubble user>
                {lines.map((l) => (
                  <div key={l}>{l}</div>
                ))}
              </Bubble>
              <Bubble>
                我整理好了店铺和 {shop.items.length}{" "}
                张商品卡。请核对一下价格，也可以试试店铺助手。
              </Bubble>
              <div className="picks">
                <button onClick={() => set(3)}>
                  试问店铺助手 <ArrowRight />
                </button>
              </div>
            </>
          )}
        </Bot>
        <section className="panel result">
          <Section
            icon={Store}
            action={
              <Tabs
                items={["店铺预览", "商品管理"]}
                selected={n === 5 ? 1 : 0}
                change={(k) => set(k ? 5 : 2)}
              />
            }
          >
            我的店铺
          </Section>
          <Stripe
            id="market"
            title={shop.name}
            sub={
              <>
                <MapPin />
                {shop.place} <em /> <Clock3 />
                {shop.time}
              </>
            }
          >
            <Tag green>营业中</Tag>
          </Stripe>
          <Section action={<small>共 {shop.items.length} 件</small>}>
            {n === 5 ? "商品管理" : "在售商品"}
          </Section>
          {n === 5 ? (
            shop.items.map(([k, v]) => (
              <div className="row prodrow" key={k}>
                {pic(
                  k.includes("杯")
                    ? "cup"
                    : k.includes("瓶")
                      ? "vase"
                      : "market",
                  "prodicon",
                )}
                <b>{k}</b>
                <Tag green>在售</Tag>
                <strong>¥{v}</strong>
                <Action
                  onClick={() => {
                    T(lines);
                    set(1);
                  }}
                >
                  编辑价格
                </Action>
              </div>
            ))
          ) : (
            <div className="products">
              {shop.items.map(([k, v]) => (
                <Product
                  key={k}
                  id={
                    k.includes("杯")
                      ? "cup"
                      : k.includes("瓶")
                        ? "vase"
                        : "market"
                  }
                  name={k}
                  val={v}
                />
              ))}
            </div>
          )}
          <div className="tail">
            <Note icon={ShieldCheck}>商品信息由摊主提供</Note>
            <B icon={MessagesSquare} onClick={() => set(chat ? 2 : 3)}>
              {chat ? "退出试聊" : "问问店铺助手"}
            </B>
          </div>
        </section>
      </div>
      {n === 4 && <Qr shop={shop} done={() => set(2)} />}
    </>
  );
}

const audits = [
  [
    "江城精工",
    "精密制造",
    "订单靠手工录入，仓库每天更新库存表。",
    "每天从邮件抄订单，还要核对库存。",
    "仓库每天更新 Excel。",
    [
      ["订单录入", "从邮件中提取订单，交由业务员核对", "5–7", "5,000–7,000"],
      ["库存核对", "比对库存表，列出数量不足的物料", "3–5", "3,000–5,000"],
      ["交付提醒", "读取交期，每天生成待办清单", "2–3", "2,000–3,000"],
    ],
  ],
  [
    "汉口花房",
    "零售花艺",
    "花材由店长手动盘点，订花信息散在聊天里。",
    "反复问顾客送达时间，还要整理贺卡。",
    "每天有一份花材库存表。",
    [
      ["订单整理", "从聊天记录中提取花款和送达时间", "3–5", "3,000–5,000"],
      ["备货核对", "合并当日订单与花材表，提示缺货", "4–6", "4,000–6,000"],
      ["贺卡助手", "整理顾客原话，打印前交店员确认", "2–3", "2,000–3,000"],
    ],
  ],
  [
    "晴川会展",
    "会展服务",
    "参会名单、物料台账和执行表分开维护。",
    "登记信息重复，物料清单经常改。",
    "按活动维护共享表格。",
    [
      ["报名去重", "比对报名表，标记重复项供复查", "3–4", "3,000–4,000"],
      ["物料跟单", "比对两版清单，生成采购变更单", "4–6", "4,000–6,000"],
      ["会务提醒", "按执行表整理每个岗位的待办", "2–3", "2,000–3,000"],
    ],
  ],
];
function Diagnosis({ n, set }) {
  const [idx, select] = useS(0),
    [name, sector, intro, reply, tool, rows] = audits[idx];
  const [detail, focus] = useS(0);
  const [a, b, d] = rows[detail];
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          "\ufeff" +
            [
              name + " · AI 转型诊断报告（样例）",
              sector,
              intro,
              ...rows.map(
                ([i, t, p, q]) => i + "　" + t + "　" + p + " 天　¥" + q,
              ),
              "估算按单人开发 1,000 元 / 人天，未含第三方费用。请人工复核。",
            ].join("\n\n"),
        ],
        { type: "text/plain;charset=utf-8" },
      ),
    );
    const link = document.createElement("a");
    link.download = name + "-AI诊断报告.txt";
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  return (
    <>
      <Title
        i={2}
        extra={
          <>
            <B icon={BookOpen} onClick={() => set(4)}>
              样例报告
            </B>
            <B className="primary" icon={Download} onClick={() => set(5)}>
              下载报告
            </B>
          </>
        }
      />
      <div className="work">
        <Bot
          title="豚豚诊断顾问"
          badge="访谈记录"
          tools={<Tag>8 / 8</Tag>}
          foot={
            n === 1 ? (
              <Note icon={CheckCircle2}>访谈完成，已整理右侧摘要。</Note>
            ) : (
              <B className="full" icon={RefreshCw} onClick={() => set(1)}>
                回顾访谈
              </B>
            )
          }
        >
          <div className="progress">
            <div style={{ width: "100%" }} />
          </div>
          <Bubble>日常工作里，哪一步最费时间？</Bubble>
          <Bubble user>{reply}</Bubble>
          <Bubble>目前用什么工具管理这些数据？</Bubble>
          <Bubble user>{tool}</Bubble>
          {n === 1 ? (
            <>
              <Bubble>哪些步骤需要人工确认？</Bubble>
              <Bubble user>提交前，请业务负责人再核对一遍。</Bubble>
            </>
          ) : (
            <Bubble>我整理了三个试点建议，点击每一项可以看落地步骤。</Bubble>
          )}
        </Bot>
        {n === 1 ? (
          <section className="panel result report">
            <Section icon={NotebookPen} action={<Tag>访谈摘要</Tag>}>
              核对企业需求
            </Section>
            <Stripe id="diagnosis" title={name} sub={intro}>
              <span className="mini">{sector}　/　业务现状</span>
            </Stripe>
            <Section>我们聊到了这些</Section>
            <div className="auditlines">
              {[
                ["业务难点", reply],
                ["现有工具", tool],
                ["复核方式", "提交前由业务负责人核对。"],
              ].map(([t, v], j) => (
                <div key={t}>
                  <b>0{j + 1}</b>
                  <strong>{t}</strong>
                  <span>{v}</span>
                  <CheckCircle2 />
                </div>
              ))}
            </div>
            <div className="tail">
              <Note icon={ShieldCheck}>仅使用虚构企业资料</Note>
              <B icon={FileText} className="primary" onClick={() => set(2)}>
                查看诊断报告
              </B>
            </div>
          </section>
        ) : (
          <section className="panel result report">
            <Section icon={FileText} action={<Tag>样例报告</Tag>}>
              AI 转型诊断报告
            </Section>
            <Stripe id="diagnosis" title={name} sub={intro}>
              <span className="mini">{sector}　/　业务现状</span>
            </Stripe>
            <Section action={<small>点击查看落地步骤</small>}>
              优先试点的智能体
            </Section>
            <div className="reporttable">
              <div>
                <span>智能体</span>
                <span>具体任务</span>
                <span>工期</span>
                <span>预算区间</span>
                <span />
              </div>
              {rows.map(([name, task, days, budget], j) => {
                const Icon = [ReceiptText, Package, CalendarDays][j];
                return (
                  <button
                    key={name}
                    onClick={() => {
                      focus(j);
                      set(3);
                    }}
                  >
                    <b>
                      <Icon />
                      {name}
                    </b>
                    <span>{task}</span>
                    <span>{days} 天</span>
                    <strong>¥{budget}</strong>
                    <ChevronRight />
                  </button>
                );
              })}
            </div>
            <Note>按 1 人开发、1,000 元 / 人天估算，不含第三方服务费。</Note>
          </section>
        )}
      </div>
      {n === 3 && (
        <Dialog title={a + " · 试点计划"} close={() => set(2)}>
          <div className="plan">
            <Tag>
              {name}　·　{d} 天
            </Tag>
            <h2>{b}</h2>
            {[
              "选 20 条脱敏样本，人工整理一份标准结果。",
              "在测试环境导入样本，核对字段和异常提示。",
              "由业务负责人逐条复核，再决定是否接入正式流程。",
            ].map((t, i) => (
              <p key={i}>
                <b>0{i + 1}</b>
                {t}
              </p>
            ))}
            <B className="full primary" onClick={() => set(2)}>
              返回报告
            </B>
          </div>
        </Dialog>
      )}
      {n === 4 && (
        <Dialog title="样例报告" close={() => set(2)}>
          {audits.map(([name, s], j) => (
            <button
              className="row listing"
              key={name}
              onClick={() => {
                select(j);
                set(2);
              }}
            >
              {pic("diagnosis")}
              <b>{name}</b>
              {s}
              <ChevronRight />
            </button>
          ))}
        </Dialog>
      )}
      {n === 5 && (
        <Dialog title="下载诊断报告" close={() => set(2)}>
          <div className="center">
            {pic("diagnosis")}
            <h2>{name} · AI 转型诊断报告</h2>
            <p>业务现状、三项智能体建议、工期及预算</p>
          </div>
          <B icon={Download} className="full primary" onClick={download}>
            下载文本报告
          </B>
          <B
            icon={Printer}
            className="full"
            onClick={() => {
              set(2);
              setTimeout(() => window.print(), 200);
            }}
          >
            打印或另存为 PDF
          </B>
        </Dialog>
      )}
    </>
  );
}
const faqs = [
  [
    "建筑历史",
    "这栋楼是什么时候建的？",
    "When was this building built?",
    "巴公房子于 1910 年落成，由俄国茶商巴诺夫兄弟出资兴建。",
    "It was completed in 1910 for the Banov brothers, two Russian tea merchants.",
  ],
  [
    "早餐服务",
    "早餐几点开始？",
    "When is breakfast served?",
    "早餐时间是早上 7 点到 10 点，地点在一楼餐厅。",
    "Breakfast is served from 7 to 10 a.m. in the ground-floor restaurant.",
  ],
  [
    "入住退房",
    "最早几点能入住？",
    "What time can I check in?",
    "下午 2 点起可以入住，退房时间为中午 12 点。如需提前入住，请联系前台。",
    "Check-in starts at 2 p.m. and check-out is at noon. Please ask the front desk about early check-in.",
  ],
  [
    "周边交通",
    "附近有什么适合散步的地方？",
    "Where can I go for a walk?",
    "从巴公房子出发，可以沿黎黄陂路散步，顺路看看同兴里和泰兴里。",
    "Take a stroll along Lihuangpi Road and explore the lanes of Tongxingli and Taixingli along the way.",
  ],
  [
    "客房设施",
    "房间里有无线网络吗？",
    "Is there Wi-Fi in my room?",
    "客房提供无线网络，连接方式见房内的入住指南。",
    "Wi-Fi is available in your room. Check the guest guide for connection details.",
  ],
];
function Guest({ n, set }) {
  const [lang, setL] = useS(0),
    [other, O] = useS(""),
    k = n === 6 ? 4 : n >= 0 && n <= 3 ? n : 0,
    info = faqs[k],
    en = lang === 2,
    front = n === 5;
  function pick(j) {
    O("");
    set(j === 4 ? 6 : j);
  }
  function ask(t) {
    if (!t) return;
    const j = [
      /建|历史|history|built|banov|old/i,
      /早|餐|breakfast/i,
      /住|退|check/i,
      /周边|走|散步|附近|walk|nearby/i,
      /设施|无线|网络|wi.?fi/i,
    ].findIndex((r) => r.test(t));
    if (j !== -1) pick(j);
    else {
      O(t);
    }
  }
  return (
    <>
      <Title
        i={3}
        title={en ? "Bagong House" : null}
        desc={en ? "Ask about your stay or explore the neighborhood." : null}
        extra={
          <>
            <Tabs
              items={["双语", "中文", "EN"]}
              selected={lang}
              change={setL}
            />
            <B className="primary" icon={Headset} onClick={() => set(5)}>
              {en ? "Front desk" : "联系前台"}
            </B>
          </>
        }
      />
      <div className="work reverse">
        <section className="panel guestnav">
          <div className="hotel">
            {pic("guest")}
            <h2>巴公房子</h2>
            <span>BAGONG HOUSE　·　1910</span>
          </div>
          <div className="topics">
            {faqs.map(([s], i) => {
              const I = [BookOpen, Utensils, BedDouble, Map, Wifi][i];
              return (
                <button
                  key={s}
                  className={i === k ? "on" : ""}
                  onClick={() => pick(i)}
                >
                  <I />
                  {en
                    ? [
                        "History",
                        "Breakfast",
                        "Check-in",
                        "Getting around",
                        "Amenities",
                      ][i]
                    : s}
                  <ChevronRight />
                </button>
              );
            })}
          </div>
        </section>
        <Bot
          title={en ? "Tuntun · Guest assistant" : "豚豚住客助手"}
          badge={en ? "Online" : "中英文服务"}
          tools={
            <span className="muted">
              <Languages />
              {en ? "English" : "中文 / English"}
            </span>
          }
          foot={
            <>
              <div className="picks">
                {[1, 2, 3].map((i) => (
                  <button key={i} onClick={() => pick(i)}>
                    {faqs[i][en ? 2 : 1]}
                  </button>
                ))}
              </div>
              <Ask
                hint={en ? "Ask a question…" : "用中文或英文提问…"}
                send={ask}
              />
            </>
          }
        >
          <Bubble user>{other || info[lang === 1 ? 1 : 2]}</Bubble>
          <Bubble>
            {other ? (
              <>
                <p>这条信息需要前台确认，请勿发送证件信息。</p>
                <p>Please check with the front desk.</p>
              </>
            ) : (
              <>
                {lang !== 1 && <p>{info[4]}</p>}
                {!en && <p>{info[3]}</p>}
                {k === 0 ? (
                  <a
                    className="source"
                    target="_blank"
                    rel="noreferrer"
                    href="https://www.wuhan.gov.cn/sy/whyw/202205/t20220525_1976737.shtml"
                  >
                    <BookOpen />
                    武汉市政府 · 巴公房子复活记 <ArrowUpRight />
                  </a>
                ) : (
                  <small>
                    {k === 3
                      ? "《2026武汉旅游产品手册》· PDF 第 183 页"
                      : en
                        ? "Sample guest guide"
                        : "住宿须知 · 示例"}
                  </small>
                )}
              </>
            )}
          </Bubble>
          <Action icon={Headset} onClick={() => set(5)}>
            {en ? "Contact the front desk" : "需要帮助？联系前台"}
            <ChevronRight />
          </Action>
        </Bot>
      </div>
      {front && (
        <Dialog title="联系前台 · Front desk" close={() => set(0)}>
          <div className="center">
            {pic("tt-bubble", "bubbles")}
            <h2>转接人工服务</h2>
            <p>
              请勿发送身份证件、护照或支付信息。
              <br />
              Please keep your personal details private.
            </p>
            <Note>预览环境未接入酒店前台，未发起真实通话。</Note>
          </div>
          <B className="primary full" onClick={() => set(0)}>
            返回对话
          </B>
        </Dialog>
      )}
    </>
  );
}

const initialLetter =
  "今天下班，我坐了最后一班轮渡。\n风很大，江面上全是碎金。\n十年后的你，还会绕远路去看江吗？";
function Capsule({ n, set, toast }) {
  const [letter, write] = useS(initialLetter),
    [draft, D] = useS(initialLetter),
    [cover, C] = useS("letter"),
    [ok, save] = useS(false);
  const change = (t) => {
    write(t);
    save(false);
  };
  return (
    <>
      <Title
        i={4}
        extra={
          <>
            <Tag>
              <LockKeyhole />
              仅自己可见
            </Tag>
            <B icon={Image} onClick={() => set(3)}>
              更换配图
            </B>
          </>
        }
      />
      <div className="work">
        {n === 1 ? (
          <section className="panel result edit">
            <Section
              icon={PenLine}
              action={<Action onClick={() => set(2)}>取消</Action>}
            >
              编辑信件
            </Section>
            <div className="rule">
              <b>写给十年后的自己</b>
              <small>{draft.length} / 155</small>
            </div>
            <textarea
              aria-label="编辑信件正文"
              rows="8"
              maxLength={155}
              value={draft}
              onChange={(e) => D(e.target.value)}
            />
            <Note icon={LockKeyhole}>确认前不会保存信件。</Note>
            <B
              className="full primary"
              icon={Check}
              onClick={() => {
                if (!draft.trim()) return toast("写下你想说的话");
                change(draft);
                set(2);
              }}
            >
              更新预览
            </B>
          </section>
        ) : n === 3 ? (
          <section className="panel result coverpick">
            <Section
              icon={Image}
              action={<Action onClick={() => set(2)}>返回</Action>}
            >
              为信件选一张图
            </Section>
            {["letter", "wuhan"].map((p, i) => (
              <button
                className={cover === p ? "chosen" : ""}
                key={p}
                onClick={() => {
                  C(p);
                  save(false);
                }}
              >
                {pic(p, "scene")}
                <span>
                  {i ? "豚豚在江畔" : "最后一班轮渡"}
                  {cover === p && <CheckCircle2 />}
                </span>
              </button>
            ))}
            <B className="full primary" onClick={() => set(2)}>
              使用这张图
            </B>
          </section>
        ) : (
          <Bot
            title="豚豚陪你写"
            badge="对话整理"
            tools={
              <Tag>
                <Clock3 />
                02:18
              </Tag>
            }
            foot={
              <Ask
                hint="还想补充些什么？"
                send={(q) => {
                  if (!q) return;
                  D((letter + "\n" + q).slice(0, 155));
                  set(1);
                }}
              />
            }
          >
            <Bubble>今天有没有一个瞬间，让你想留给十年后的自己？</Bubble>
            <Bubble user>
              我下班坐了最后一班轮渡。风好大，江面上全是碎金。
            </Bubble>
            <Bubble>想问未来的自己一个什么问题？</Bubble>
            <Bubble user>还会不会绕远路去看江？</Bubble>
            <Bubble>我把你的话整理成了一封信。读一读，有想改的地方吗？</Bubble>
          </Bot>
        )}
        {n === 5 ? (
          <section className="panel result nfcview">
            <Section
              icon={Wifi}
              action={
                <Tag>
                  <LockKeyhole />
                  仅自己可见
                </Tag>
              }
            >
              NFC 卡预览
            </Section>
            <div className="nfcstage">
              <div className="nfc">
                {pic(cover, "scene")}
                <b>Mark印</b>
                <Wifi />
                <h2>2036.12.18</h2>
              </div>
            </div>
            <div className="tail">
              <Note icon={LockKeyhole}>
                卡面不显示正文。当前仅预览，未写入实体卡。
              </Note>
              <B className="primary" onClick={() => set(2)}>
                返回信件
              </B>
            </div>
          </section>
        ) : (
          <section className="panel result capsule">
            <Section
              icon={Mail}
              action={
                <small>
                  <LockKeyhole />
                  {ok ? "本次预览已确认" : "尚未保存"}
                </small>
              }
            >
              信件预览
            </Section>
            <article className="letter">
              <div className="letterimg">
                {pic(cover, "scene", "武汉江景插画")}
                <span>2036.12.18 开启</span>
              </div>
              <div className="paper">
                <h2>写给十年后的自己</h2>
                <p>{n === 1 ? draft : letter}</p>
                <small>2026.12.18　·　武汉</small>
              </div>
            </article>
            {n === 1 || n === 3 ? (
              <Note icon={Image}>
                正在预览当前{n === 1 ? "文字" : "配图"}，你可以继续调整。
              </Note>
            ) : (
              <div className="tail">
                <Action icon={Wifi} onClick={() => set(5)}>
                  NFC 卡预览
                </Action>
                <div className="op">
                  <B
                    icon={PenLine}
                    onClick={() => {
                      D(letter);
                      set(1);
                    }}
                  >
                    编辑原文
                  </B>
                  <B className="primary" icon={Check} onClick={() => set(4)}>
                    确认并保存
                  </B>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
      {n === 4 && (
        <Dialog title="确认这封信" close={() => set(2)}>
          <div className="center">
            {pic("capsule")}
            <h2>2036 年 12 月 18 日开启</h2>
            <p>这封信仅供自己阅读。</p>
          </div>
          <Note icon={LockKeyhole}>
            隐私预览 · 只保留到离开本页，不上传信件。
          </Note>
          <B
            className="full primary"
            icon={Check}
            onClick={() => {
              save(true);
              set(5);
            }}
          >
            确认内容，保留在本页
          </B>
          <B className="full" onClick={() => set(2)}>
            再读一遍
          </B>
        </Dialog>
      )}
    </>
  );
}
const shifts = [
  ["今天", "12.18", "14:00 – 16:00", "咖啡制作"],
  ["明天", "12.19", "10:00 – 12:00", "咖啡制作"],
  ["周日", "12.20", "15:00 – 17:00", "远程接待"],
];
const clock = (v) =>
  [v / 3600, (v / 60) % 60, v % 60]
    .map((x) => String(Math.floor(x)).padStart(2, "0"))
    .join(":");
function CoffeePage({ n, set, toast }) {
  const [large, Z] = useS(false),
    [running, R] = useS(true),
    [time, T] = useS(5400),
    [over, F] = useS(false),
    [trained, U] = useS(false),
    [slots, S] = useS([true, true, true]);
  const [audio, A] = useS(false);
  useE(() => {
    if (!running || over || n === 4 || location.search.includes("capture"))
      return;
    const start = Date.now();
    const tm = setInterval(
      () => T(time + Math.floor((Date.now() - start) / 1000)),
      500,
    );
    return () => clearInterval(tm);
  }, [running, over, n]);
  const wage = ((time * 24) / 3600).toFixed(2);
  function speak() {
    if (!window.speechSynthesis) return toast("当前浏览器未提供语音朗读。");
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(
      "机器人咖啡厅，工作时长" +
        Math.floor(time / 3600) +
        "小时" +
        Math.floor((time / 60) % 60) +
        "分。已计薪" +
        wage +
        "元。今天下午两点到四点，咖啡制作。",
    );
    u.lang = "zh-CN";
    speechSynthesis.speak(u);
  }
  function voice() {
    const Voice = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Voice) return toast("当前浏览器不支持语音，请使用键盘操作。");
    const v = new Voice();
    v.lang = "zh-CN";
    v.onstart = () => A(true);
    v.onend = () => A(false);
    v.onerror = () => toast("未识别到语音，请检查麦克风权限。");
    v.onresult = (e) => {
      const words = e.results[0][0].transcript;
      if (/排班/.test(words)) set(1);
      else if (/培训/.test(words)) set(2);
      else if (/计时|时长/.test(words)) speak();
      else if (/大字/.test(words)) {
        Z(true);
        set(0);
      } else toast("请说“查看排班”或“查看培训”。");
    };
    v.start();
  }
  return (
    <div className={large ? "large" : ""}>
      <Title
        i={5}
        extra={
          <>
            <B icon={Accessibility} onClick={() => Z(!large)}>
              {large ? "标准字号" : "大字模式"}
            </B>
            <B icon={Volume2} onClick={speak}>
              朗读
            </B>
            <B className="primary" icon={Mic} onClick={() => set(5)}>
              语音操作
            </B>
          </>
        }
      />
      {n === 1 || n === 2 ? (
        <div className="work">
          <section className="panel result staff">
            <Section icon={UserRound}>我的工作台</Section>
            <div className="center staffpic">
              {pic("coffee")}
              <h2>员工 07</h2>
              <small>远程咖啡师　·　模拟账号</small>
            </div>
            <div className="topics">
              {["我的排班", "岗前培训"].map((t, j) => (
                <button
                  key={t}
                  className={n === j + 1 ? "on" : ""}
                  onClick={() => set(j + 1)}
                >
                  {j ? <BookOpen /> : <CalendarDays />}
                  {t}
                  <ChevronRight />
                </button>
              ))}
            </div>
            <B icon={ArrowLeft} className="full" onClick={() => set(0)}>
              返回上岗计时
            </B>
          </section>
          {n === 1 ? (
            <section className="panel result schedule">
              <Section
                icon={CalendarDays}
                action={
                  <B icon={PenLine} onClick={() => set(3)}>
                    设置可用时段
                  </B>
                }
              >
                我的排班
              </Section>
              <div className="week">
                <h2>2026 年 12 月</h2>
                <span>14 日 — 20 日</span>
              </div>
              <div className="weekdays">
                {["一", "二", "三", "四", "五", "六", "日"].map((d, i) => (
                  <div className={i === 4 ? "selected" : ""} key={d}>
                    周{d}
                    <b>{14 + i}</b>
                    {slots[i - 4] && <i />}
                  </div>
                ))}
              </div>
              <div className="shiftlist">
                {shifts.map(([d, t, h, j], i) => (
                  <div key={t} className="row">
                    <b>
                      {d} {t}
                    </b>
                    <span>{slots[i] ? h : "休息"}</span>
                    <span>{slots[i] ? j : "—"}</span>
                    <Tag green={!i && running && !over}>
                      {!slots[i]
                        ? "休息"
                        : i
                          ? "待上岗"
                          : over
                            ? "已完成"
                            : running
                              ? "进行中"
                              : "已暂停"}
                    </Tag>
                  </div>
                ))}
              </div>
              <Note icon={CalendarDays}>
                排班依据你的可用时段，后续班次可以调整。
              </Note>
            </section>
          ) : (
            <section className="panel result lesson">
              <Section icon={BookOpenCheck} action={<Tag>选修课</Tag>}>
                岗前培训
              </Section>
              <Stripe
                id="tt-bubble"
                title="服务礼仪"
                sub="顾客需要帮助时，先问一句。"
              >
                <span className="mini">第 03 课　/　远程服务</span>
              </Stripe>
              <Section>在咖啡厅遇到这样的情况</Section>
              <Bubble>
                顾客在点单台前停了一会儿，没有选饮品。你可以怎么问？
              </Bubble>
              <Bubble user>您好，需要我为您介绍今天的饮品吗？</Bubble>
              <Note icon={ShieldCheck}>
                确认需求后再操作。遇到无法解决的问题，请联系现场同事。
              </Note>
              <div className="tail">
                <Action onClick={() => set(0)}>返回工作台</Action>
                <B
                  className="primary"
                  icon={Check}
                  onClick={() => {
                    U(true);
                    set(0);
                    toast("服务礼仪已打卡");
                  }}
                >
                  {trained ? "已完成，返回" : "完成学习并打卡"}
                </B>
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="coffeegrid">
          <section className="panel timer">
            <div className="tcontent">
              <span className="muted">员工 07　·　模拟账号</span>
              <Tag green>
                {over ? "已下岗" : running ? "正在上岗" : "暂停计时"}
              </Tag>
              <div className="digits">{clock(time)}</div>
              <p>
                本班计薪 <strong>¥{wage}</strong>
                <em /> 时薪 24 元
              </p>
              <div className="op">
                {over ? (
                  <B
                    onClick={() => {
                      F(false);
                      T(0);
                      R(true);
                    }}
                    icon={Play}
                  >
                    重新上岗
                  </B>
                ) : (
                  <>
                    <B
                      icon={running ? Pause : Play}
                      onClick={() => R(!running)}
                    >
                      {running ? "暂停计时" : "继续计时"}
                    </B>
                    <B icon={Square} className="primary" onClick={() => set(4)}>
                      结束上岗
                    </B>
                  </>
                )}
              </div>
            </div>
            {pic("coffee")}
          </section>
          <section className="panel train">
            <Section
              icon={BookOpenCheck}
              action={
                <Action onClick={() => set(2)}>
                  查看培训
                  <ChevronRight />
                </Action>
              }
            >
              岗前培训
            </Section>
            {["设备安全", "远程操作", "服务礼仪"].map((s, j) => (
              <button
                key={s}
                onClick={() => (j === 2 ? set(2) : toast(s + "课程已打卡"))}
              >
                <CheckCircle2 className={j !== 2 || trained ? "good" : ""} />
                <b>{s}</b>
                <small>
                  {j === 2 && !trained ? "选修 · 待学习" : "已打卡"}
                </small>
              </button>
            ))}
            <Note icon={ShieldCheck}>两门必修课程已完成，可以上岗。</Note>
          </section>
          <section className="panel rota">
            <Section
              icon={CalendarDays}
              action={
                <div className="op">
                  <Action onClick={() => set(3)}>设置可用时段</Action>
                  <B icon={Table2} onClick={() => set(1)}>
                    查看排班
                  </B>
                </div>
              }
            >
              我的排班
            </Section>
            <div className="days">
              {shifts.map(([day, date, hour, job], i) => (
                <button
                  key={date}
                  onClick={() => set(1)}
                  className={i === 0 ? "selected" : ""}
                >
                  <div>
                    <b>
                      {day}　{date}
                    </b>
                    <Tag green={!i && running && !over}>
                      {!slots[i]
                        ? "休息"
                        : i
                          ? "待上岗"
                          : over
                            ? "已完成"
                            : running
                              ? "进行中"
                              : "已暂停"}
                    </Tag>
                  </div>
                  <h2>{slots[i] ? hour : "暂无班次"}</h2>
                  <span>
                    <Coffee />
                    {slots[i] ? job : "未安排"}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
      {n === 3 && (
        <Dialog title="可用时段" close={() => set(0)}>
          <p>选择你方便工作的时间，正在进行的班次保持不变。</p>
          {shifts.map(([d, t, h], i) => (
            <label key={t} className="row">
              <b>
                {d} {t}
              </b>
              {h}
              <input
                type="checkbox"
                disabled={!i}
                checked={slots[i]}
                onChange={() => S(slots.map((v, j) => (i === j ? !v : v)))}
              />
            </label>
          ))}
          <B className="full primary" onClick={() => set(1)}>
            按可用时段排班
          </B>
        </Dialog>
      )}
      {n === 4 && (
        <Dialog title="确认下岗" close={() => set(0)}>
          <div className="center">
            {pic("coffee")}
            <h2>本班计薪 ¥{wage}</h2>
            <p>累计 {clock(time)}　·　24 元 / 小时</p>
          </div>
          <Note>按实际计时秒数折算，暂停时段不计入。示例不涉及真实支付。</Note>
          <B
            className="full primary"
            onClick={() => {
              F(true);
              R(false);
              set(0);
            }}
          >
            确认结束上岗
          </B>
          <B className="full" onClick={() => set(0)}>
            继续工作
          </B>
        </Dialog>
      )}
      {n === 5 && (
        <Dialog title="语音操作" close={() => set(0)}>
          <div className="center">
            {pic("tt-bubble", "bubbles")}
            <h2>{audio ? "正在聆听…" : "可以这样对我说"}</h2>
          </div>
          <div className="picks">
            {["查看排班", "查看培训", "朗读时长", "大字模式"].map((s, i) => (
              <button
                key={i}
                onClick={() => {
                  set(i < 2 ? i + 1 : 0);
                  if (i === 2) speak();
                  if (i === 3) Z(true);
                }}
              >
                {s}
              </button>
            ))}
          </div>
          <B
            className="full primary"
            disabled={audio}
            icon={Mic}
            onClick={voice}
          >
            开始说话
          </B>
          <Note>需要浏览器的语音识别与麦克风权限。</Note>
        </Dialog>
      )}
    </div>
  );
}
function App() {
  const [[i, n], route] = useS(getRoute),
    [modal, open] = useS(""),
    [message, M] = useS(""),
    timer = useRef();
  useE(() => {
    function sync() {
      route(getRoute());
      open("");
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  function toast(t) {
    M(t);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => M(""), 3200);
  }
  const Page = [Home, Market, Diagnosis, Guest, Capsule, CoffeePage][i];
  useE(() => {
    document.title = svc[i][1] + " · 数命 SPU 社区";
  }, [i]);
  return (
    <>
      <Header i={i} open={open} />
      <div className={i ? "wrap inside" : ""}>
        <Page n={n} set={(k) => goto(i, k)} open={open} toast={toast} />
      </div>
      {modal && (
        <Dialog title={modal} close={() => open("")}>
          {modal === "个人中心" && (
            <div className="center">
              {pic("av-lin")}
              <h2>小林</h2>
              <p>武汉 · 社区体验账号</p>
            </div>
          )}
          {modal === "服务导航"
            ? svc.slice(1).map(([id, title, sub], i) => (
                <button
                  className="row listing"
                  key={id}
                  onClick={() => goto(i + 1)}
                >
                  {pic(id)}
                  <b>{title}</b>
                  {sub}
                  <ChevronRight />
                </button>
              ))
            : (modal === "社区消息"
                ? [
                    [5, 1, "今日咖啡厅排班", "14:00 – 16:00", ""],
                    ...recent.slice(0, 2),
                  ]
                : recent
              ).map(([i, j, t, s, m]) => (
                <button
                  key={t}
                  className="row listing"
                  onClick={() => {
                    open("");
                    goto(i, j);
                  }}
                >
                  {pic(svc[i][0])}
                  <b>{t}</b>
                  {s} {m}
                  <ChevronRight />
                </button>
              ))}
        </Dialog>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
