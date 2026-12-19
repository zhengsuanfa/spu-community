import React, { useState as useS } from "react";
import { Mic, Keyboard, Check, Play, CornerDownRight, Sparkles, MessageCircleQuestion } from "lucide-react";
import { pic, B, Note, Dialog } from "../../ui.jsx";
import { AiBadge, CountUp, SpeechBadge } from "../../ai-ui.jsx";
import { COMMANDS, clock, yuan, effective, dateStamp, cents } from "./logic.js";
import { ACTION_LABEL } from "./assist.js";
import { SegTable, Formula } from "./Workbench.jsx";

/** 收音波形（纯 CSS 动画；减少动态效果时静止，旁边始终有「正在聆听」文字） */
export function Wave({ bars = 5, big = false }) {
  return (
    <span className={"cf-wave" + (big ? " big" : "")} aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} style={{ "--i": i }} />
      ))}
    </span>
  );
}

/** 最近一句口令：原话 → 理解成的动作，旁边标明来源（SAIG / 规则版本 / 标准口令） */
export function Heard({ heard, wide = false }) {
  if (!heard) return null;
  return (
    <div className={"cf-heardchip" + (heard.pending ? " pending" : "") + (wide ? " wide" : "")} key={heard.k || heard.text}>
      <q title={heard.text}>{heard.text || "（没有识别到内容）"}</q>
      {heard.pending ? (
        <AiBadge source="pending" label="SAIG 理解中" />
      ) : (
        <>
          <CornerDownRight aria-hidden="true" className="cf-arrow" />
          <b className={"cf-act" + (heard.action === "clarify" ? " ask" : "")}>{ACTION_LABEL[heard.action] || heard.action}</b>
          {heard.source === "direct" ? (
            <span className="cf-direct">标准口令 · 本机直达</span>
          ) : (
            <AiBadge source={heard.source} model={heard.model} ms={heard.ms} error={heard.error} label={heard.source === "ai" ? "SAIG 理解" : "规则版本"} />
          )}
        </>
      )}
    </div>
  );
}

// 文字口令框：完整口令本机直达，其他说法交给 SAIG 理解（与语音识别走同一条路）
export function CommandBox({ id, run, hint = "如：开始上岗、查看排班、帮助", busy = false }) {
  const [q, Q] = useS("");
  return (
    <form
      className={"cf-cmd" + (busy ? " busy" : "")}
      onSubmit={(e) => {
        e.preventDefault();
        if (!q.trim()) return;
        run(q.trim(), "text");
        Q("");
      }}
    >
      <label htmlFor={id}>
        <Keyboard aria-hidden="true" />
        输入口令
      </label>
      <input id={id} value={q} onChange={(e) => Q(e.target.value)} placeholder={hint} autoComplete="off" maxLength={60} />
      <button type="submit" className="btn">
        执行
      </button>
    </form>
  );
}

// 用自己的话说（演示用的例句，点一下就交给 SAIG 理解）
const EXAMPLES = ["我想歇一会儿", "帮我把字放大一点", "把对比度调高", "设备安全那道题我选第二个", "读一下这一页给我听", "我周二周四下午两点到五点可以，周三下午两点到六点也行，周六上午也可以"];

export function VoiceDialog({ ctx }) {
  const { set, listen, listening, heard, voiceErr, Recognition, run, tts, setTts } = ctx;
  return (
    <Dialog title="语音操作与口令" close={() => set(0)}>
      <div className="cf-wide cf-voice">
        <div className={"cf-voicehead" + (listening ? " on" : "")}>
          {pic("tt-bubble", "bubbles")}
          <div>
            <h3>{listening ? "正在聆听，请说话…" : heard?.pending ? "SAIG 正在理解你说的话…" : "点「开始说话」，用自己的话说就行"}</h3>
            <p>
              {Recognition
                ? "完整口令（如「暂停」）本机立即执行；其他说法由 SAIG 理解成下方的某个动作再执行。识别不了时，用「输入口令」效果相同。"
                : "这个浏览器不支持语音识别。请用下方「输入口令」，和说出来的效果完全相同。"}
            </p>
          </div>
          {listening && <Wave bars={9} big />}
        </div>
        <B className={"full primary" + (listening ? " cf-listening" : "")} icon={Mic} onClick={listen} aria-describedby={voiceErr ? "cf-voice-err" : undefined}>
          {listening ? "正在聆听…" : "开始说话"}
        </B>
        {voiceErr && (
          <p id="cf-voice-err" className="cf-err">
            {voiceErr}
          </p>
        )}
        {heard && (
          <div className="cf-heard">
            <Heard heard={heard} wide />
            {!heard.pending && heard.reply && heard.source !== "direct" && (
              <p className="cf-reply">
                <MessageCircleQuestion aria-hidden="true" />
                {heard.reply}
              </p>
            )}
          </div>
        )}
        <CommandBox id="cf-cmd-dialog" run={run} busy={!!heard?.pending} hint="说一句话，或输入口令" />
        <h3 className="cf-h3">
          <Sparkles aria-hidden="true" />
          用自己的话说（SAIG 理解）
        </h3>
        <div className="cf-examples">
          {EXAMPLES.map((t) => (
            <button type="button" key={t} onClick={() => run(t, "example")} disabled={!!heard?.pending}>
              {t}
            </button>
          ))}
        </div>
        <h3 className="cf-h3">标准口令（点一下立即执行）</h3>
        <div className="cf-cmdgrid">
          {COMMANDS.map(([k, t, d]) => (
            <button type="button" key={k} onClick={() => run(k, "chip")} aria-label={t + "：" + d}>
              <b>{t}</b>
              <small>{d}</small>
            </button>
          ))}
        </div>
        <div className="cf-ttsline">
          <label className="cf-checkline">
            <input type="checkbox" checked={tts} onChange={(e) => setTts(e.target.checked)} />
            执行口令后用火山语音朗读结果（豆包语音 Seed-TTS 3.0）
          </label>
          {tts && <SpeechBadge />}
        </div>
        <Note>
          你说的话会发给 SAIG 模型理解（电话、证件等长串数字会先打码），模型只能从固定动作表里选，不能做别的事；模型不可用时自动改用本机规则。朗读由火山引擎豆包语音合成，经本机后端调用，不使用电脑自带的语音。键盘：Tab 移动，Enter 执行，Esc 关闭。读屏：Mac 按 Command+F5 打开旁白，结果会自动播报。
        </Note>
      </div>
    </Dialog>
  );
}

export function SettleDialog({ ctx }) {
  const { shift, hist, confirm, backToWork, set } = ctx;
  const pending = shift?.pending ? shift : null;
  const last = !pending && !shift ? hist[0] : null;
  const s = pending || last;
  const sec = s ? (pending ? effective(s.segs) : s.sec) : 0;
  return (
    <Dialog title={pending ? "确认结束上岗" : "本班结算"} close={() => set(0)}>
      <div className="cf-wide cf-settle">
        {s ? (
          <>
            <div className="cf-settlesum">
              {pic("coffee")}
              <div>
                <small>{pending ? "已停止计时，请核对后确认" : "已结算 · " + dateStamp(s.settled)}</small>
                <h3>
                  有效工时 <b>{clock(sec)}</b>
                </h3>
                <p aria-label={"本班计薪 " + yuan(sec) + " 元"}>
                  本班计薪{" "}
                  <strong className="cf-money">
                    <CountUp value={cents(sec) / 100} digits={2} prefix="¥" ms={900} />
                  </strong>
                </p>
              </div>
            </div>
            <SegTable segs={s.segs} caption="本班计时分段与暂停" />
            <Formula sec={sec} />
            <Note>
              暂停时段不计入；先把各段秒数相加，最后一步才四舍五入到分。用口令操作时，以说出口令的那一刻为准。{s.demo ? "含「演示预置」时段。" : ""}示例不涉及真实支付。
              {pending ? "也可以说「确认结束」或「继续」。" : ""}
            </Note>
            {pending && (
              <div className="cf-say cf-say-dlg">
                <button type="button" className={"cf-mic" + (ctx.listening ? " on" : "")} aria-label={ctx.listening ? "正在聆听" : "说口令"} onClick={ctx.listen}>
                  {ctx.listening ? <Wave /> : <Mic aria-hidden="true" />}
                </button>
                <CommandBox id="cf-cmd-settle" run={ctx.run} hint="如：确认结束、继续" busy={!!ctx.heard?.pending} />
              </div>
            )}
            {pending ? (
              <>
                <B className="full primary" icon={Check} onClick={() => confirm()}>
                  确认结束上岗
                </B>
                <B className="full" icon={Play} onClick={() => backToWork()}>
                  继续工作
                </B>
              </>
            ) : (
              <B className="full" onClick={() => set(0)}>
                返回上岗计时
              </B>
            )}
          </>
        ) : (
          <>
            <p>{shift ? "本班还在进行中。需要结束时，点「结束上岗」或说「结束上岗」。" : "当前没有待确认的结算，也还没有结算记录。"}</p>
            <B className="full" onClick={() => set(0)}>
              返回上岗计时
            </B>
          </>
        )}
      </div>
    </Dialog>
  );
}
