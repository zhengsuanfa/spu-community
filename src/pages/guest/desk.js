// 转前台工单：存在 localStorage（spu-guest-desk），同一浏览器里的住客页和前台工作台
// 通过 BroadcastChannel("spu-guest-desk") 实时同步；storage 事件和 2 秒轮询作为兜底。
import { useState, useEffect } from "react";
import { store } from "../../ui.jsx";

export const DESK_KEY = "guest-desk";
const CHANNEL = "spu-guest-desk";
export const STAFF = { zh: "小陈", en: "Chen" };

let tx = null;
try {
  tx = new BroadcastChannel(CHANNEL);
} catch {}

export const loadDesk = () => {
  const v = store.get(DESK_KEY, []);
  return Array.isArray(v) ? v : [];
};

// 读-改-写：每次都读最新数据，避免两个窗口互相覆盖
export function writeDesk(fn) {
  const next = fn(loadDesk());
  store.set(DESK_KEY, next);
  try {
    tx && tx.postMessage({ type: "sync", at: Date.now() });
  } catch {}
  return next;
}

export function useDesk() {
  const [list, setList] = useState(loadDesk);
  useEffect(() => {
    const reload = () =>
      setList((prev) => {
        const v = loadDesk();
        return JSON.stringify(v) === JSON.stringify(prev) ? prev : v;
      });
    let rx = null;
    try {
      rx = new BroadcastChannel(CHANNEL);
      rx.onmessage = reload;
    } catch {}
    const onStorage = (e) => {
      if (!e.key || e.key === "spu-" + DESK_KEY) reload();
    };
    window.addEventListener("storage", onStorage);
    const timer = setInterval(reload, 2000);
    return () => {
      rx && rx.close();
      window.removeEventListener("storage", onStorage);
      clearInterval(timer);
    };
  }, []);
  return [list, (fn) => setList(writeDesk(fn))];
}

export const nextId = (list) =>
  "BG" + String(list.reduce((m, t) => Math.max(m, +String(t.id).slice(2) || 0), 0) + 1).padStart(3, "0");

export const waitingQueue = (list) =>
  list.filter((t) => t.status === "waiting").sort((a, b) => a.created - b.created);

// 系统消息
export const SYS = {
  created: { zh: "已转前台，工单 {id}。前台会在这里回复你。", en: "You're connected to the front desk queue (ticket {id}). We'll reply right here." },
  accept: { zh: "前台已接入 · 小陈", en: "Chen from the front desk has joined the chat." },
  end: { zh: "前台已结束本次服务，豚豚继续为你服务。", en: "The front desk has closed this chat. Tuntun is here if you need anything else." },
  cancel: { zh: "住客已取消转人工。", en: "The guest cancelled the request." },
  guestEnd: { zh: "住客已结束本次人工服务。", en: "The guest ended the chat." },
};
export const sysText = (m, lang) => (SYS[m.kind] ? SYS[m.kind][lang] : "").replace("{id}", m.id || "");

// 前台快捷回复（中英各一份，住客端按语言显示）
export const QUICK = [
  { zh: "您好，我是前台小陈，马上为您处理。", en: "Hi, this is Chen at the front desk—I'll take care of this right away." },
  { zh: "好的，我请同事 10 分钟内送到您房间。", en: "Sure—a colleague will bring it up to your room within 10 minutes." },
  { zh: "麻烦您到一楼前台来一趟，我们当面帮您办理。", en: "Could you pop down to the ground-floor front desk? We'll sort it out in person." },
  { zh: "已经帮您安排好了，还有其他需要吗？", en: "All arranged. Is there anything else I can help with?" },
];

export const clock = (t) =>
  new Date(t).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
