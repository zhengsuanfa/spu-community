// 连通测试：导航页「测试模型连接」和 scripts/check-ai.mjs 使用
export default {
  ping: {
    async run(input, ctx) {
      const text = String(input.text || "只回复 SAIG OK").slice(0, 200);
      const r = await ctx.chat({ system: "你是一个专业的AI助手。", user: text, maxTokens: 400, temperature: 0 });
      return { text: r.text.trim(), model: r.model, usage: r.usage };
    },
    async *stream(input, ctx) {
      const text = String(input.text || "只回复 SAIG OK").slice(0, 200);
      return yield* ctx.stream({ system: "你是一个专业的AI助手。", user: text, maxTokens: 400, temperature: 0 });
    },
  },
};
