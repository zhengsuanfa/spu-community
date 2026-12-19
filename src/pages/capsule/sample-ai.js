// #capsule/demo 的示例快照：用 letter.js 里 5 段虚构回答，经页面同一套任务（server/tasks/capsule.mjs 的
// capsule.chat ×4、capsule.compose、capsule.art）真实调用 SAIG 生成；每步取第一次成功的结果，不做挑选。
// 配图是同一次生成的 sample-art.jpg。页面标「快照 · 日期」，不当作实时生成。重新生成：GEN=1 node scripts/check-33.mjs
export const SNAP = {
 "at": "2026-12-19",
 "chat": [
  {
   "q": "江面上的碎金，最近最让你在意的人或事是什么？",
   "fixed": false,
   "model": "qwen4-max",
   "ms": 4758
  },
  {
   "q": "每周那顿饭，眼下你正在努力做什么？",
   "fixed": false,
   "model": "qwen4-max",
   "ms": 3099
  },
  {
   "q": "慢一点也没关系，想问十年后的自己什么？",
   "fixed": false,
   "model": "qwen4-max",
   "ms": 3438
  },
  {
   "q": "绕远路去看江，想提醒十年后的自己记得哪件事？",
   "fixed": false,
   "model": "qwen4-max",
   "ms": 3377
  }
 ],
 "compose": {
  "lines": [
   {
    "text": "今天下班坐了最后一班轮渡，江面上全是碎金。",
    "from": [
     1
    ],
    "kind": "orig",
    "added": "",
    "cover": 1
   },
   {
    "text": "最在意外婆的身体，想每周回去陪她吃顿饭。",
    "from": [
     2
    ],
    "kind": "orig",
    "added": "",
    "cover": 1
   },
   {
    "text": "在学着把一份喜欢的工作做好，慢一点也没关系。",
    "from": [
     3
    ],
    "kind": "trim",
    "added": "",
    "cover": 1
   },
   {
    "text": "记得常回家，记得对身边的人说谢谢。",
    "from": [
     5
    ],
    "kind": "orig",
    "added": "",
    "cover": 1
   },
   {
    "text": "还会绕远路去看江吗？",
    "from": [
     4
    ],
    "kind": "trim",
    "added": "",
    "cover": 1
   }
  ],
  "stats": {
   "lines": 5,
   "chars": 81,
   "glue": 0,
   "own": 81,
   "reverted": 0,
   "dropped": 0,
   "restored": 0
  },
  "model": "qwen4-max",
  "ms": 7187
 },
 "art": {
  "title": "江上碎金",
  "scene": "暮色江面碎金浮动，轮渡尾迹缓缓散开，远处一个背影倚着栏杆，暖橙与灰蓝交融，风里带着归家的温柔。",
  "scrubbed": 0,
  "fallback": false,
  "model": "qwen4-max",
  "imageModel": "qwen-image-2.0",
  "ms": 12635
 }
};
