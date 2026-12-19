// 这台电脑的局域网地址：手机和电脑连同一个 Wi-Fi 时，扫码打开的就是这个地址。
// 有多块网卡时挑最像「家里 / 会场 Wi-Fi」的那块：私有网段（192.168 / 10 / 172.16–31）、
// Wi-Fi 或有线网卡（en* / eth* / wlan*）优先；跳过回环、自分配（169.254）、
// VPN / 组网（utun、tailscale、100.64/10）、代理虚拟网卡（198.18/15）和 Docker / 虚拟机网桥。
import os from "node:os";

const SKIP_NAME = /^(lo|utun|tun|tap|ppp|ipsec|gif|stf|awdl|llw|anpi|ap\d|bridge|docker|br-|veth|vmnet|vboxnet|virbr|zt|tailscale|wg)/i;
const GOOD_NAME = /^(en|eth|wlan|wl|wi-?fi|以太网|无线)/i;

function score(name, ip) {
  if (SKIP_NAME.test(name)) return -1;
  const [a, b] = ip.split(".").map(Number);
  if (a === 127 || (a === 169 && b === 254)) return -1; // 回环 / 自分配
  if (a === 100 && b >= 64 && b <= 127) return -1; // 运营商级 NAT、Tailscale
  if (a === 198 && (b === 18 || b === 19)) return -1; // 代理软件的虚拟网段
  let s = 0;
  if (a === 192 && b === 168) s += 30;
  else if (a === 10) s += 25;
  else if (a === 172 && b >= 16 && b <= 31) s += 20;
  if (GOOD_NAME.test(name)) s += 10;
  if (/^(en0|eth0|wlan0)$/i.test(name)) s += 2; // macOS 的 en0 通常就是 Wi-Fi / 主网卡
  return s;
}

/** 最合适的局域网 IPv4 地址；找不到（没连网）时返回空字符串 */
export function lanIp() {
  let best = "";
  let top = -1;
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (!a || a.internal || (a.family !== "IPv4" && a.family !== 4)) continue;
      const s = score(name, a.address);
      if (s > top) (top = s), (best = a.address);
    }
  }
  return top >= 0 ? best : "";
}

/** 手机能打开的地址，例如 http://192.168.1.20:5180 ；没连网时返回空字符串 */
export const lanOrigin = (port) => {
  const ip = lanIp();
  return ip ? `http://${ip}:${port}` : "";
};

/** 把局域网地址写进页面：前端的店铺二维码、时间胶囊卡片链接据此换成手机能打开的地址 */
export const injectLan = (html, origin) =>
  origin ? html.replace("<head>", `<head><script>window.__LAN_ORIGIN__=${JSON.stringify(origin)}</script>`) : html;
