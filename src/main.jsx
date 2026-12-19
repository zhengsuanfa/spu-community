import React, { useState as useS, useEffect as useE, useRef } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  ChevronRight,
} from "lucide-react";
import { svc, pic, goto, getRoute, Dialog, store } from "./ui.jsx";
import { Home, Header, recent } from "./pages/home.jsx";
import { Market } from "./pages/market.jsx";
import { Diagnosis } from "./pages/diagnosis.jsx";
import { Guest } from "./pages/guest.jsx";
import { Capsule } from "./pages/capsule.jsx";
import { CoffeePage } from "./pages/coffee.jsx";
import { aiStatus } from "./ai.js";
import "./style.css";
import "./motion.css";

// ?reset 或 ?reset=前缀：演示前清空本地演示数据（导航页「重置本题」使用）
{
  const q = new URLSearchParams(location.search);
  if (q.has("reset")) {
    store.clear(q.get("reset") || "");
    q.delete("reset");
    const rest = q.toString();
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
  }
}

// 截图模式（?capture）和系统「减少动态效果」时不做换页动画
const calm =
  new URLSearchParams(location.search).has("capture") ||
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
if (calm) document.documentElement.classList.add("calm");

function App() {
  const [[i, n, args], route] = useS(getRoute),
    [modal, open] = useS(""),
    [message, M] = useS(""),
    timer = useRef();
  useE(() => {
    // 换页：支持 View Transitions 的浏览器做交叉淡入，其余直接切换
    function apply() {
      route(getRoute());
      open("");
      window.scrollTo(0, 0);
    }
    function sync() {
      if (!calm && document.startViewTransition && document.visibilityState === "visible") {
        // 连续快速换页时，前一个过渡会被跳过并以拒绝结束；这是正常情况，不当作错误
        const vt = document.startViewTransition(() => flushSync(apply));
        vt.ready.catch(() => {});
        vt.finished.catch(() => {});
        vt.updateCallbackDone.catch(() => {});
      } else apply();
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
      <div className={(i ? "wrap inside " : "") + (calm ? "" : "page-enter")} key={i}>
        <Page n={n} args={args} set={(k) => goto(i, k)} open={open} toast={toast} />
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
aiStatus();
// 开发时热更新会重新执行本文件：复用同一个 root，避免重复 createRoot
const el = document.getElementById("root");
(window.__spuRoot ||= createRoot(el)).render(<App />);
