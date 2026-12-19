// 手机扫码用的链接地址。
// 电脑上用 127.0.0.1 / localhost 打开时，换成服务端写进页面的局域网地址（window.__LAN_ORIGIN__），
// 同一 Wi-Fi 下的手机扫码就能打开；已经用局域网地址或线上域名打开时，直接用当前地址。
const LOOP = /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|::1|0\.0\.0\.0)$/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** 链接基址（含路径，不含 # 之后），例如 http://192.168.1.20:5180/index.html */
export function phoneBase() {
  if (location.protocol === "file:") return location.href.split(/[?#]/)[0];
  const lan = typeof window !== "undefined" && window.__LAN_ORIGIN__;
  const origin = LOOP.test(location.hostname) && lan ? String(lan).replace(/\/+$/, "") : location.origin;
  return origin + location.pathname;
}

/**
 * 这个链接手机能不能打开。
 * @returns {"lan"|"web"|"local"|"file"} lan：局域网地址（手机连同一个 Wi-Fi）；web：线上域名；local：本机地址；file：离线文件
 */
export function phoneReach(url) {
  if (/^file:/i.test(url)) return "file";
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    return "file";
  }
  if (LOOP.test(host)) return "local";
  return PRIVATE.test(host) ? "lan" : "web";
}

/** 扫码提示：手机打不开时说明原因，局域网地址时提醒连同一个 Wi-Fi */
export function phoneHint(url) {
  const r = phoneReach(url);
  if (r === "lan") return { ok: true, text: `手机和电脑连同一个 Wi‑Fi，扫码即可打开（${new URL(url).host}）` };
  if (r === "local") return { ok: false, text: "这台电脑现在没有连上局域网，二维码里只能放本机地址，手机扫了打不开。电脑连上 Wi‑Fi 后刷新页面，二维码会自动换成局域网地址。" };
  if (r === "file") return { ok: false, text: "这是直接打开的离线文件，没有服务器，手机扫码打不开；可以先在电脑上点开链接查看。" };
  return { ok: true, text: "" };
}
