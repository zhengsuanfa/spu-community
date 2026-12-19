// 机器人咖啡厅 · 纯逻辑（排班、核验、计时结算、口令解析）。不依赖 React，可在 Node 里直接运行。
import {
  WEEK,
  HOURS,
  SLOTS,
  STATIONS,
  DEMAND,
  EMPLOYEES,
  RATE,
  DAY_MAX,
  OPEN,
  CLOSE,
} from "./data.js";

/* ---------- 可用时段 ---------- */
// "10-12,14-17" → [10, 11, 14, 15, 16]（每个数字代表 h:00–(h+1):00 这一小时可工作）
export function parseWindows(text) {
  const hours = new Set();
  for (const part of (text || "").split(",")) {
    const m = part.trim().match(/^(\d{1,2})-(\d{1,2})$/);
    if (!m) continue;
    for (let h = +m[1]; h < +m[2]; h++) if (h >= OPEN && h < CLOSE) hours.add(h);
  }
  return [...hours].sort((a, b) => a - b);
}
// [10, 11, 14, 15, 16] → [[10, 12], [14, 17]]
export function toWindows(hours) {
  const out = [];
  for (const h of [...hours].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] === h) last[1] = h + 1;
    else out.push([h, h + 1]);
  }
  return out;
}
export const hm = (h) => String(h).padStart(2, "0") + ":00";
export const range = ([a, b]) => hm(a) + "–" + hm(b);
export const windowsText = (hours) => toWindows(hours).map(range).join("、") || "不排班";

// 默认可用时段（来自 data.js）
export function defaultAvail() {
  const out = {};
  for (const e of EMPLOYEES) out[e.id] = { hours: e.a.map(parseWindows), max: e.max };
  return out;
}
// 合并：默认 + 导师/员工修改过的部分
export function mergeAvail(over = {}) {
  const base = defaultAvail();
  for (const id of Object.keys(over || {})) if (base[id]) base[id] = { ...base[id], ...over[id] };
  return base;
}
// 班次 [a, b) 是否完整落在当天的可用小时里；返回包含它的那段窗口（核验用）
export function containingWindow(hours, [a, b]) {
  return toWindows(hours).find(([x, y]) => x <= a && b <= y) || null;
}

/* ---------- 需求 ---------- */
export function positions() {
  const out = [];
  WEEK.forEach((_, d) =>
    SLOTS.forEach((_, s) =>
      STATIONS.forEach((st, k) => {
        for (let i = 0; i < DEMAND[d][s][k]; i++) out.push({ d, s, st: st.id, i });
      }),
    ),
  );
  return out;
}
export const slotHours = (s) => SLOTS[s][1] - SLOTS[s][0];

/* ---------- 自动排班 ----------
 * 硬约束（任何一条不满足就不会排）：
 *   1. 班次完整落在本人当天的可用时段内（例如可用 14:00–17:00，只能排 14:00–16:00，不能排 16:00–18:00）；
 *   2. 本人会这个岗位；
 *   3. 同一时段只排一个岗位（不重复排班）；
 *   4. 不超过本人每周上限小时数；每天不超过 DAY_MAX 小时。
 * 步骤：
 *   0. 若传入上一版排班 prev：仍满足全部硬约束的班次原样保留（重新排班只动受影响的部分）；
 *   1. 每一步先填「当前能上的人最少」的岗位（最难排的先排）；
 *      候选人里选本周已排时数最少的（公平），再按编号从小到大（稳定、可复现）；
 *   2. 换人补缺：缺口处某位伙伴满足时段和技能，只因同时段已有别的岗位或时数已满而排不进时，
 *      尝试把他原来的那个班次交给另一位满足全部约束的伙伴，成功才交换；
 *   3. 连锁调整补缺（最多 4 步）：A 补缺口 ← A 原来的班次交给 B ← B 原来的班次交给 C……，
 *      每一步都满足全部硬约束，链条走通才生效；
 *   4. 某位伙伴刚改了可用时段（focus）时，按新时段给她安排合理的时数：从工时明显偏多、
 *      且转出后仍不少于她的同事手里接过新时段内的班次，同事腾出的时数再用第 3 步去补缺口；
 *      其他人的班次尽量不动；
 *   5. 仍排不上的岗位如实列为缺口，绝不为了填满而突破可用时段。
 * 输入相同则结果相同（无随机数）。
 */
export function schedule(avail, prev = null, { focus = null } = {}) {
  const ids = EMPLOYEES.map((e) => e.id);
  const skill = Object.fromEntries(EMPLOYEES.map((e) => [e.id, e.skills]));
  const pos = positions();
  const who = pos.map(() => null);
  const hours = Object.fromEntries(ids.map((id) => [id, 0]));
  const dayH = Object.fromEntries(ids.map((id) => [id, WEEK.map(() => 0)]));
  const busy = new Set(); // id|d|s

  const basic = (id, p) => !!avail[id] && !!containingWindow(avail[id].hours[p.d], SLOTS[p.s]) && skill[id].includes(p.st);
  const fits = (id, p) => basic(id, p) && !busy.has(id + "|" + p.d + "|" + p.s);
  const room = (id, p) => hours[id] + slotHours(p.s) <= avail[id].max && dayH[id][p.d] + slotHours(p.s) <= DAY_MAX;
  const can = (id, p) => fits(id, p) && room(id, p);
  const put = (j, id) => {
    const p = pos[j];
    who[j] = id;
    hours[id] += slotHours(p.s);
    dayH[id][p.d] += slotHours(p.s);
    busy.add(id + "|" + p.d + "|" + p.s);
  };
  const take = (j) => {
    const p = pos[j],
      id = who[j];
    who[j] = null;
    hours[id] -= slotHours(p.s);
    dayH[id][p.d] -= slotHours(p.s);
    busy.delete(id + "|" + p.d + "|" + p.s);
  };
  const pick = (cands) => cands.sort((x, y) => hours[x] - hours[y] || (x < y ? -1 : 1))[0];

  // 0) 保留上一版仍然有效的班次
  let kept = 0,
    released = 0;
  for (const a of prev?.assign || []) {
    const j = pos.findIndex((p, k) => !who[k] && p.d === a.d && p.s === a.s && p.st === a.st);
    if (j >= 0 && ids.includes(a.id) && can(a.id, pos[j])) {
      put(j, a.id);
      kept++;
    } else released++;
  }
  // 1) 最难排的先排
  for (;;) {
    let best = -1,
      bestC = null;
    pos.forEach((p, j) => {
      if (who[j]) return;
      const c = ids.filter((id) => can(id, p));
      if (!c.length) return;
      if (!bestC || c.length < bestC.length) (best = j), (bestC = c);
    });
    if (best < 0) break;
    put(best, pick(bestC));
  }
  // 2) 换人补缺（只在硬约束内交换）
  let swaps = 0;
  for (let moved = true; moved && swaps < 200; ) {
    moved = false;
    for (let g = 0; g < pos.length && !moved; g++) {
      if (who[g]) continue;
      const p = pos[g];
      for (const x of ids) {
        if (moved) break;
        if (!basic(x, p)) continue;
        // x 的哪些班次让出来后 x 就能补这个缺：同时段的那一个优先，其次是其他班次（腾出时数）
        const mine = pos
          .map((q, j) => j)
          .filter((j) => who[j] === x)
          .sort((i, k) => (pos[k].d === p.d && pos[k].s === p.s) - (pos[i].d === p.d && pos[i].s === p.s) || i - k);
        for (const j of mine) {
          take(j);
          if (!can(x, p)) {
            put(j, x);
            continue;
          }
          put(g, x);
          const alt = pick(ids.filter((y) => y !== x && can(y, pos[j])));
          if (alt) {
            put(j, alt);
            moved = true;
            swaps++;
            break;
          }
          take(g);
          put(j, x);
        }
      }
    }
  }
  // 3) 连锁调整补缺：找一条「补缺口 ← 让出班次 ← 再让出……」的链，全部满足硬约束才生效
  let budget = 300000;
  const augment = (g, depth, chain) => {
    const p = pos[g];
    const cands = ids.filter((x) => !chain.has(x) && basic(x, p));
    cands.sort((x, y) => (y === focus) - (x === focus) || hours[x] - hours[y] || (x < y ? -1 : 1));
    for (const x of cands) if (can(x, p)) return put(g, x), true;
    if (!depth) return false;
    for (const x of cands) {
      for (let j = 0; j < pos.length; j++) {
        if (who[j] !== x || --budget < 0) continue;
        take(j);
        if (can(x, p)) {
          put(g, x);
          chain.add(x);
          if (augment(j, depth - 1, chain)) return true;
          chain.delete(x);
          take(g);
        }
        put(j, x);
      }
    }
    return false;
  };
  let chains = 0;
  const fillGaps = () => {
    for (let depth = 1; depth <= 4; depth++)
      for (let g = 0; g < pos.length; g++) if (!who[g] && augment(g, depth, new Set())) chains++;
  };
  fillGaps();
  // 4) 刚改了时段的伙伴：从工时偏多的同事手里接过新时段内的班次（转出后同事仍不少于她），再补缺口
  let handed = 0;
  if (focus && avail[focus]) {
    const before = (prev?.assign || []).filter((a) => a.id === focus).reduce((t, a) => t + slotHours(a.s), 0);
    const target = Math.min(avail[focus].max, Math.max(before, 2 * DAY_MAX));
    while (hours[focus] < target) {
      let best = -1;
      pos.forEach((p, j) => {
        const c = who[j];
        if (!c || c === focus || hours[c] - slotHours(p.s) < hours[focus] + slotHours(p.s)) return;
        take(j);
        const ok = can(focus, p);
        put(j, c);
        if (ok && (best < 0 || hours[c] > hours[who[best]])) best = j;
      });
      if (best < 0) break;
      take(best);
      put(best, focus);
      handed++;
      fillGaps();
    }
  }
  const assign = [],
    gaps = [];
  pos.forEach((p, j) => (who[j] ? assign.push({ d: p.d, s: p.s, st: p.st, id: who[j] }) : gaps.push({ d: p.d, s: p.s, st: p.st })));
  const order = (a, b) => a.d - b.d || a.s - b.s || STATIONS.findIndex((x) => x.id === a.st) - STATIONS.findIndex((x) => x.id === b.st) || (a.id || "").localeCompare(b.id || "");
  assign.sort(order);
  gaps.sort(order);
  return { assign, gaps, demand: pos.length, kept, released, swaps, chains, handed };
}

/* ---------- 独立核验（不复用排班过程里的状态，只看结果 + 当前可用时段） ---------- */
export const CHECKS = [
  ["window", "在本人可用时段内"],
  ["skill", "会这个岗位"],
  ["double", "同一时段不重复排"],
  ["week", "不超过每周上限"],
  ["day", "每天不超过 " + DAY_MAX + " 小时"],
];
export function verify(plan, avail) {
  const per = {};
  for (const e of EMPLOYEES) per[e.id] = { id: e.id, hours: 0, shifts: [], bad: 0, max: avail[e.id].max, day: WEEK.map(() => 0) };
  const seen = new Set();
  const problems = [];
  let inside = 0;
  for (const a of plan.assign) {
    const e = EMPLOYEES.find((x) => x.id === a.id);
    const r = per[a.id];
    if (!e || !r) {
      problems.push({ ...a, type: "window", why: "查无此人" });
      continue;
    }
    const win = containingWindow(avail[a.id].hours[a.d], SLOTS[a.s]);
    const why = [];
    if (!win) why.push(["window", "不在本人可用时段内"]);
    else inside++;
    if (!e.skills.includes(a.st)) why.push(["skill", "未掌握该岗位"]);
    const k = a.id + "|" + a.d + "|" + a.s;
    if (seen.has(k)) why.push(["double", "同一时段重复排班"]);
    seen.add(k);
    r.hours += slotHours(a.s);
    r.day[a.d] += slotHours(a.s);
    r.shifts.push({ ...a, win, ok: !why.length, why: why.map((x) => x[1]).join("、") });
    if (why.length) r.bad++;
    for (const [type, w] of why) problems.push({ ...a, type, why: w });
  }
  for (const r of Object.values(per)) {
    if (r.hours > r.max) {
      r.bad++;
      problems.push({ id: r.id, type: "week", why: `每周 ${r.hours} 小时，超过上限 ${r.max} 小时` });
    }
    r.day.forEach((h, d) => {
      if (h > DAY_MAX) {
        r.bad++;
        problems.push({ id: r.id, d, type: "day", why: `当天 ${h} 小时，超过 ${DAY_MAX} 小时` });
      }
    });
  }
  // 覆盖情况：按需求逐格统计
  const filled = {};
  for (const a of plan.assign) {
    const k = a.d + "|" + a.s + "|" + a.st;
    filled[k] = (filled[k] || 0) + 1;
  }
  let need = 0,
    covered = 0;
  const gaps = [];
  WEEK.forEach((_, d) =>
    SLOTS.forEach((_, s) =>
      STATIONS.forEach((st, k) => {
        const n = DEMAND[d][s][k],
          f = filled[d + "|" + s + "|" + st.id] || 0;
        need += n;
        covered += Math.min(n, f);
        if (f < n) gaps.push({ d, s, st: st.id, short: n - f });
      }),
    ),
  );
  const count = Object.fromEntries(CHECKS.map(([t]) => [t, problems.filter((p) => p.type === t).length]));
  return {
    total: plan.assign.length,
    inside,
    problems,
    count,
    ok: problems.length === 0 && inside === plan.assign.length,
    per,
    need,
    covered,
    gaps,
  };
}

// 两次排班的差异（用于“重新排班后变化了什么”）
export function diff(before, after) {
  if (!before) return [];
  const key = (a) => a.d + "|" + a.s + "|" + a.st;
  const group = (plan) => {
    const m = {};
    for (const a of plan.assign) (m[key(a)] = m[key(a)] || []).push(a.id);
    return m;
  };
  const A = group(before),
    B = group(after);
  const out = [];
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[k] || [],
      y = B[k] || [];
    const out1 = x.filter((i) => !y.includes(i)),
      in1 = y.filter((i) => !x.includes(i));
    if (out1.length || in1.length) {
      const [d, s, st] = k.split("|");
      out.push({ d: +d, s: +s, st, out: out1, in: in1 });
    }
  }
  return out.sort((a, b) => a.d - b.d || a.s - b.s);
}

// 本次调整：缺口、某位伙伴的时数、谁的班次变了（调整前 → 调整后）
const hoursOf = (plan, id) => (plan?.assign || []).filter((a) => a.id === id).reduce((t, a) => t + slotHours(a.s), 0);
export function adjustSummary(before, after, focus = null) {
  if (!before) return null;
  const people = [];
  for (const e of EMPLOYEES) {
    const k = (a) => a.d + "|" + a.s + "|" + a.st;
    const A = before.assign.filter((a) => a.id === e.id),
      B = after.assign.filter((a) => a.id === e.id);
    const lost = A.filter((a) => !B.some((b) => k(b) === k(a))),
      got = B.filter((b) => !A.some((a) => k(a) === k(b)));
    if (lost.length || got.length) people.push({ id: e.id, before: hoursOf(before, e.id), after: hoursOf(after, e.id), lost, got });
  }
  people.sort((x, y) => (y.id === focus) - (x.id === focus) || (x.id < y.id ? -1 : 1));
  return {
    focus,
    gapsBefore: before.gaps?.length ?? null,
    gapsAfter: after.gaps.length,
    hoursBefore: focus ? hoursOf(before, focus) : null,
    hoursAfter: focus ? hoursOf(after, focus) : null,
    people,
  };
}

/* ---------- 上岗计时与结算 ----------
 * 一次上岗 = 若干段 {start, end}（Unix 秒）；end 为 null 表示正在计时。
 * 有效时长 = 各段 (end - start) 之和，暂停期间不在任何一段里，所以不计。
 * 计薪 = 有效秒数 × 24 ÷ 3600，只在最后一步四舍五入到分。
 */
export const nowSec = () => Math.floor(Date.now() / 1000);
export const segSec = (g, now = nowSec()) => Math.max(0, (g.end ?? now) - g.start);
export const effective = (segs, now = nowSec()) => (segs || []).reduce((t, g) => t + segSec(g, now), 0);
export const cents = (sec) => Math.round((sec * RATE * 100) / 3600); // 整数“分”，避免浮点误差
export const yuan = (sec) => (cents(sec) / 100).toFixed(2);
export const exact = (sec) => ((sec * RATE) / 3600).toFixed(4); // 未四舍五入的值，只用于展示公式
export const clock = (v) =>
  [v / 3600, (v / 60) % 60, v % 60].map((x) => String(Math.floor(x)).padStart(2, "0")).join(":");
export const spoken = (v) => {
  const h = Math.floor(v / 3600),
    m = Math.floor((v / 60) % 60),
    s = v % 60;
  return (h ? h + " 小时 " : "") + (h || m ? m + " 分 " : "") + s + " 秒";
};
export const stamp = (sec) => {
  if (!sec) return "—";
  const t = new Date(sec * 1000);
  return [t.getHours(), t.getMinutes(), t.getSeconds()].map((x) => String(x).padStart(2, "0")).join(":");
};
export const dateStamp = (sec) => {
  const t = new Date(sec * 1000);
  return t.getMonth() + 1 + "月" + t.getDate() + "日 " + String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0");
};

// 今天在排班周里是第几天；不在 12.14–12.20 内时按 12.18（周五）演示
export function todayIndex(date = new Date()) {
  if (date.getFullYear() === 2026 && date.getMonth() === 11 && date.getDate() >= 14 && date.getDate() <= 20) return date.getDate() - 14;
  return 4;
}

/* ---------- 口令表（完整口令本机直达；其他说法由 SAIG 理解，规则解析见 assist.js 的 ruleIntent） ---------- */
export const COMMANDS = [
  ["start", "开始上岗", "开始计时（需先完成两门必修课）"],
  ["pause", "暂停", "暂停计时，暂停期间不计工时"],
  ["resume", "继续", "继续计时"],
  ["end", "结束上岗", "停止计时并查看本班结算"],
  ["confirm", "确认结束", "在结算页确认结束上岗"],
  ["schedule", "查看排班", "打开排班中心"],
  ["training", "查看培训", "打开岗前培训"],
  ["read", "朗读时长", "朗读本班有效工时和计薪"],
  ["read_page", "朗读页面", "朗读当前页面的主要内容"],
  ["large", "大字模式", "放大字号"],
  ["normal", "标准字号", "恢复标准字号"],
  ["contrast", "高对比", "切换高对比配色"],
  ["home", "返回工作台", "回到上岗计时"],
  ["help", "帮助", "列出可以说的口令"],
];

// 缺口原因：谁满足技能、为什么没排上（全部如实列出）
export function gapWhy(plan, avail, g) {
  const out = [];
  const [a, b] = SLOTS[g.s];
  for (const e of EMPLOYEES) {
    if (!e.skills.includes(g.st)) continue;
    const hrs = avail[e.id].hours[g.d];
    const part = hrs.filter((h) => h >= a && h < b);
    if (!part.length) continue;
    const name = e.id + " " + e.name;
    if (!containingWindow(hrs, SLOTS[g.s])) {
      out.push(name + "：当天只在 " + windowsText(hrs) + " 有空，不能完整覆盖这个班次");
      continue;
    }
    const mine = plan.assign.filter((x) => x.id === e.id);
    const same = mine.find((x) => x.d === g.d && x.s === g.s);
    const wk = mine.reduce((t, x) => t + slotHours(x.s), 0);
    const dy = mine.filter((x) => x.d === g.d).reduce((t, x) => t + slotHours(x.s), 0);
    if (same) out.push(name + "：同一时段已排「" + STATIONS.find((s) => s.id === same.st).name + "」");
    else if (wk + slotHours(g.s) > avail[e.id].max) out.push(name + "：本周已排 " + wk + " 小时，达到本人上限 " + avail[e.id].max + " 小时");
    else if (dy + slotHours(g.s) > DAY_MAX) out.push(name + "：当天已排 " + dy + " 小时（每天最多 " + DAY_MAX + " 小时）");
    else out.push(name + "：可以排，请点「重新排班」");
  }
  return out.length ? out : ["没有会这个岗位、又在这个时段有空的伙伴"];
}

export const nameOf = (id) => id + " " + (EMPLOYEES.find((e) => e.id === id)?.name || "");
export const describe = (c) =>
  WEEK[c.d][0] +
  " " +
  range(SLOTS[c.s]) +
  " " +
  STATIONS.find((s) => s.id === c.st).name +
  "：" +
  (c.out.length ? c.out.map(nameOf).join("、") : "缺口") +
  " → " +
  (c.in.length ? c.in.map(nameOf).join("、") : "缺口");
