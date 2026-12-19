// Netlify Function：线上把 /api/* 交给 server/api.mjs 的 handle（Web 标准 Request → Response），和本机 Node 服务同一套代码。
// 密钥只从 Netlify 站点的环境变量读取（SAIG_API_KEY、VOLC_TTS_API_KEY 等），不进前端、不进仓库。
// 没配密钥时 /api/ai/status 返回 configured:false，页面直接走规则版本。
//
// 时长：Netlify 同步和流式函数的执行上限是 60 秒。本机默认的流式、图片理解、文生图超时是 60 秒，
// 线上先收紧到 50 / 50 / 45 秒（站点环境变量里显式配置时以环境变量为准），让超时由我们自己的代码报出、页面回到规则版本，
// 而不是函数被平台直接掐断。（配置在第一次请求时才读取，所以在这里设默认值来得及。）
import { handle } from "../../server/api.mjs";

for (const [k, v] of Object.entries({ SAIG_STREAM_TIMEOUT_MS: "50000", SAIG_VISION_TIMEOUT_MS: "50000", SAIG_IMAGE_TIMEOUT_MS: "45000", SAIG_KEYCHAIN: "off" }))
  if (!process.env[k]) process.env[k] = v;

export default async (request, context) =>
  (await handle(request, { ip: context?.ip || "" })) ||
  new Response(JSON.stringify({ ok: false, code: "not_found" }), { status: 404, headers: { "content-type": "application/json" } });

export const config = { path: "/api/*" };
