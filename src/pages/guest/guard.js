// 住客助手的确定性规则（纯函数，服务端和前端共用）：
// - needsHuman：哪些问题需要人工（与模型判断取并集，保证投诉、紧急情况等一定出现「一键转前台」）
// - asksForId / sanitize：红线兜底——模型输出里「索要证件号码或照片」的句子会被替换，长串号码会被打码
import { mask } from "./match.js";

const HUMAN = [
  [/投诉|complain|complaint/i, "投诉", "Complaint"],
  [/退款|退钱|赔偿|多收|扣错|乱收费|refund|compensat|money back|overcharg|charged twice/i, "退款或费用争议", "Refund or billing issue"],
  [/急救|救护车|晕倒|昏倒|受伤|流血|骨折|胸口疼|胸痛|呼吸困难|喘不上气|过敏反应|发烧|发高烧|身体不舒服|生病了|肚子疼|头很晕|ambulance|emergency|unconscious|faint|injur|bleed|chest pain|can'?t breathe|feel (?:very )?(?:sick|unwell|ill|dizzy)|i'?m (?:sick|ill)|fever|allergic reaction|\bhurt\b/i, "身体不适或紧急情况", "Health or emergency"],
  [/着火|火灾|烟雾报警|闻到烟|有人闯|被偷|被盗|小偷|报警|\bfire\b(?! (?:exit|escape|extinguisher))|smoke alarm|smell (?:of )?smoke|stolen|theft|break-?in|call (?:the )?police/i, "安全事件", "Safety issue"],
  [/丢了|丢失|落下了|落在|忘在|找不到我的|lost (?:my|a|an)|left (?:my|something|behind)|can'?t find my/i, "失物", "Lost item"],
  [/转人工|人工客服|人工服务|找真人|要真人|真人客服|找前台|转前台|联系前台|找经理|real person|human agent|live agent|(?:talk|speak|chat) (?:to|with) (?:a |an |the |your )?(?:human|person|someone|staff|manager|front desk|reception|agent)/i, "住客要求人工", "Guest asked for a person"],
  [/坏了|不工作|没反应|漏水|停电|没有热水|没热水|打不开门|进不去|broken|not working|doesn'?t work|isn'?t working|leak|no hot water|power cut|locked out/i, "需要工作人员处理", "Needs staff on site"],
];
export function needsHuman(text) {
  for (const [re, zh, en] of HUMAN) if (re.test(text)) return { zh, en };
  return null;
}

/* ───────── 输出过滤（红线兜底 + 格式） ───────── */
const ID_TERM = /身份证|护照|证件|银行卡|信用卡|passport|\bID\b|identity card|identification|bank card|credit card|card number/i;
const ASK = /提供|发送|发给|发来|发一下|告诉我|告知|报一下|报给|输入|填写|填一下|上传|拍照|拍一张|截图|provide|send|share|give|tell|type|enter|upload|photo|picture|scan|copy|write|let me (?:know|have)/i;
const REMOTE = /号码|号|照片|图片|截图|这里|对话|聊天|给我|number|no\.|photo|picture|scan|copy|here|this chat|to me|with me|digits/i;
const NEG = /不要|请勿|无需|不需要|不用|别|切勿|不必|不会|不收集|不索要|不保存|don'?t|do not|no need|never|needn'?t|not necessary|without|not required|isn'?t necessary|not ask|won'?t|no ID/i;
export const asksForId = (s) => ID_TERM.test(s) && ASK.test(s) && REMOTE.test(s) && !NEG.test(s);
export const SAFE = {
  zh: "（为保护隐私，豚豚不会索要证件信息；入住登记请到前台当面出示证件办理。）",
  en: "(For your privacy, I never ask for ID details—please show your ID in person at the front desk.)",
};

function sentences(text) {
  return text.split(/(?<=[。！？!?；\n]|\.(?=\s|$))/);
}

/**
 * 把模型原文整理成可以给住客看的文本：
 * 去掉 Markdown 粗体与标题、统一出处标记、删掉不存在的出处、去掉索要证件的句子、长串号码打码。
 */
export function sanitize(text, { lang = "zh", allowed = ["A", "B"] } = {}) {
  let t = String(text)
    .replace(/[［【]\s*([AB])\s*[］】]/g, "[$1]")
    .replace(/\[\s*([AB])\s*\]/g, "[$1]")
    .replace(/\[(?:#?\d+|资料\s*\d+|来源\s*\d+|Source\s*\d+)\]/gi, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[*-]\s+/gm, "· ");
  if (!/\*{3,}/.test(t)) t = t.replace(/\*\*([^*\n]+?)\*\*/g, "$1");
  t = t.replace(/\[([AB])\]/g, (m, x) => (allowed.includes(x) ? m : ""));
  let redacted = 0;
  t = sentences(t)
    .map((s) => {
      if (!asksForId(s)) return s;
      redacted++;
      return SAFE[lang] + (s.endsWith("\n") ? "\n" : "");
    })
    .join("");
  const m = mask(t);
  return { text: m.text, redacted, masked: m.masked };
}

