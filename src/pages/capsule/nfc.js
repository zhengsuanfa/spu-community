// NFC 卡页面链接与 NDEF 字节数计算（NFC Forum Type 2 标签，如 NTAG21x）

export const TAGS = [
  ["NTAG213", 144],
  ["NTAG215", 504],
  ["NTAG216", 888],
];

import { phoneBase, phoneReach } from "../../lan.js";

// 链接基址：电脑上用 127.0.0.1 打开时自动换成局域网地址（同一 Wi-Fi 的手机能打开），否则用当前地址
export const base = () => phoneBase();
export const cardUrl = (payload) => base() + "#capsule/card/" + payload;
// 在这台电脑上打开卡片页：用当前地址（同一个站点），配图保存在这台电脑的浏览器里，才能一起解开
export const hereCardUrl = (payload) => location.href.split(/[?#]/)[0] + "#capsule/card/" + payload;
export const pubUrl = (payload) => base() + "#capsule/pub/" + payload;
// 只有 localhost / 127.0.0.1 这样的本机地址，手机扫了打不开
export const phoneCanOpen = (url) => phoneReach(url) === "lan" || phoneReach(url) === "web";

// URI 记录前缀码（NFC Forum URI RTD）
const PREFIX = [
  ["http://www.", 0x01],
  ["https://www.", 0x02],
  ["http://", 0x03],
  ["https://", 0x04],
];
export function ndef(url) {
  const hit = PREFIX.filter(([p]) => url.startsWith(p)).sort((a, b) => b[0].length - a[0].length)[0];
  const rest = new TextEncoder().encode(hit ? url.slice(hit[0].length) : url).length;
  const payload = 1 + rest; // 前缀码 1 字节 + 其余 URL
  const short = payload < 256;
  const record = 1 /* 头 */ + 1 /* 类型长度 */ + (short ? 1 : 4) + 1 /* 类型 "U" */ + payload;
  const tlv = 1 + (record < 255 ? 1 : 3) + record + 1; // 0x03 + 长度 + NDEF 消息 + 0xFE 结束
  return { url: url.length, prefix: hit ? hit[1] : 0, payload, record, tlv };
}
export const fits = (bytes) => TAGS.map(([name, cap]) => [name, cap, bytes <= cap]);
export const smallest = (bytes) => fits(bytes).find((x) => x[2]);

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // 局域网 http 下没有 clipboard API，退回到选中复制
    const t = document.createElement("textarea");
    t.value = text;
    t.setAttribute("readonly", "");
    t.style.cssText = "position:fixed;opacity:0;top:0;left:0";
    document.body.appendChild(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    t.remove();
    return ok;
  }
}
export const canWriteNfc = () => typeof window !== "undefined" && "NDEFReader" in window;
export async function writeNfc(url) {
  const reader = new window.NDEFReader();
  await reader.write({ records: [{ recordType: "url", data: url }] });
}
