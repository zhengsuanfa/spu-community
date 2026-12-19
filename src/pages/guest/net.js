// 模型调用的「可以再试一次」判断（前端用）：上游繁忙、后端重启或网络抖动。都只重试有限次，不无限重试。
// 密钥无效、无权限、没配置、离线文件等不会好转的错误不重试，直接回到规则版本。
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function transient(e, signal) {
  if (signal?.aborted) return false; // 用户自己点了停止
  const c = e?.code;
  if (c === "rate_limited" || c === "busy" || c === "network") return true;
  if (c === "aborted") return true; // 不是本页取消的：后端重启时进行中的请求会被中止
  if (c === "unreachable") return !e.status; // 连接被拒（后端正在重启）；404 说明根本没有后端，不重试
  if (c === "upstream") return !e.status || e.status >= 500;
  return false;
}
