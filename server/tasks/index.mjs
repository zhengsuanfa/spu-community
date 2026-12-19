// 业务任务注册表：每题一个文件，提示词与后处理都在服务端。
// 任务形如 { "名称": { run(input, ctx) => 结果对象, stream?(input, ctx) => 异步迭代器 } }
// ctx: { chat(opts), stream(opts), image(opts), parseJson(text), fail(message), signal, cfg }
import ping from "./ping.mjs";
import home from "./home.mjs";
import market from "./market.mjs";
import diagnosis from "./diagnosis.mjs";
import guest from "./guest.mjs";
import capsule from "./capsule.mjs";
import coffee from "./coffee.mjs";

export const tasks = { ...ping, ...home, ...market, ...diagnosis, ...guest, ...capsule, ...coffee };
