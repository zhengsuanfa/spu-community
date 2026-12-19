// 信件只由用户自己的话组成：豚豚只负责提问、排版，不写任何内容。
// 允许的“框架”只有：称呼「十年后的我：」、换行、落款「—— 2026 年 12 月的我」。

export const QUESTIONS = [
  ["今天有没有一个想留住的瞬间？", "一个画面、一句话、一个地方都可以。"],
  ["最近你最在意的人或事是什么？", "家人、朋友，或者一件小事。"],
  ["现在的你，正在努力什么？", "大事小事都算。"],
  ["想问十年后的自己一个什么问题？", "直接问出来就好。"],
  ["想提醒那时的自己记得什么？", "一句话就够。"],
];
// 豚豚的回应只表示“收到”，不评价、不解读
export const ACKS = ["记下了。", "好，原话记下了。", "收到。", "嗯，记下了。"];

export const SALUTE = "十年后的我：";
export const OPEN = "2036-12-18";
export const LIMIT = 200; // 正文上限（字），保证写入 NTAG216 后还有余量
export const sign = (open = OPEN) => {
  const [y, m] = open.split("-").map(Number);
  return `—— ${y - 10} 年 ${m} 月的我`;
};
export const dot = (iso) => iso.replaceAll("-", ".");

// 虚构示例（仅用于截图和“示例”路由，界面会标明“示例 · 虚构”）
export const SAMPLE = [
  "今天下班坐了最后一班轮渡，江面上全是碎金。",
  "最在意外婆的身体，想每周回去陪她吃顿饭。",
  "嗯，在学着把一份喜欢的工作做好，慢一点也没关系。",
  "十年后的你，还会绕远路去看江吗？",
  "记得常回家，记得对身边的人说谢谢。",
];

// 示例对话里豚豚的 4 次追问、整理稿和配图描述：用上面 5 段示例回答实际调用 SAIG（qwen4-max）录下来的结果，
// 只用于 #capsule/demo 和截图，界面会标明「示例」
export const SAMPLE_Q = [
  "江面那片碎金，最近你最惦记谁或什么事？",
  "陪外婆的那顿饭，你现在正为什么努力？",
  "慢一点也没关系，你想问十年后的自己什么？",
  "绕远路去看江，想提醒十年后的自己记得什么？",
];
export const SAMPLE_COMPOSE = [
  { text: "今天下班坐了最后一班轮渡，江面上全是碎金。", from: [1] },
  { text: "最在意外婆的身体，想每周回去陪她吃顿饭。", from: [2] },
  { text: "在学着把一份喜欢的工作做好，慢一点也没关系。", from: [3] },
  { text: "还会绕远路去看江吗？", from: [4] },
  { text: "记得常回家，记得对身边的人说谢谢。", from: [5] },
];
export const SAMPLE_ART = {
  title: "江上碎金",
  scene: "暮色江面浮着碎金般波光，末班轮渡划开涟漪，远处背影凭栏远望，暖橙与青灰交融，秋晚微凉宁静",
};

// 示例卡：上面 5 句（精简后）用开启密码 2036 加密、配图「豚豚在江畔」，用于演示卡片页和截图
export const SAMPLE_CARD =
  "EQE0vU58BlGwmYlizacE9dbTNQzqRfQYJ4FFRi2EDcjuSfL8m5QHqmqtUCDcofMunuzWvX4mpINViit3ZEQHZiFKdKenc4fu37xxpFHcG7VOJybEj3YZBc0rk4ydkrc2D5kSCJuiM5-tENcd13DWOslLGdujLLv6bBhnUAzLiro0kXvPGmF2VEsYd5Q5_jddN62yt65XZ7d9pi1u2xJCFuDB6RNDwgzXXsaVzkbtc0fo1EnGhrGKqPym0osyKby9RJ1nk7NLBlr5oZZt_2HGbUKvEo6MlN_tr10CZw6Z2ZXVXlemL5h0dGTghZkKE68_azN6FsAgiW4";
export const SAMPLE_PIN = "2036";

// 按回答顺序原样排成正文：一条回答一行
export const assemble = (answers) => answers.join("\n");
export const count = (s) => [...s.replace(/\n/g, "")].length;

// 精简：只删除口头语和重复标点，不新增、不改写任何字
const LEAD = /(^|[，,。！？!?；;、\s])(?:(?:嗯+|呃+|唉+|哎+|啊+)[，,、\s]*|(?:额|那个|这个|就是说|然后呢|怎么说呢|你知道吗|说实话吧)[，,、]+\s*)/g;
export function tidy(text) {
  const removed = [];
  const out = text
    .split("\n")
    .map((line) => {
      let l = line;
      for (let k = 0; k < 3; k++)
        l = l.replace(LEAD, (m, pre) => {
          removed.push(m.slice(pre.length).replace(/[，,、\s]+$/, ""));
          return pre;
        });
      return l
        .replace(/([，,。！？!?；;])\1+/g, "$1")
        .replace(/[ \t\u3000]{2,}/g, " ")
        .replace(/^[，,、\s]+/, "")
        .trim();
    })
    .filter(Boolean)
    .join("\n");
  // 保险：精简结果必须是原文的子序列（只删不加），否则放弃
  if (!isSubseq(out.replace(/\n/g, ""), text.replace(/\n/g, ""))) return { text, cut: 0, words: [] };
  return { text: out, cut: count(text) - count(out), words: [...new Set(removed.filter(Boolean))] };
}

export function isSubseq(a, b) {
  let j = 0;
  for (let i = 0; i < b.length && j < a.length; i++) if (a[j] === b[i]) j++;
  return j === a.length;
}

// 最长公共子序列配对，只保留连续 ≥2 字的片段（避免“的”“我”之类零散字误算）
function matched(a, b) {
  const n = a.length,
    m = b.length,
    dp = new Uint16Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * (m + 1) + j] =
        a[i] === b[j]
          ? dp[(i + 1) * (m + 1) + j + 1] + 1
          : Math.max(dp[(i + 1) * (m + 1) + j], dp[i * (m + 1) + j + 1]);
  const pairs = [];
  for (let i = 0, j = 0; i < n && j < m; )
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (dp[(i + 1) * (m + 1) + j] >= dp[i * (m + 1) + j + 1]) i++;
    else j++;
  const mask = new Array(n).fill(false);
  for (let s = 0; s < pairs.length; ) {
    let e = s + 1;
    while (e < pairs.length && pairs[e][0] === pairs[e - 1][0] + 1 && pairs[e][1] === pairs[e - 1][1] + 1) e++;
    if (e - s >= 2) for (let k = s; k < e; k++) mask[pairs[k][0]] = true;
    s = e;
  }
  return mask;
}

// 逐行标注来源：orig 原话 · trim 原话精简/节选 · edit 你改过 · new 你新写的
export function provenance(body, answers) {
  const lines = body
    .split("\n")
    .map((t) => t.trim())
    .filter(Boolean);
  const all = answers.join("\n");
  let total = 0,
    own = 0;
  const out = lines.map((text) => {
    const n = text.length;
    total += n;
    let i = answers.findIndex((a) => a.includes(text));
    if (i >= 0) return { text, kind: answers[i] === text ? "orig" : "trim", src: i + 1, segs: [[text, false]] };
    i = answers.findIndex((a) => isSubseq(text, a));
    if (i >= 0) return { text, kind: "trim", src: i + 1, segs: [[text, false]] };
    const mask = matched(text, all),
      hit = mask.filter(Boolean).length;
    if (hit / text.length >= 0.4) {
      let best = 0,
        src = 0;
      answers.forEach((a, k) => {
        const h = matched(text, a).filter(Boolean).length;
        if (h > best) (best = h), (src = k + 1);
      });
      const segs = [];
      for (let k = 0; k < text.length; k++) {
        const mine = !mask[k];
        if (segs.length && segs[segs.length - 1][1] === mine) segs[segs.length - 1][0] += text[k];
        else segs.push([text[k], mine]);
      }
      const mineN = text.length - hit;
      own += mineN;
      return { text, kind: "edit", src, segs, mine: mineN };
    }
    own += n;
    return { text, kind: "new", src: 0, segs: [[text, true]] };
  });
  return { lines: out, total, fromAnswers: total - own, own };
}
