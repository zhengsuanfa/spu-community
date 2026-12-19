// 机器人咖啡厅 · 演示数据（全部虚构，不含任何真实员工信息）
// 排班周：打开页面那天所在的这一周（周一至周日，按本机日期计算）；营业 10:00–18:00，按 2 小时一个班次。

const NAMES = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
/** 某天所在那一周的周一（本机时区） */
export function mondayOf(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
const dayAt = (k, now) => {
  const d = mondayOf(now);
  d.setDate(d.getDate() + k);
  return d;
};
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** [["周一", "12.14"], …]：星期 + 月.日 */
export const weekOf = (now = new Date()) => NAMES.map((w, k) => [w, `${dayAt(k, now).getMonth() + 1}.${dayAt(k, now).getDate()}`]);
/** 周一、周日的 YYYY-MM-DD（服务端提示词用） */
export const weekISO = (now = new Date()) => [ymd(dayAt(0, now)), ymd(dayAt(6, now))];
/** 「2026 年 12 月 14 日—20 日」；跨月、跨年时写全 */
export function weekText(now = new Date()) {
  const a = dayAt(0, now),
    b = dayAt(6, now);
  const head = `${a.getFullYear()} 年 ${a.getMonth() + 1} 月 ${a.getDate()} 日`;
  if (a.getFullYear() !== b.getFullYear()) return `${head}—${b.getFullYear()} 年 ${b.getMonth() + 1} 月 ${b.getDate()} 日`;
  if (a.getMonth() !== b.getMonth()) return `${head}—${b.getMonth() + 1} 月 ${b.getDate()} 日`;
  return `${head}—${b.getDate()} 日`;
}
export const WEEK = weekOf();
export const OPEN = 10; // 营业开始（时）
export const CLOSE = 18; // 营业结束（时）
export const HOURS = Array.from({ length: CLOSE - OPEN }, (_, i) => OPEN + i); // 10…17，每格代表 h:00–(h+1):00
export const SLOTS = [
  [10, 12],
  [12, 14],
  [14, 16],
  [16, 18],
];
export const RATE = 24; // 时薪（元 / 小时），示例数字
export const DAY_MAX = 4; // 每人每天最多排 4 小时（2 个班次）

export const STATIONS = [
  { id: "brew", name: "咖啡制作", short: "咖啡" },
  { id: "order", name: "远程点单接待", short: "点单" },
  { id: "deliver", name: "送餐巡航", short: "送餐" },
];
export const stationName = (id) => STATIONS.find((s) => s.id === id)?.name || id;

// 需求：DEMAND[星期][班次] = [咖啡制作, 远程点单接待, 送餐巡航] 各需几位伙伴
const weekday = [
  [1, 1, 0], // 10–12 上午：送餐机器人尚未开始巡航
  [2, 1, 1], // 12–14 午餐高峰：咖啡制作多 1 人
  [1, 1, 1], // 14–16
  [1, 1, 1], // 16–18
];
const weekend = [
  [1, 1, 1],
  [2, 2, 1], // 周末午间客流较多
  [2, 2, 1],
  [1, 1, 1],
];
export const DEMAND = WEEK.map((_, d) => (d < 5 ? weekday : weekend));

export const PREFS = ["读屏", "大字", "语音", "标准"];

// 20 位虚构伙伴。a = 周一…周日的可用时段（“10-12,14-17” 表示 10:00–12:00 和 14:00–17:00，空字符串表示当天不排班）
// pref 只是界面偏好，不代表任何身体状况；max = 每周最多工作小时数。
export const EMPLOYEES = [
  { id: "01", name: "一禾", skills: ["brew", "order"], max: 12, pref: ["标准"], a: ["10-14", "", "10-14", "", "10-12", "", ""] },
  { id: "02", name: "青柚", skills: ["order", "deliver"], max: 10, pref: ["读屏"], a: ["", "12-16", "", "12-16", "", "14-18", ""] },
  { id: "03", name: "南风", skills: ["brew", "deliver"], max: 14, pref: ["语音"], a: ["12-18", "", "12-18", "", "", "10-14", "12-16"] },
  { id: "04", name: "小树", skills: ["order"], max: 8, pref: ["大字"], a: ["", "10-12", "", "10-12", "", "", "10-14"] },
  { id: "05", name: "米粒", skills: ["brew", "order", "deliver"], max: 12, pref: ["标准"], a: ["", "14-18", "", "14-18", "14-18", "", ""] },
  { id: "06", name: "晴川", skills: ["deliver", "order"], max: 10, pref: ["读屏", "语音"], a: ["14-18", "", "", "", "12-16", "", "14-18"] },
  { id: "07", name: "星河", skills: ["brew", "order"], max: 8, pref: ["大字", "语音"], a: ["10-12", "", "14-17", "", "14-16", "13-16", ""] },
  { id: "08", name: "木木", skills: ["brew"], max: 12, pref: ["标准"], a: ["", "10-14", "", "10-14", "", "12-16", ""] },
  { id: "09", name: "云朵", skills: ["order", "deliver"], max: 10, pref: ["语音"], a: ["12-16", "", "12-16", "", "16-18", "", "12-14"] },
  { id: "10", name: "橙子", skills: ["brew", "order"], max: 14, pref: ["大字"], a: ["", "14-18", "", "14-18", "10-14", "", "10-12"] },
  { id: "11", name: "安然", skills: ["deliver"], max: 8, pref: ["读屏"], a: ["", "", "16-18", "", "12-16", "12-18", ""] },
  { id: "12", name: "小舟", skills: ["brew", "deliver"], max: 12, pref: ["标准"], a: ["16-18", "", "14-18", "12-14", "", "", "14-18"] },
  { id: "13", name: "麦穗", skills: ["order"], max: 10, pref: ["语音"], a: ["14-18", "", "10-14", "", "", "12-16", ""] },
  { id: "14", name: "拾光", skills: ["brew", "order", "deliver"], max: 12, pref: ["大字"], a: ["", "", "", "16-18", "12-18", "", "12-16"] },
  { id: "15", name: "阿蓝", skills: ["order", "deliver"], max: 8, pref: ["读屏"], a: ["", "16-18", "", "", "", "10-12", "15-18"] },
  { id: "16", name: "豆豆", skills: ["brew", "order"], max: 10, pref: ["标准"], a: ["", "", "", "12-16", "", "14-18", "12-16"] },
  { id: "17", name: "远山", skills: ["deliver", "brew"], max: 12, pref: ["语音"], a: ["12-16", "12-18", "", "", "", "", ""] },
  { id: "18", name: "知夏", skills: ["order", "brew"], max: 10, pref: ["大字", "读屏"], a: ["", "", "", "", "", "10-14", "14-18"] },
  { id: "19", name: "松果", skills: ["deliver", "order"], max: 8, pref: ["标准"], a: ["", "", "", "14-18", "", "14-18", "10-12"] },
  { id: "20", name: "栗子", skills: ["brew", "order"], max: 12, pref: ["语音"], a: ["10-12", "10-14", "", "", "", "16-18", "16-18"] },
];

export const ME = "07"; // 本机登录的演示账号（虚构）

// 岗前培训：两门必修 + 一门选修，每门一小节内容 + 1 道小题
export const COURSES = [
  {
    id: "safety",
    name: "设备安全",
    required: true,
    sub: "机器人有异常，先暂停，再联系现场同事。",
    points: [
      "上岗前看一眼机器人周围：安全区里没有顾客、地面指示灯是绿色，再开始操作。",
      "听到异常声音、看到碰撞提示或画面卡住，第一步按「暂停机器人」，再联系现场同事。",
      "热水和蒸汽由机器人在操作区内完成，机械臂不越过顾客取餐区。",
      "下岗前让机械臂回到停靠位，确认屏幕显示「已停靠」。",
    ],
    q: "画面突然卡住，机器人还在动，第一步应该怎么做？",
    options: ["继续操作，等画面自己恢复", "先按「暂停机器人」，再联系现场同事", "直接关掉电脑"],
    answer: 1,
    hint: "回看第 2 条：先让机器人停下来。",
  },
  {
    id: "remote",
    name: "远程操作",
    required: true,
    sub: "先自检，再按「选择 → 预览 → 确认」操作。",
    points: [
      "登录操作台后先做三项自检：画面清楚、声音正常、网络延迟低于 300 毫秒。",
      "每个动作都有确认步骤：选择饮品 → 预览动作 → 确认制作。",
      "键盘、读屏、语音口令、大字界面都可以用，选你自己舒服的方式。",
      "需要休息时点「暂停」，计时随之暂停，已完成的工时不受影响。",
    ],
    q: "开始远程制作前，需要先完成哪三项自检？",
    options: ["画面、声音、网络延迟", "只看画面是否清楚", "不需要自检"],
    answer: 0,
    hint: "回看第 1 条：三项自检。",
  },
  {
    id: "etiquette",
    name: "服务礼仪",
    required: false,
    sub: "顾客需要帮助时，先问一句。",
    points: [
      "顾客在点单屏前停留时，先问候：「您好，需要我介绍今天的饮品吗？」",
      "告诉顾客大约要等多久，不催促顾客。",
      "遇到投诉或自己解决不了的问题，转给现场同事处理。",
    ],
    q: "顾客在点单屏前停了很久没有下单，比较合适的做法是？",
    options: ["直接推荐最贵的饮品", "先问候，问问是否需要介绍", "不打扰，等顾客离开"],
    answer: 1,
    hint: "回看第 1 条：先问候。",
  },
];
