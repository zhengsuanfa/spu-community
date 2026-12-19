import React, { useState as useS, useEffect as useE, useRef, useMemo } from "react";
import QRCode from "qrcode";
import { phoneBase, phoneHint } from "../lan.js";
import {
  ArrowLeft,
  BookOpen,
  Bot as BotIcon,
  Camera,
  Candy,
  Check,
  CircleCheck,
  ClipboardCheck,
  Clock3,
  Coffee,
  Copy,
  Droplets,
  Eraser,
  ExternalLink,
  Flower2,
  Gem,
  Gift,
  Citrus,
  Cookie,
  ImagePlus,
  Shirt,
  Leaf,
  Mail,
  MapPin,
  Mic,
  MicOff,
  Package,
  Palette,
  PenLine,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Square,
  Store,
  Timer,
  TriangleAlert,
  UserRound,
  WandSparkles,
  Wifi,
  X,
} from "lucide-react";
import { pic, Tag, B, Section, Tabs, Note, Bubble, Ask, Bot, Dialog, Title, useStored } from "../ui.jsx";
import { runTask, streamTask, shrinkImage, AiClientError } from "../ai.js";
import { AiBadge, Thinking, StreamText, CountUp, useCountUp, useAiStatus, snapLabel } from "../ai-ui.jsx";
import {
  reply,
  pack,
  unpack,
  runTests,
  judge,
  autoCases,
  findHype,
  dropHype,
  ruleBuild,
  hydrate,
  priceText,
  unitLabel,
  countUnit,
  money,
  fmtMs,
  fmtClock,
  ready,
  FIELD,
} from "./market/brain.js";
import { SAMPLES, DEMO_NEW, DEMO_HYPE } from "./market/samples.js";
import { SNAP } from "./market/samples-ai.js";
import "./market.css";

const LIMIT = 10 * 60 * 1000; // 验收标准：三句话到上线 ≤ 10 分钟
const SAYS = [
  ["第一句", "店名与经营者", "比如：我是做手工皂的老李，店名叫江滩皂坊。"],
  ["第二句", "地点与出摊时间", "比如：每周六下午两点到六点在黎黄陂路市集出摊。"],
  ["第三句", "商品与价格", "比如：手工拉坯的斑点杯48元一个，小花瓶68元。"],
];
const MAX_PHOTOS = 3;

/* ---------- 小工具 ---------- */
// 发给后端的店铺资料：只带问答需要的字段
const wire = (s) => ({
  name: s.name,
  ownerFull: s.ownerFull || "",
  place: s.place || "",
  time: s.time || "",
  contact: s.contact || "",
  intro: s.intro || "",
  extras: s.extras || [],
  items: s.items.map(({ n, p, u, note, desc, tags }) => ({ n, p, u, note, desc, tags })),
});
const hash = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};
const errOf = (e) => ({ code: e?.code || "upstream", friendly: e instanceof AiClientError ? e.friendly : String(e?.message || e || "模型暂不可用") });
const srcBadge = (src, extra = {}) =>
  src?.source === "ai" ? (
    src.snapshot ? (
      // 样例快照：事先用同一任务真实调用 SAIG 生成并保存，标「快照 · 日期」，不显示耗时
      <AiBadge source="snapshot" model={src.model} label={snapLabel("快照", src.snapshot)} {...extra} />
    ) : (
      <AiBadge source="ai" model={src.model} ms={src.ms} label="SAIG 生成" {...extra} />
    )
  ) : (
    <AiBadge source="rule" error={src?.error} {...extra} />
  );

/* ---------- 店铺数据 ---------- */
function useShops() {
  const [mine, setMine] = useStored("market-mine", []);
  const shops = useMemo(() => {
    const list = SAMPLES.map((s, k) => {
      const o = mine.find((m) => m.id === s.id);
      const lines = o ? o.lines : s.lines;
      const snap = !o && SNAP[s.id];
      const shop = o && o.shop ? hydrate(o.shop, lines) : snap ? hydrate(snap.shop, lines) : ruleBuild(lines);
      const src = o ? o.src || { source: "rule" } : snap ? { source: "ai", model: snap.model, ms: snap.ms, snapshot: snap.at } : { source: "rule" };
      const same = lines.join("\n") === s.lines.join("\n");
      return { ...s, no: k + 1, sample: true, lines, ms: o && o.ms, genMs: o && o.src && o.src.ms, at: o && o.at, src, photos: (o && o.photos) || [], tests: same ? s.tests : null, shop };
    });
    mine
      .filter((m) => !SAMPLES.some((s) => s.id === m.id))
      .forEach((m) => list.push({ ...m, sample: false, genMs: m.src && m.src.ms, src: m.src || { source: "rule" }, photos: m.photos || [], shop: m.shop ? hydrate(m.shop, m.lines) : ruleBuild(m.lines) }));
    return list.map((e) => ({ ...e, cases: e.tests || autoCases(e.shop) }));
  }, [mine]);
  return [shops, setMine];
}

/* ---------- 商品卡 ---------- */
const ART = [
  [/杯$/, { img: "cup" }],
  [/瓶$/, { img: "vase" }],
  [/礼盒|礼包|套装|盒装|福袋/, { Icon: Gift, tone: "rose" }],
  [/皂|精油|香薰|蜡烛/, { Icon: Droplets, tone: "lilac" }],
  [/花|玫瑰|满天星|郁金香|向日葵|百合/, { Icon: Flower2, tone: "rose" }],
  [/叶|草|植物|绿植|多肉|盆栽/, { Icon: Leaf, tone: "leaf" }],
  [/戒|钉|链|镯|银|项链|耳|簪|发夹|饰|珠/, { Icon: Gem, tone: "silver" }],
  [/书|地图|册|本|签/, { Icon: BookOpen, tone: "amber" }],
  [/明信片|卡|信|贴纸|海报/, { Icon: Mail, tone: "sky" }],
  [/咖啡|豆|挂耳|拿铁|冷萃|手冲|茶/, { Icon: Coffee, tone: "brown" }],
  [/柠檬|橙|橘|果|莓|梨|桃|瓜/, { Icon: Citrus, tone: "orange" }],
  [/饼|糕|酥|点心|面包|蛋挞|红薯|玉米/, { Icon: Cookie, tone: "amber" }],
  [/糖|饮|奶/, { Icon: Candy, tone: "orange" }],
  [/衣|衫|巾|包|帽|袜|布/, { Icon: Shirt, tone: "sky" }],
  [/画|印|染|绘|龙/, { Icon: Palette, tone: "sky" }],
  [/盘|碗|垫|壶|罐|陶|瓷/, { Icon: Package, tone: "clay" }],
];
// 先看商品名最后两个字（「薰衣草手工皂」是皂，不是花），再看整个名字
const artOf = (n) =>
  (ART.find(([re]) => re.test(n.slice(-2))) || ART.find(([re]) => re.test(n)) || [0, { Icon: ShoppingBag, tone: "sky" }])[1];
function Card({ it, i = 0, photo, fresh }) {
  const a = artOf(it.n);
  const desc = it.desc || "";
  const note = it.note && !desc.includes(it.note) ? it.note : "";
  const tags = (it.tags || []).filter((t) => !desc.includes(t) && !note.includes(t));
  return (
    <div className={"mk-card" + (fresh ? " fresh" : "")} style={{ "--i": i }}>
      <div className={"mk-ph " + (photo ? "mk-photo" : a.tone || "mk-photo")}>
        {photo ? <img className="mk-img" src={photo} alt={it.n + "（摊主照片）"} /> : a.img ? pic(a.img, "mk-img", it.n + "（示意图）") : <a.Icon aria-hidden="true" />}
        <span>{photo ? "摊主照片" : "示意"}</span>
      </div>
      <div className="mk-cbody">
        <b>{it.n}</b>
        {it.p != null ? (
          <strong>
            ¥{money(it.p)}
            <small>{unitLabel(it)}</small>
          </strong>
        ) : (
          <strong className="todo">价格待补充</strong>
        )}
        {desc && <p className="mk-desc">{desc}</p>}
        {note && <p className="mk-quote" title="摊主原话">原话「{note}」</p>}
        {!desc && !note && <p className="none">摊主没有补充描述</p>}
        {it.look && (
          <p className="mk-look" title="看照片写的外观描述">
            <Camera aria-hidden="true" />
            {it.look}
          </p>
        )}
        {tags.length > 0 && (
          <div className="mk-tagrow">
            {tags.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
function Cards({ items, photos = [], fresh }) {
  return (
    <div className="mk-cards">
      {items.map((it, k) => (
        <Card key={it.n} it={it} i={k} photo={it.photo != null ? photos[it.photo] : null} fresh={fresh} />
      ))}
    </div>
  );
}
function Meta({ shop, contact = true }) {
  return (
    <p className="mk-meta">
      <span className={shop.place ? "" : "todo"}>
        <MapPin />
        {shop.place || "地点待补充"}
      </span>
      <span className={shop.time ? "" : "todo"}>
        <Clock3 />
        {shop.time || "出摊时间待补充"}
      </span>
      {contact && (
        <span className={shop.contact ? "" : "todo"}>
          <Phone />
          {shop.contact || "联系方式待补充"}
        </span>
      )}
    </p>
  );
}
function Marked({ text }) {
  const hits = findHype([text]);
  if (!hits.length) return text;
  const out = [];
  let at = 0;
  hits.forEach((h, k) => {
    out.push(text.slice(at, h.at));
    out.push(<mark key={k}>{h.word}</mark>);
    at = h.at + h.word.length;
  });
  out.push(text.slice(at));
  return out;
}
// 上线瞬间的庆祝：绝对定位，不占版面
function Burst() {
  return (
    <span className="mk-burst" aria-hidden="true">
      {Array.from({ length: 14 }, (_, k) => (
        <i key={k} style={{ "--a": k * (360 / 14) + "deg", "--d": 46 + (k % 3) * 16 + "px" }} />
      ))}
    </span>
  );
}

/* ---------- 红线核对（模型产出的确定性兜底结果） ---------- */
function RedLine({ shop, src, onClean }) {
  const owner = shop.hype || [];
  const fixed = shop.fixed || [];
  const hit = owner.length > 0 || fixed.length > 0 || (shop.dropped || []).length > 0;
  return (
    <div className={"mk-redline" + (hit ? " hit" : "")} data-testid="mk-redline">
      <b>
        <ShieldCheck />
        红线核对 · 商品描述不夸大
      </b>
      <ul>
        <li className="ok">
          <Check />
          {shop.items.length} 件商品的价格都出自摊主原话
        </li>
        {shop.dropped && shop.dropped.length > 0 && (
          <li className="hit">
            <TriangleAlert />
            <span>
              原话里说了、店铺没收录：{shop.dropped.map((i) => `「${i.n} ${i.p} 元」`).join("、")}（模型漏整理，上线前请补上）
            </span>
          </li>
        )}
        {owner.length ? (
          <li className="hit">
            <TriangleAlert />
            <span>
              原话里的夸大用语
              {owner.map((h, k) => (
                <mark key={k}>{h.word}</mark>
              ))}
              已拦截：店铺页、商品卡和智能体都不会用
            </span>
          </li>
        ) : (
          <li className="ok">
            <Check />
            原话里没有夸大用语
          </li>
        )}
        {src.source === "ai" &&
          (fixed.length ? (
            <li className="hit">
              <TriangleAlert />
              <span>
                模型多写的 {fixed.length} 处已剔除：{fixed.map((f) => `${f.kind}「${f.word}」`).join("、")}
              </span>
            </li>
          ) : (
            <li className="ok">
              <Check />
              模型写的描述没有夸大、功效、产地、认证、优惠宣称
            </li>
          ))}
        {(shop.warn || []).map((w) => (
          <li key={w} className="warn">
            <TriangleAlert />
            {w}
          </li>
        ))}
      </ul>
      {owner.length > 0 && onClean && (
        <B icon={Eraser} onClick={onClean}>
          把原话里的这些词也删掉
        </B>
      )}
    </div>
  );
}
function Faq({ list }) {
  if (!list || !list.length) return null;
  return (
    <div className="mk-faq">
      <b>常见问答 · 按摊主原话整理</b>
      {list.map((f) => (
        <div key={f.q}>
          <span>问：{f.q}</span>
          <p>答：{f.a}</p>
        </div>
      ))}
    </div>
  );
}

/* ---------- 店铺智能体（流式） ---------- */
function Turn({ t }) {
  return (
    <>
      <Bubble user>{t.q}</Bubble>
      <Bubble>
        {t.source === "pending" && !t.a ? (
          <Thinking compact label="SAIG 正在查店铺资料…" />
        ) : (
          <StreamText text={t.a} streaming={t.streaming} />
        )}
        {!t.streaming && t.source !== "pending" && (
          <span className="mk-turnfoot">
            {t.source === "ai" ? <AiBadge source="ai" model={t.model} ms={t.ms} /> : <AiBadge source="rule" error={t.error} />}
            {t.verify && t.verify.unknown && t.verify.unknown.length > 0 ? (
              <em className="warn">
                <TriangleAlert />
                回答里的 {t.verify.unknown.map((v) => money(v) + " 元").join("、")} 在店铺资料里算不出来，请以摊主报价为准
              </em>
            ) : t.verify && t.verify.changed ? (
              <em className="fix">
                <ShieldCheck />
                已按红线去掉：{t.verify.fixed.map((f) => f.word).join("、")}
              </em>
            ) : t.source === "ai" ? (
              <em>
                <ShieldCheck />
                金额与资料核对一致
              </em>
            ) : null}
          </span>
        )}
      </Bubble>
    </>
  );
}
function Chat({ shop, chips, thread, setThread, title = "店铺智能体", badge = "SAIG 模型 · 只按摊主资料回答", tools, demo }) {
  const end = useRef();
  const live = useRef(thread);
  live.current = thread;
  const ctl = useRef(null);
  const queue = useRef([]);
  const pumping = useRef(false);
  const busy = thread.some((t) => t.streaming);
  useE(
    () => () => {
      queue.current = [];
      ctl.current && ctl.current.abort();
    },
    [],
  );
  useE(() => {
    const box = end.current && end.current.parentElement;
    if (box) box.scrollTop = box.scrollHeight;
  }, [thread]);
  async function answer(q) {
    const history = live.current
      .filter((t) => t.a && !t.streaming)
      .slice(-4)
      .flatMap((t) => [
        { role: "user", content: t.q },
        { role: "assistant", content: t.a },
      ]);
    const k = live.current.length;
    const patch = (p) => setThread((list) => list.map((t, j) => (j === k ? { ...t, ...p } : t)));
    setThread((list) => [...list, { q, a: "", source: "pending", streaming: true }]);
    live.current = [...live.current, { q, streaming: true }];
    const ac = new AbortController();
    ctl.current = ac;
    let text = "";
    try {
      let verify = null,
        model,
        ms;
      for await (const ev of streamTask("market.answer", { shop: wire(shop), question: q, history }, { signal: ac.signal })) {
        if (ev.type === "delta") {
          text += ev.text;
          patch({ a: text, source: "ai" });
        } else if (ev.type === "data" && ev.data && ev.data.verify) verify = ev.data.verify;
        else if (ev.type === "done") {
          model = ev.model;
          ms = ev.ms;
        }
      }
      if (!text.trim()) throw new AiClientError("empty");
      patch({ a: verify && verify.changed ? verify.clean : text, streaming: false, source: "ai", model, ms, verify });
    } catch (e) {
      if (text.trim()) patch({ streaming: false, source: "ai", error: errOf(e), a: text + "（回答中断）" });
      else patch({ a: reply(shop, q), streaming: false, source: "rule", error: errOf(e) });
    }
  }
  // 一次答一个：回答中途再问的，排队等上一条答完
  async function pump() {
    if (pumping.current) return;
    pumping.current = true;
    try {
      while (queue.current.length) await answer(queue.current.shift());
    } finally {
      pumping.current = false;
    }
  }
  function ask(raw) {
    const q = String(raw || "").trim();
    if (!q || queue.current.length >= 3) return;
    queue.current.push(q);
    pump();
  }
  // #market/3：打开时先演示几轮真实问答（逐条流式、多轮）
  const demoKey = (demo || []).join("|");
  useE(() => {
    if (!demo || !demo.length || live.current.length) return;
    demo.forEach(ask);
    return () => {
      queue.current = [];
    };
  }, [demoKey]);
  return (
    <Bot
      aside="mk-chat"
      title={title}
      badge={badge}
      tools={tools}
      foot={
        <>
          <div className="picks">
            {chips.map((q) => (
              <button key={q} disabled={busy} onClick={() => ask(q)}>
                {q}
              </button>
            ))}
          </div>
          <div className={"mk-askrow" + (busy ? " busy" : "")}>
            <Ask hint={busy ? "SAIG 正在回答，可以接着问…" : "像顾客一样问问，比如：哪个最便宜？"} send={ask} />
            {busy && (
              <button type="button" className="mk-stop" aria-label="停止回答" title="停止回答" onClick={() => ((queue.current = []), ctl.current && ctl.current.abort())}>
                <Square />
              </button>
            )}
          </div>
        </>
      }
    >
      <Bubble>
        欢迎光临{shop.name}！我是店铺智能体，可以问商品、价格、出摊时间和地点。
        <small className="mk-src">
          <ShieldCheck />
          由 SAIG 模型回答，只根据摊主提供的资料；资料里没有的会请你问摊主
        </small>
      </Bubble>
      {thread.map((t, k) => (
        <Turn key={k} t={t} />
      ))}
      <div ref={end} />
    </Bot>
  );
}
const chipsFor = (e) => {
  if (e.chips) return e.chips;
  const it = e.shop.items[0];
  return ["你们卖什么？", "哪个最便宜？", it ? `两${countUnit(it)}${it.n}多少钱？` : "多少钱？", "几点收摊？", "摊位在哪？", "能邮寄吗？"];
};
const demoFor = (e) => {
  const it = e.shop.items[0];
  return ["哪个最便宜？", it ? `两${countUnit(it) === "份" ? "份" : countUnit(it)}${it.n}多少钱？` : "你们卖什么？", "能邮寄吗？"];
};

/* ---------- 语音输入（浏览器支持时） ---------- */
function useVoice(toast) {
  const rec = useRef(null);
  const [on, setOn] = useS(-1);
  useE(() => () => rec.current && rec.current.abort(), []);
  function start(k, done) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return toast("这个浏览器不支持语音输入，请直接打字（电脑版 Chrome 可用）");
    if (rec.current) {
      rec.current.abort();
      rec.current = null;
      if (on === k) return setOn(-1);
    }
    const r = new SR();
    r.lang = "zh-CN";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => done(Array.from(e.results, (x) => x[0].transcript).join(""));
    r.onerror = (e) =>
      toast(
        e.error === "not-allowed" || e.error === "service-not-allowed"
          ? "没有麦克风权限，请直接打字"
          : e.error === "network"
            ? "语音识别需要联网，请直接打字"
            : "没听清，请再说一次或直接打字",
      );
    r.onend = () => {
      setOn(-1);
      rec.current = null;
    };
    try {
      r.start();
      rec.current = r;
      setOn(k);
    } catch {
      toast("语音输入没有启动，请直接打字");
    }
  }
  return [on, start];
}

/* ---------- 二维码分享 ---------- */
// 电脑上用 127.0.0.1 打开时，链接自动换成局域网地址：同一 Wi-Fi 的手机扫码就能打开
export const shareUrl = (shop) => phoneBase() + "#market/s/" + pack(shop);
function copyText(t, toast) {
  const fallback = () => {
    const el = document.createElement("textarea");
    el.value = t;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    try {
      document.execCommand("copy");
      toast("链接已复制");
    } catch {
      toast("复制失败，请长按链接手动复制");
    }
    el.remove();
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(() => toast("链接已复制"), fallback);
  else fallback();
}
function Share({ shop, close, toast }) {
  const url = shareUrl(shop);
  const [qr, setQr] = useS("");
  useE(() => {
    QRCode.toDataURL(url, { errorCorrectionLevel: "M", width: 480, margin: 2, color: { dark: "#14306b" } }).then(setQr);
  }, [url]);
  const hint = phoneHint(url);
  return (
    <Dialog title="扫码分享店铺" close={close}>
      <div className="mk-share">
        <div className={"mk-qr" + (qr ? " ready" : "")}>
          {qr ? <img className="code" alt={shop.name + " 顾客页二维码"} src={qr} /> : <span className="mk-qrwait skeleton" />}
          <i className="c1" />
          <i className="c2" />
          <i className="c3" />
          <i className="c4" />
          {qr && <b className="mk-scan" aria-hidden="true" />}
        </div>
        <h3>{shop.name}</h3>
        <Meta shop={shop} contact={false} />
        <p className="mk-url" data-url={url}>
          {url}
        </p>
        <div className="mk-row2">
          <B icon={Copy} onClick={() => copyText(url, toast)}>
            复制链接
          </B>
          <B className="primary" icon={ExternalLink} onClick={() => window.open(url, "_blank", "noopener")}>
            新窗口打开顾客页
          </B>
        </div>
        <Note icon={ScanLine}>手机扫码直接打开顾客页：看商品卡、问店铺智能体（SAIG 模型回答）。店铺资料都在链接里，不需要登录。</Note>
        {hint.text && (
          <Note icon={Wifi} className={hint.ok ? "mk-lan" : "mk-lan warn"}>
            {hint.text}
          </Note>
        )}
      </div>
    </Dialog>
  );
}

/* ---------- 顾客页（扫码后打开） ---------- */
function Customer({ code }) {
  const shop = useMemo(() => unpack(code), [code]);
  const [thread, setThread] = useS([]);
  if (!shop)
    return (
      <div className="mk-cust">
        <section className="panel mk-bad">
          {pic("market")}
          <h2>这个店铺链接不完整</h2>
          <p>请重新扫描摊主的二维码，或请摊主再分享一次。</p>
        </section>
      </div>
    );
  const it = shop.items[0];
  const chips = ["你们卖什么？", "哪个最便宜？", it ? `两${countUnit(it)}${it.n}多少钱？` : "多少钱？", "几点收摊？", "摊位在哪？"];
  return (
    <div className="mk-cust">
      <section className="mk-chero">
        <div>
          <div className="mk-tags">
            <Tag green>营业信息由摊主提供</Tag>
            <Tag>扫码店铺页</Tag>
          </div>
          <h1>{shop.name}</h1>
          {shop.ownerFull && (
            <p className="mk-who">
              <UserRound />
              摊主：{shop.ownerFull}
            </p>
          )}
          {shop.intro && <p className="mk-intro">{shop.intro}</p>}
          <Meta shop={shop} contact={!!shop.contact} />
        </div>
        {pic("market")}
      </section>
      <div className="mk-cgrid">
        <section className="panel mk-cgoods">
          <Section icon={ShoppingBag} action={<small>共 {shop.items.length} 件</small>}>
            在售商品
          </Section>
          <Cards items={shop.items} />
          {shop.extras.length > 0 && (
            <div className="mk-said">
              <b>摊主还说：</b>
              {shop.extras.map((x) => (
                <span key={x}>「{x}」</span>
              ))}
            </div>
          )}
          <Note icon={ShieldCheck}>价格与描述来自摊主原话，已过夸大用语核对；图片为示意，实物以摊位为准</Note>
        </section>
        <Chat shop={shop} chips={chips} thread={thread} setThread={setThread} badge="顾客问答 · SAIG 模型" />
      </div>
      <p className="mk-foot">数命 SPU 社区 · 三句话开店 · 示例店铺与人物均为虚构</p>
    </div>
  );
}

/* ---------- 三句话开店：输入 + 模型生成 + 核对 ---------- */
const STEPS = [
  ["read", "听懂三句话"],
  ["items", "写商品卡"],
  ["check", "红线核对"],
  ["done", "店铺页成形"],
];
function Stepper({ stage }) {
  const at = Math.max(0, STEPS.findIndex(([k]) => k === stage));
  return (
    <ol className="mk-steps" style={{ "--p": at / (STEPS.length - 1) }} aria-label="生成进度">
      {STEPS.map(([k, label], i) => (
        <li key={k} className={i < at || stage === "done" ? "done" : i === at ? "on" : ""}>
          <i>{i < at || stage === "done" ? <Check /> : i + 1}</i>
          <span>{label}</span>
        </li>
      ))}
    </ol>
  );
}
const keyOf = (lines, photos) => lines.map((l) => l.trim()).join("\n") + "#" + photos.map((p) => hash(p.thumb)).join(",");

function Photos({ photos, add, remove, disabled }) {
  return (
    <div className="mk-photos">
      {photos.map((p, k) => (
        <figure key={k} className="pop">
          <img src={p.thumb} alt={"商品照片 " + (k + 1)} />
          <figcaption>照片 {k + 1}</figcaption>
          <button type="button" aria-label={"删除照片 " + (k + 1)} onClick={() => remove(k)} disabled={disabled}>
            <X />
          </button>
        </figure>
      ))}
      {photos.length < MAX_PHOTOS && (
        <label className={"mk-addph" + (disabled ? " off" : "")}>
          <input type="file" accept="image/*" multiple hidden disabled={disabled} onChange={(e) => (add([...e.target.files]), (e.target.value = ""))} />
          <ImagePlus />
          <span>
            <b>加商品照片</b>
            <small>可选 · 最多 {MAX_PHOTOS} 张，SAIG 看图写外观</small>
          </span>
        </label>
      )}
    </div>
  );
}

function Composer({ draft, setDraft, edit, golive, toast }) {
  const model = useAiStatus()?.model || "";
  const lines = draft.lines;
  const photos = draft.photos || [];
  const gen = draft.gen;
  const key = keyOf(lines, photos);
  const fresh = !!gen && gen.key === key;
  const [run, setRun] = useS(null);
  const ctl = useRef(null);
  const [, tick] = useS(0);
  const [on, listen] = useVoice(toast);
  useE(() => {
    // 上次留下的空草稿：计时从这次开口重新算
    if (draft.t0 && Date.now() - draft.t0 > 120000 && draft.lines.every((l) => !l.trim()) && !gen)
      setDraft((d) => ({ ...d, t0: null }));
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => {
      clearInterval(t);
      ctl.current && ctl.current.abort();
    };
  }, []);
  const start = draft.t0 || null;
  const spent = start ? Date.now() - start : 0;
  const put = (k, v) => setDraft((d) => ({ ...d, t0: d.t0 || Date.now(), lines: d.lines.map((x, j) => (j === k ? v : x)) }));
  const fill = (L) => setDraft((d) => ({ ...d, t0: d.t0 || Date.now(), lines: [...L] }));
  const empty = lines.every((l) => !l.trim());
  const hype = findHype(lines);
  const running = !!run && run.stage !== "done";

  async function addPhotos(files) {
    const room = MAX_PHOTOS - photos.length;
    const list = files.filter((f) => /^image\//.test(f.type)).slice(0, room);
    if (files.length > room) toast(`照片最多 ${MAX_PHOTOS} 张`);
    try {
      const out = [];
      for (const f of list) out.push({ full: await shrinkImage(f, 768), thumb: await shrinkImage(f, 360, 0.78) });
      setDraft((d) => ({ ...d, t0: d.t0 || Date.now(), photos: [...(d.photos || []), ...out].slice(0, MAX_PHOTOS) }));
    } catch {
      toast("照片读取失败，换一张试试");
    }
  }
  async function generate() {
    if (running || empty) return;
    const ac = new AbortController();
    ctl.current = ac;
    const t0 = performance.now();
    const k = key;
    setRun({ stage: "read", shop: null, items: [], photos: photos.length, t0 });
    const finish = (g) => {
      setDraft((d) => ({ ...d, gen: { key: k, at: Date.now(), ...g } }));
      setRun({ stage: "done", t0 });
    };
    try {
      let done = null;
      for await (const ev of streamTask("market.build", { lines, photos: photos.map((p) => p.full || p.thumb) }, { signal: ac.signal, timeoutMs: 100000 })) {
        if (ev.type !== "data" || !ev.data) continue;
        const d = ev.data;
        if (d.stage === "shop") setRun((r) => r && { ...r, stage: "items", shop: d.shop });
        else if (d.stage === "item") setRun((r) => r && { ...r, stage: "items", items: [...r.items, d.item] });
        else if (d.stage === "check") setRun((r) => r && { ...r, stage: "check" });
        else if (d.stage === "done") done = d;
      }
      if (!done) throw new AiClientError("empty");
      finish({ shop: done.shop, src: { source: "ai", model: done.model, ms: Math.round(performance.now() - t0), vision: done.vision } });
    } catch (e) {
      if (e && e.code === "aborted") {
        setRun(null);
        return toast("已停止生成");
      }
      finish({ shop: ruleBuild(lines), src: { source: "rule", error: errOf(e), ms: Math.round(performance.now() - t0) } });
    }
  }
  const shop = fresh ? gen.shop : null;
  const ok = fresh && ready(shop);
  const block = empty
    ? "先说三句话，再点「生成店铺」"
    : running
      ? "SAIG 正在生成，通常十秒左右"
      : !gen
        ? "说完了就点左下角「生成店铺」"
        : !fresh
          ? "三句话或照片改过了，请重新生成"
          : shop.missing.length
            ? "还缺" + shop.missing.map(([k]) => FIELD[k]).join("、") + "，补一句再生成"
            : shop.todo.length
              ? "可以上线了；" + shop.todo.filter(([k]) => FIELD[k]).map(([k]) => FIELD[k]).join("、") + "可以以后补"
              : "核对无误就可以上线了";
  const view = running ? "run" : fresh ? "review" : gen ? "stale" : "empty";
  // 核对页里删掉原话的夸大词：店铺数据早已拦下这些词，不用重新生成
  const cleanLines = () =>
    setDraft((d) => {
      const L = d.lines.map(dropHype);
      const g = d.gen && d.gen.key === keyOf(d.lines, d.photos || []) ? { ...d.gen, key: keyOf(L, d.photos || []), shop: { ...d.gen.shop, hype: findHype(L) } } : d.gen;
      return { ...d, lines: L, gen: g };
    });
  return (
    <div className="work mk-work">
      <Bot
        aside="mk-say"
        title="豚豚开店助手"
        badge={edit ? "修改三句话" : "三句话开店 · SAIG 整理"}
        tools={
          <Tag>
            <Timer />
            <span data-testid="mk-clock">{start ? fmtClock(spent) : "0:00"}</span>
          </Tag>
        }
        foot={
          <>
            <div className="mk-demo">
              <span>试试：</span>
              <button disabled={running} onClick={() => fill(DEMO_NEW)}>
                填入新摊位
              </button>
              <button disabled={running} onClick={() => fill(DEMO_HYPE)}>
                填入夸大说法
              </button>
              <button disabled={running} onClick={() => setDraft({ lines: ["", "", ""], t0: Date.now(), edit: draft.edit, photos: [], gen: null })}>
                <RotateCcw />
                清空重说
              </button>
            </div>
            <div className="mk-genrow">
              {running ? (
                <B icon={Square} onClick={() => ctl.current && ctl.current.abort()}>
                  停止生成
                </B>
              ) : (
                <B className={"primary mk-gen" + (!empty && !fresh ? " nudge" : "")} icon={WandSparkles} disabled={empty} onClick={generate}>
                  {gen ? "重新生成店铺" : "生成店铺"}
                </B>
              )}
              <small>三句话和照片会发给 SAIG 模型{model ? "（" + model + "）" : ""}整理，服务器不保存</small>
            </div>
          </>
        }
      >
        <Bubble>
          {edit ? `正在修改「${edit}」的三句话。` : "像平时说话一样说三句，"}可以打字，也可以点
          <Mic className="mk-inline" />
          说；说完点「生成店铺」。
        </Bubble>
        {SAYS.map(([a, b, hint], k) => (
          <div className="mk-q" key={a}>
            <label htmlFor={"mk-s" + k}>
              <b>{a}</b>
              {b}
              {lines[k].trim() && <Check className="mk-said-ok" />}
            </label>
            <div className={"mk-in" + (on === k ? " on" : "")}>
              <textarea id={"mk-s" + k} rows={2} value={lines[k]} placeholder={hint} maxLength={120} disabled={running} onChange={(e) => put(k, e.target.value)} />
              <button
                type="button"
                className="mk-mic"
                aria-label={(on === k ? "停止" : "开始") + "语音输入" + a}
                aria-pressed={on === k}
                disabled={running}
                onClick={() => {
                  if (!draft.t0) setDraft((d) => ({ ...d, t0: Date.now() }));
                  listen(k, (t) => put(k, t));
                }}
              >
                {on === k ? <MicOff /> : <Mic />}
              </button>
            </div>
          </div>
        ))}
        <Photos photos={photos} add={addPhotos} remove={(k) => setDraft((d) => ({ ...d, photos: (d.photos || []).filter((_, j) => j !== k) }))} disabled={running} />
      </Bot>
      <section className="panel result mk-check">
        <Section
          icon={ClipboardCheck}
          action={
            <span className={"mk-clock" + (spent > LIMIT ? " late" : "")}>
              <Timer />
              从开口到现在 {start ? fmtMs(spent) : "0 秒"} · 标准 ≤10 分钟
            </span>
          }
        >
          {view === "empty" ? "核对：我理解的是…" : view === "run" ? "SAIG 正在生成店铺…" : "核对 SAIG 生成的店铺"}
        </Section>
        {view === "empty" && (
          <div className="mk-empty">
            {pic("tt-hello", "art")}
            <p>说完三句话点「生成店铺」，SAIG 模型会整理出店名、地点、时间和商品卡，你核对无误再点「确认上线」。</p>
            <small>只用你说过的事实；没说的写「待补充」；夸大的词会被拦下。</small>
            {hype.length > 0 && (
              <div className="mk-hype bad" role="alert">
                <div>
                  <TriangleAlert />
                  <b>发现 {hype.length} 处夸大用语：生成店铺时会自动拦截</b>
                </div>
                {lines.map((l, k) =>
                  findHype([l]).length ? (
                    <p key={k}>
                      <small>{SAYS[k][0]}</small>
                      <Marked text={l} />
                    </p>
                  ) : null,
                )}
                <div className="mk-row2">
                  <span>商品描述不夸大：换成实在的说法，比如「我自己做的」「用的是橄榄油」。</span>
                  <B icon={Eraser} onClick={() => fill(lines.map(dropHype))}>
                    去掉这些词
                  </B>
                </div>
              </div>
            )}
          </div>
        )}
        {view === "run" && <Building run={run} photos={photos} />}
        {(view === "review" || view === "stale") && (
          <Review
            shop={gen.shop}
            src={gen.src}
            photos={photos.map((p) => p.thumb)}
            stale={view === "stale"}
            lines={lines}
            onClean={cleanLines}
          />
        )}
        <div className="tail">
          <Note icon={ok ? CircleCheck : running ? Sparkles : TriangleAlert}>{block}</Note>
          <B className={"primary" + (ok ? " glow-once" : "")} icon={Sparkles} disabled={!ok || running} onClick={() => ok && golive(shop, gen.src)}>
            确认上线
          </B>
        </div>
      </section>
    </div>
  );
}
// 生成中：分步揭示（店铺信息 → 商品卡逐张浮现 → 红线核对）
function Building({ run, photos }) {
  const s = run.shop;
  const secs = Math.max(0, (performance.now() - run.t0) / 1000);
  return (
    <div className="mk-scroll mk-building" aria-busy="true">
      <Stepper stage={run.stage} />
      <div className="mk-dhead forming">
        {s ? (
          <div className="fade">
            <h2>{s.name || "店名待补充"}</h2>
            {s.ownerFull && (
              <p className="mk-who">
                <UserRound />
                摊主：{s.ownerFull}
              </p>
            )}
            {s.intro && <p className="mk-intro">{s.intro}</p>}
            <Meta shop={s} />
          </div>
        ) : (
          <Thinking label={photos.length ? `SAIG 正在听三句话、看 ${photos.length} 张照片…` : "SAIG 正在听三句话…"} lines={3} />
        )}
      </div>
      <div className="mk-cards">
        {run.items.map((it, k) => (
          <Card key={it.n + k} it={it} i={0} fresh />
        ))}
        {run.stage !== "check" &&
          Array.from({ length: Math.max(1, 3 - run.items.length) }, (_, k) => (
            <div key={"sk" + k} className="mk-card mk-skel" aria-hidden="true">
              <div className="mk-ph skeleton" />
              <div className="mk-cbody">
                <span className="skeleton" style={{ width: "60%" }} />
                <span className="skeleton" style={{ width: "40%", height: 16 }} />
                <span className="skeleton" style={{ width: "85%" }} />
              </div>
            </div>
          ))}
      </div>
      {run.stage === "check" && <Thinking compact label={photos.length ? "核对价格与夸大用语，对上照片…" : "核对价格是不是原话、有没有夸大用语…"} />}
      <small className="mk-runtime">已用 {secs.toFixed(0)} 秒 · 生成中可点「停止生成」</small>
    </div>
  );
}
function Review({ shop, src, photos, stale, lines, onClean }) {
  return (
    <div className={"mk-scroll mk-review" + (stale ? " stale" : " glow-in")}>
      {stale && (
        <div className="mk-stale" role="status">
          <RefreshCw />
          三句话或照片改过了，下面是上一次生成的结果；点「重新生成店铺」更新
        </div>
      )}
      <div className="mk-dhead">
        <div>
          <div className="mk-tags">
            {srcBadge(src)}
            {src.vision && src.vision.total > 0 && (
              <Tag>
                <Camera />
                看图 {src.vision.ok}/{src.vision.total} 张
              </Tag>
            )}
          </div>
          <h2>{shop.name || <span className="todo">店名待补充</span>}</h2>
          {shop.ownerFull && (
            <p className="mk-who">
              <UserRound />
              摊主：{shop.ownerFull}
            </p>
          )}
          {shop.intro && <p className="mk-intro">{shop.intro}</p>}
          <Meta shop={shop} />
        </div>
      </div>
      {shop.missing.length > 0 && (
        <div className="mk-ask" role="alert">
          {shop.missing.map(([k, ask]) => (
            <p key={k}>
              <TriangleAlert />
              <b>{FIELD[k]}：</b>
              {ask}
            </p>
          ))}
        </div>
      )}
      {shop.items.length > 0 && <Cards items={shop.items} photos={photos} fresh />}
      {(shop.pending || []).length > 0 && (
        <div className="mk-pending">
          <b>价格待补充，暂不上架：</b>
          {shop.pending.map((i) => (
            <span key={i.n}>{i.n}</span>
          ))}
        </div>
      )}
      <RedLine shop={shop} src={src} onClean={shop.hype.length ? onClean : null} />
      {shop.todo.length > 0 && (
        <div className="mk-todo">
          <b>待补充（不影响上线）：</b>
          {shop.todo.map(([k, t]) => (
            <span key={t} title={t}>
              {FIELD[k] || t}
            </span>
          ))}
        </div>
      )}
      {shop.extras.length > 0 && (
        <div className="mk-said">
          <b>摊主还说（智能体会引用）：</b>
          {shop.extras.map((x) => (
            <span key={x}>「{x}」</span>
          ))}
        </div>
      )}
      <Faq list={shop.faq} />
    </div>
  );
}

/* ---------- 智能体自测：SAIG 实答 + 按事实判分（规则版对照） ---------- */
const examKey = (e) => e.id + ":" + hash(JSON.stringify(wire(e.shop)) + "|" + e.cases.map((c) => c.q).join("|"));
const PAGE_T0 = Date.now(); // 页面打开时刻：早于它的自测结果是本机历史记录
async function examOne(e) {
  const r = await runTask("market.exam", { shop: wire(e.shop), questions: e.cases.map((c) => c.q) }, { timeoutMs: 100000 });
  const results = e.cases.map((c, i) => {
    const x = r.answers[i] || {};
    const a = x.a || "";
    return { q: c.q, why: c.why, a, ok: judge(a, c), fixed: x.fixed || [], unknown: x.unknown || [] };
  });
  return { model: r.model, ms: r.ms, at: Date.now(), results, pass: results.filter((t) => t.ok).length, total: results.length };
}
function Ring({ pct, late }) {
  const v = useCountUp(pct, 900);
  return (
    <div className={"mk-ring" + (late ? " late" : "")} style={{ "--v": v }} aria-hidden="true">
      <span>{Math.round(v)}%</span>
    </div>
  );
}
function Exam({ e, shops, cache, setCache }) {
  const key = examKey(e);
  const res = cache[key];
  const [busy, setBusy] = useS([]); // 正在测的店铺 id
  const [fail, setFail] = useS(null);
  const rule = useMemo(() => runTests(e.shop, e.cases), [e.shop, e.cases]);
  const rulePass = rule.filter((r) => r.ok).length;
  const ctl = useRef(true);
  useE(() => () => (ctl.current = false), []);
  async function test(list) {
    const todo = list.filter((x) => !busy.includes(x.id));
    if (!todo.length) return;
    setBusy((b) => [...b, ...todo.map((x) => x.id)]);
    setFail(null);
    const queue = [...todo];
    const worker = async () => {
      for (let x; (x = queue.shift()); ) {
        try {
          const r = await examOne(x);
          if (ctl.current) setCache((c) => ({ ...c, [examKey(x)]: r }));
        } catch (err) {
          if (ctl.current && x.id === e.id) setFail(errOf(err));
        } finally {
          if (ctl.current) setBusy((b) => b.filter((id) => id !== x.id));
        }
      }
    };
    await Promise.all([worker(), worker()]);
  }
  useE(() => {
    if (!res) test([e]);
  }, [key]);
  const samples = shops.filter((s) => s.sample);
  const sums = samples.map((s) => cache[examKey(s)]).filter(Boolean);
  const all = sums.length === samples.length ? sums.reduce((a, r) => [a[0] + r.pass, a[1] + r.total], [0, 0]) : null;
  const running = busy.includes(e.id);
  const pct = res ? (res.pass / res.total) * 100 : 0;
  return (
    <div className="mk-scroll mk-exam">
      <div className={"mk-score" + (res && res.pass < res.total ? " late" : "") + (running && !res ? " wait" : "")}>
        {res ? <Ring pct={pct} late={res.pass < res.total} /> : <div className={"mk-ring spin" + (fail ? " late" : "")} aria-hidden="true" />}
        <div>
          <div className="mk-scoreline">
            {res ? (
              <>
                <strong data-testid="mk-pass" data-pass={res.pass} data-total={res.total}>
                  <CountUp value={res.pass} />/{res.total}
                </strong>
                {res.at && res.at < PAGE_T0 ? (
                  // 本机上次打开页面时的自测结果（存在 localStorage），标「上次实测 · 日期」，不当作这次实时结果
                  <AiBadge source="snapshot" model={res.model} label={snapLabel("上次实测", res.at)} />
                ) : (
                  <AiBadge source="ai" model={res.model} ms={res.ms} label="SAIG 实测" />
                )}
              </>
            ) : fail ? (
              <>
                <strong>—</strong>
                <AiBadge source="rule" error={fail} label="模型自测没跑成" />
              </>
            ) : (
              <>
                <strong>…</strong>
                <AiBadge source="pending" label={`SAIG 正在逐题作答 ${e.cases.length} 题`} />
              </>
            )}
            <span className="mk-vs" data-testid="mk-rulepass" data-pass={rulePass} data-total={rule.length}>
              规则版对照 {rulePass}/{rule.length}
            </span>
          </div>
          <p>
            {e.tests ? "人工预设的顾客问题" : "按这家店的资料自动出题"}：每题由 SAIG 模型按店铺资料独立作答，再按事实判分（价格与合计、最便宜/最贵、没有的商品要说没有、资料以外的要如实说「没有提供」）。
          </p>
          <div className="mk-examops">
            <B icon={RefreshCw} disabled={running} onClick={() => test([e])}>
              {running ? "作答中…" : "重新实测"}
            </B>
            <B
              icon={BotIcon}
              disabled={samples.every((s) => busy.includes(s.id))}
              onClick={() => {
                const pend = samples.filter((s) => !cache[examKey(s)]);
                test(pend.length ? pend : samples);
              }}
            >
              5 家样例一起测
            </B>
            {all ? (
              <span className="mk-all" data-testid="mk-all" data-pass={all[0]} data-total={all[1]}>
                5 家合计 <CountUp value={all[0]} />/{all[1]}（{((all[0] / all[1]) * 100).toFixed(1)}%）
              </span>
            ) : busy.length > 1 ? (
              <span className="mk-all wait">正在测 {busy.length} 家…</span>
            ) : sums.length ? (
              <span className="mk-all">已测 {sums.length}/5 家</span>
            ) : null}
          </div>
        </div>
      </div>
      <div className={"mk-tests" + (res ? " rise" : "")}>
        {(res ? res.results : e.cases).map((r, k) => {
          const rr = rule[k];
          return (
            <div key={k} className={res ? (r.ok ? "" : "bad") : "wait"}>
              {res ? r.ok ? <Check /> : <X /> : <span className="mk-dot" />}
              <div>
                <b>{r.q}</b>
                {res ? <p>{r.a}</p> : <span className="skeleton" style={{ width: 40 + ((k * 37) % 50) + "%" }} />}
                <small>
                  期望：{r.why}
                  {rr && (
                    <>
                      {" · "}
                      <span className={rr.ok ? "rok" : "rbad"} title={rr.a}>
                        规则版{rr.ok ? "✓" : "✗"}
                      </span>
                    </>
                  )}
                  {res && r.fixed && r.fixed.length > 0 && <span className="rfix"> · 已去掉「{r.fixed.map((f) => f.word).join("、")}」</span>}
                </small>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 店铺页（卖家视角） ---------- */
function ShopPage({ e, shops, tab, setTab, edit, share, restore, cache, setCache }) {
  const shop = e.shop;
  const ex = cache[examKey(e)];
  const rule = useMemo(() => (ex ? null : runTests(shop, e.cases)), [ex, shop, e.cases]);
  const pass = ex ? ex.pass : rule.filter((r) => r.ok).length;
  const total = ex ? ex.total : rule.length;
  const just = e.at && Date.now() - e.at < 8000;
  return (
    <section className="panel result mk-shop">
      <Section icon={Store} action={<Tabs items={["店铺页", "商品与原话", "智能体自测"]} selected={tab} change={setTab} />}>
        {e.sample ? `样例店铺 ${e.no}` : "我开的店"}
      </Section>
      {tab === 0 && (
        <>
          <div className={"mk-hero" + (just ? " just" : "")}>
            {just && <Burst />}
            <div>
              <div className="mk-tags">
                <Tag green>已上线</Tag>
                <Tag>{e.sample ? `样例 · ${e.kind} · 虚构摊主` : "新开 · 现场三句话"}</Tag>
                {srcBadge(e.src)}
              </div>
              <h2>{shop.name}</h2>
              {shop.ownerFull && (
                <p className="mk-who">
                  <UserRound />
                  摊主：{shop.ownerFull}
                </p>
              )}
              {shop.intro && <p className="mk-intro">{shop.intro}</p>}
              <Meta shop={shop} />
            </div>
            {pic("market")}
          </div>
          <div className="mk-badges">
            {e.ms != null ? (
              <span className={e.ms <= LIMIT ? "ok" : "late"} data-testid="mk-elapsed">
                <Timer />
                从开口到上线 {fmtMs(e.ms)}（标准 ≤10 分钟）{e.genMs ? ` · 其中模型 ${(e.genMs / 1000).toFixed(1)} 秒` : ""}
              </span>
            ) : (
              <span>
                <Timer />
                样例 · 点「编辑三句话」可现场计时
              </span>
            )}
            {shop.hype.length ? (
              <span className="ok" title={"原话里的「" + shop.hype.map((h) => h.word).join("、") + "」没有进店铺"}>
                <ShieldCheck />
                夸大用语已拦截 {shop.hype.length} 处 ✓
              </span>
            ) : (
              <span className="ok">
                <ShieldCheck />
                描述自检：未发现夸大用语 ✓
              </span>
            )}
            {ex ? (
              <button className={pass === total ? "ok" : "late"} onClick={() => setTab(2)}>
                <BotIcon />
                智能体自测 SAIG {pass}/{total}
              </button>
            ) : (
              <button className="ok" onClick={() => setTab(2)} title={"规则版对照 " + pass + "/" + total}>
                <BotIcon />
                用 SAIG 现场跑智能体自测 →
              </button>
            )}
          </div>
          <Section action={<small>共 {shop.items.length} 件 · 价格出自摊主原话</small>}>在售商品</Section>
          <Cards items={shop.items} photos={e.photos} />
        </>
      )}
      {tab === 1 && (
        <div className="mk-scroll">
          <div className="mk-lines">
            {e.lines.map((l, k) => (
              <div key={k}>
                <span>
                  {SAYS[k][0]} · {SAYS[k][1]}
                </span>
                <p>
                  「<Marked text={l} />」
                </p>
              </div>
            ))}
          </div>
          <div className="mk-table">
            <div>
              <span>商品卡</span>
              <span>价格</span>
              <span>{e.src.source === "ai" ? "SAIG 写的描述" : "描述"}</span>
              <span>摊主原话</span>
            </div>
            {shop.items.map((i) => (
              <div key={i.n}>
                <b>{i.n}</b>
                <strong>{priceText(i)}</strong>
                <span>{i.desc || "—"}</span>
                <span>{i.note ? `「${i.note}」` : "—（没说就不写）"}</span>
              </div>
            ))}
          </div>
          <RedLine shop={shop} src={e.src} />
          {shop.extras.length > 0 && (
            <div className="mk-said">
              <b>其他原话（智能体会引用）：</b>
              {shop.extras.map((x) => (
                <span key={x}>「{x}」</span>
              ))}
            </div>
          )}
          <Faq list={shop.faq} />
          <Note icon={ShieldCheck}>
            {e.src.source === "ai" ? (e.src.snapshot ? `样例是快照：${e.src.snapshot} 由 SAIG 模型（${e.src.model}）按同一流程生成后保存，不是这次实时生成；` : "店铺由 SAIG 模型生成；") : "店铺由本机规则解析；"}
            服务端再逐项核对：价格必须是原话里的数，夸大用语与原话没有依据的功效、产地、认证、优惠宣称一律剔除。
          </Note>
        </div>
      )}
      {tab === 2 && <Exam e={e} shops={shops} cache={cache} setCache={setCache} />}
      <div className="tail">
        <Note icon={ShieldCheck}>信息由摊主提供 · 图片为示意</Note>
        <div className="op">
          {e.sample && e.ms != null && (
            <B icon={RotateCcw} onClick={restore}>
              恢复样例
            </B>
          )}
          <B icon={PenLine} onClick={edit}>
            编辑三句话
          </B>
          <B className="primary" icon={ScanLine} onClick={share}>
            扫码分享
          </B>
        </div>
      </div>
    </section>
  );
}

/* ---------- 页面 ---------- */
export function Market({ n, args = [], set, toast }) {
  const [shops, setMine] = useShops();
  const [cur, setCur] = useStored("market-cur", "s1");
  const [draft, setDraft] = useStored("market-draft", null);
  const [cache, setCache] = useStored("market-exam", {});
  const [threads, setThreads] = useS({});
  const pinned = args[0] && shops.some((s) => s.id === args[0]) ? args[0] : null;
  const id = pinned || (shops.some((s) => s.id === cur) ? cur : "s1");
  useE(() => {
    if (pinned && pinned !== cur) setCur(pinned);
  }, [pinned]);
  const e = shops.find((s) => s.id === id);
  const composing = n === 1;
  const tab = n === 5 ? 1 : n === 6 ? 2 : 0;
  const chatKey = id + ":" + hash(JSON.stringify(wire(e.shop)));
  const thread = threads[chatKey] || [];
  const setThread = (f) => setThreads((h) => ({ ...h, [chatKey]: f(h[chatKey] || []) }));

  // key：换一个店铺链接时，顾客聊天记录要清空
  if (n === "s") return <Customer key={args[0] || ""} code={args[0]} />;

  const go = (k, sid = id) => (location.hash = "market/" + k + "/" + sid);
  const startNew = () => {
    setDraft({ lines: ["", "", ""], t0: Date.now(), edit: null, photos: [], gen: null });
    set(1);
  };
  const editShop = () => {
    setDraft({ lines: [...e.lines], t0: Date.now(), edit: e.id, photos: [], gen: null });
    set(1);
  };
  const d = draft || { lines: ["", "", ""], t0: null, edit: null, photos: [], gen: null };
  const editing = d.edit && shops.find((s) => s.id === d.edit);
  function golive(shop, src) {
    const ms = Date.now() - (d.t0 || Date.now());
    const nid = d.edit || "u" + Date.now().toString(36);
    const no = shops.filter((s) => !s.sample).length + 6;
    const keep = ({ missing, todo, hype, days, open, close, owner, trade, ...rest }) => rest;
    setMine((m) => {
      const old = m.find((x) => x.id === nid);
      return [
        ...m.filter((x) => x.id !== nid),
        { id: nid, no: old ? old.no : no, lines: d.lines.map((l) => l.trim()), ms, at: Date.now(), shop: keep(shop), src, photos: (d.photos || []).map((p) => p.thumb) },
      ];
    });
    setDraft(null);
    setCur(nid);
    location.hash = "market/2/" + nid;
    toast(`「${shop.name}」已上线 · 从开口到上线 ${fmtMs(ms)}`);
  }
  return (
    <div className="mk">
      <Title
        i={1}
        desc="摊主说三句话 → SAIG 生成店铺页和商品卡 → 核对上线；智能体答顾客，扫码分享。"
        extra={
          composing ? (
            <B icon={ArrowLeft} onClick={() => set(2)}>
              返回店铺
            </B>
          ) : (
            <>
              <B icon={Plus} onClick={startNew}>
                开一家新店
              </B>
              <B className="primary" icon={ScanLine} onClick={() => set(4)}>
                扫码分享
              </B>
            </>
          )
        }
      />
      <div className="mk-strip" aria-label="店铺列表">
        <span>样例店铺 1–5</span>
        {shops.map((s) => (
          <button key={s.id} className={!composing && s.id === id ? "on" : ""} aria-pressed={!composing && s.id === id} onClick={() => go([3, 5, 6].includes(n) ? n : 2, s.id)}>
            <i>{s.sample ? s.no : "新"}</i>
            <span>
              <b>{s.shop.name || "未命名"}</b>
              <small>{s.sample ? s.kind : "我开的店"}</small>
            </span>
          </button>
        ))}
        <button className={"mk-new" + (composing ? " on" : "")} onClick={startNew}>
          <Plus />
          开一家新店
        </button>
      </div>
      {composing ? (
        <Composer
          draft={d}
          setDraft={(f) => setDraft((x) => (typeof f === "function" ? f(x || { lines: ["", "", ""], t0: null, edit: null, photos: [], gen: null }) : f))}
          edit={editing ? editing.shop.name : ""}
          golive={golive}
          toast={toast}
        />
      ) : (
        <div className="work mk-work">
          <Chat
            key={chatKey}
            shop={e.shop}
            chips={chipsFor(e)}
            thread={thread}
            setThread={setThread}
            title={e.shop.name + " · 店铺智能体"}
            tools={<Tag>顾客视角</Tag>}
            demo={n === 3 ? demoFor(e) : null}
          />
          <ShopPage
            e={e}
            shops={shops}
            tab={tab}
            setTab={(k) => set([2, 5, 6][k])}
            edit={editShop}
            share={() => set(4)}
            cache={cache}
            setCache={setCache}
            restore={() => {
              setMine((m) => m.filter((x) => x.id !== e.id));
              toast(`样例店铺 ${e.no} 已恢复原来的三句话`);
            }}
          />
        </div>
      )}
      {n === 4 && !composing && <Share shop={e.shop} close={() => set(2)} toast={toast} />}
    </div>
  );
}
