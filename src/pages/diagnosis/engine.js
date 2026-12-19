// 企业 AI 转型快速诊断 · 确定性规则引擎 + 计价公式
// 纯 JS（不碰 DOM），页面和服务端（server/tasks/diagnosis.mjs）共用：
// - 规则版本：diagnose(answers) 完全离线，同样的回答永远得到同样的报告（模型不可用时的降级路径）
// - 模型版本：模型只给出「选哪个模板、用哪些数据和系统、复杂度」，人天和价格一律由这里的 costOf() 计算

/* ---------- 选项与识别规则 ---------- */

// 行业：显示顺序
export const INDUSTRIES = [
  "制造加工",
  "零售门店",
  "餐饮",
  "批发贸易",
  "医药健康",
  "会展活动",
  "物流配送",
  "教育培训",
  "专业服务",
  "其他",
];
// 行业：从文字识别（按优先级）
const INDUSTRY_RE = [
  ["医药健康", /药店|药房|医药|诊所|医疗|健康|康复/],
  ["餐饮", /餐饮|餐厅|饭店|奶茶|咖啡|烘焙|小吃|火锅/],
  ["会展活动", /会展|会务|展会|展览|论坛|活动策划|活动执行/],
  ["批发贸易", /批发|档口|贸易|进出口|经销|代理商/],
  ["物流配送", /物流|快递|货运|仓储服务/],
  ["教育培训", /教育|培训机构|学校|课程|辅导/],
  ["专业服务", /咨询|律所|会计|设计公司|广告|代账|中介/],
  ["制造加工", /制造|加工|工厂|车间|零部件|生产/],
  ["零售门店", /零售|门店|花店|花房|便利店|超市|服装店|小店/],
];
export const SIZES = ["10 人以内", "10–50 人", "50–200 人", "200 人以上"];

export const FLOWS = [
  "接单",
  "报价",
  "采购",
  "生产排产",
  "仓储备货",
  "配送发货",
  "门店销售",
  "客服售后",
  "活动执行",
  "对账收款",
  "招聘排班",
];

// 数据在哪里：系数只作用于「数据接入与清洗」
export const DATA = [
  { id: "excel", label: "Excel/共享表格", coef: 1.0, re: /excel|表格|wps|共享表|在线表|台账/i },
  { id: "email", label: "邮件", coef: 1.1, re: /邮件|邮箱|email/i },
  { id: "shop", label: "网店/平台后台", coef: 1.2, re: /网店|淘宝|天猫|京东|拼多多|抖店|有赞|微店|美团|饿了么|小程序|平台后台/ },
  { id: "files", label: "Word/PDF 文件", coef: 1.2, re: /word|pdf|文档|文件夹|扫描件/i },
  { id: "im", label: "企业微信/钉钉/飞书", coef: 1.2, re: /企业微信|企微|钉钉|飞书/ },
  { id: "wechat", label: "微信聊天", coef: 1.3, re: /(?<!企业)微信|私聊|聊天/ },
  { id: "paper", label: "纸质单据", coef: 1.3, re: /纸质|纸上|手写|本子|送货单|手工登记/ },
  { id: "erp", label: "ERP/进销存系统", coef: 1.5, re: /erp|进销存|管家婆|sap/i },
];

// 已有系统：每多对接 1 个系统 +2 人天（第 1 个含在数据接入里）
export const SYSTEMS = [
  { id: "erp", label: "ERP/进销存", re: /erp|进销存|管家婆|sap/i },
  { id: "fin", label: "财务软件（用友/金蝶等）", re: /用友|金蝶|财务软件|记账软件|畅捷通/ },
  { id: "crm", label: "CRM 客户管理", re: /crm|客户管理系统|销售易|纷享/i },
  { id: "shop", label: "网店/外卖平台后台", re: /网店|淘宝|天猫|京东|拼多多|抖店|有赞|微店|美团|饿了么|外卖/ },
  { id: "im", label: "企业微信/钉钉/飞书", re: /企业微信|企微|钉钉|飞书/ },
  { id: "oa", label: "OA 审批", re: /OA|审批系统|泛微|致远/ },
  { id: "none", label: "都没有，主要靠 Excel 和微信", re: /没有系统|都没有|没用系统|没有用系统/ },
];

// 人工把关与合规
export const GUARDS = [
  { id: "sign", label: "报价/合同要负责人签字", re: /签字|签批|审批|审核|老板确认|经理确认|负责人(?:核对|确认)/ },
  { id: "money", label: "金额、付款必须人工确认", re: /金额|付款|改价|赊账|打款|下单前/ },
  { id: "pi", label: "涉及客户个人信息（电话、地址）", re: /个人信息|电话|手机号|地址|身份证|隐私|会员信息|购药记录/ },
  { id: "health", label: "涉及健康/病历/处方信息", re: /处方|病历|健康信息|用药|诊疗|医保|病人|患者/ },
  { id: "reg", label: "有行业监管要求（药品、食品、财务等）", re: /监管|药监|GSP|食品安全|审计|药品|处方药/ },
  { id: "local", label: "数据不能出公司（需本地部署）", re: /本地部署|不能出公司|内网|不上云|私有化|不能上传/ },
  { id: "none", label: "暂时没有特别要求", re: /没有特别|暂时没有|无特别/ },
];

export const BUDGETS = [
  ["1 万以内", [0, 1]],
  ["1–3 万", [1, 3]],
  ["3–8 万", [3, 8]],
  ["8 万以上", [8, null]],
  ["还没想好", null],
];
export const TIMES = [
  ["1 个月内", 1],
  ["1–3 个月", 3],
  ["3 个月以上", 6],
  ["不着急", null],
];

/* ---------- 智能体模板库（15 个） ---------- */
// base：五个阶段的人天区间 [需求梳理, 数据接入与清洗, 智能体配置与提示词, 测试与人工复核流程, 培训上线]
// calls：每天大约调用模型的次数，按人数档 [10 人以内, 10–50, 50–200, 200+]
export const TEMPLATES = [
  {
    id: "order",
    name: "订单录入助手",
    pain: "手工录入订单",
    re: /订单|抄单|录单|录入|下单|接单|补货单|要货单|抄到|抄进|发错码/,
    ind: ["制造加工", "批发贸易", "零售门店", "医药健康", "餐饮"],
    uses: ["email", "wechat", "paper", "excel", "shop", "im"],
    sys: ["erp", "shop", "crm"],
    pi: true,
    task: "把客户发来的订单（或门店要货单）逐条整理成标准订单行：客户、品名/型号、数量、交期、备注，写进订单表草稿，由业务员核对后提交。",
    input: "邮件正文、聊天消息、拍照的纸质单、门店发来的要货表",
    output: "标准格式的订单草稿表；看不清或缺字段的单元格标黄并写明原因",
    data: "历史订单表、客户名单、产品/型号对照表",
    review: "业务员逐单核对型号、数量和交期后才提交；智能体不改价格，也不替客户做决定。",
    steps: [
      "收集近一个月的订单原文 50 份，人工整理出标准答案",
      "整理产品型号对照表，配置提取规则和提示词，在测试表里试跑",
      "业务员并行使用：智能体出草稿、人工照常录入，逐单对比差异",
      "汇总差错类型、补充规则，由业务负责人决定是否转为日常流程",
    ],
    accept: "试用期内每周随机抽查 50 单，逐字段比对草稿和人工录入结果，记录差错条数和类型；是否转为日常流程由业务负责人判断。",
    risk: "前提：能拿到订单原文和产品型号表。风险：格式五花八门或手写潦草时会提取错，必须保留人工核对；型号表不全会匹配失败。",
    base: [[1, 1.5], [1.5, 2.5], [2, 3], [1.5, 2.5], [0.5, 1]],
    calls: [15, 40, 120, 300],
  },
  {
    id: "stock",
    name: "库存核对助手",
    pain: "核对库存/盘点",
    re: /库存|盘点|缺货|缺料|备货|备料|效期|临期|过期|补货|花材/,
    ind: ["制造加工", "零售门店", "批发贸易", "医药健康", "餐饮"],
    uses: ["excel", "erp", "paper", "shop"],
    sys: ["erp", "shop"],
    pi: false,
    task: "每天把库存表和当天订单/要货单对一遍，列出数量不足、临近效期或账实不符的物料，生成补货和盘点待办清单。",
    input: "库存表（或进销存导出）、当日订单/要货单、安全库存与效期设置",
    output: "缺货与临期清单（物料、现有量、需求量、差额、建议动作），每天推送给仓管或店长",
    data: "库存表、物料/商品编码、安全库存或效期信息",
    review: "补货数量由仓管或店长确认后才下单；盘点差异必须人工复盘，智能体只做提示。",
    steps: [
      "对齐物料编码，整理两周的库存表和订单作为测试样本",
      "设定缺货、临期规则，配置每日核对任务",
      "每天早上推送清单，仓管对照实物核对并标注对错",
      "复盘误报和漏报，调整规则后决定是否每日运行",
    ],
    accept: "试用期内每天把智能体清单与仓管的人工盘点结果逐项对比，记录漏报和误报条目；是否可用由仓库负责人判断。",
    risk: "前提：库存表按时更新、编码统一。风险：账实不符时清单会跟着错，需要先做一次盘点校准；规则阈值要由业务人员确认。",
    base: [[1, 1.5], [1.5, 3], [1.5, 2.5], [1.5, 2], [0.5, 1]],
    calls: [10, 30, 80, 200],
  },
  {
    id: "delivery",
    name: "交付排期提醒助手",
    pain: "跟进交期/排期",
    re: /交期|排产|发货|配送|送达|催单|排期|执行表|活动执行|会务/,
    ind: ["制造加工", "物流配送", "会展活动", "零售门店"],
    uses: ["excel", "erp", "email", "im"],
    sys: ["erp", "im"],
    pi: false,
    task: "读取订单交期、排产计划或活动执行表，每天生成按人、按岗位的待办清单；交期临近或进度滞后时提醒负责人。",
    input: "订单交期表、排产计划、活动执行表",
    output: "每人每日待办清单，以及临近和逾期提醒（发到工作群或邮件）",
    data: "交期/排期表、岗位与负责人名单",
    review: "改交期、调排产由负责人决定；提醒只发内部同事，不直接发给客户。",
    steps: [
      "梳理交期和排期表的字段，确认谁需要收到什么提醒",
      "配置每日待办和提醒规则，先只发给试点小组",
      "试点小组每天反馈提醒是否准确、是否打扰",
      "调整频率和内容后，扩大到全部相关岗位",
    ],
    accept: "试用期内每天把提醒清单与实际计划核对，记录漏提醒和错提醒的条目；由使用的同事打分决定是否继续。",
    risk: "前提：计划表有专人更新。风险：计划临时变更没录入时提醒会过时；提醒太多会被忽略，需要控制频率。",
    base: [[0.5, 1], [1, 2], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [10, 25, 60, 150],
  },
  {
    id: "faq",
    name: "客服问答助手",
    pain: "回复重复的顾客咨询",
    re: /咨询|客服|顾客问|客户问|反复问|问价|售后|群里问|有没有货|有没有某/,
    ind: ["零售门店", "餐饮", "医药健康", "教育培训", "物流配送"],
    uses: ["wechat", "shop", "im", "files", "excel"],
    sys: ["shop", "im", "crm"],
    pi: true,
    task: "根据整理好的问答资料（营业时间、价格、配送范围、售后规则）给客服起草回复；资料里没有的问题如实说明并转人工。",
    input: "顾客在微信、网店或群里的提问",
    output: "回复草稿（附引用的资料条目）；没有资料或涉及投诉、退款时标记「转人工」",
    data: "常见问答清单、价格表、配送与售后规则",
    review: "试用期所有回复由客服确认后再发；退款、投诉、价格例外一律转人工。",
    steps: [
      "整理 50 条常见问题和标准答案，标出必须转人工的情况",
      "配置知识库和回答规则，在内部群里测试",
      "客服并行使用：智能体出草稿，客服修改后发送并记录改动",
      "根据改动补充资料，确定哪些问题可以直接回复",
    ],
    accept: "试用期抽查 50 条真实提问，由客服主管逐条判断草稿是「可直接发 / 需修改 / 答错」，并检查没有资料的问题是否都转了人工。",
    risk: "前提：有人维护问答资料。风险：资料过期会答错，需要每周更新；不能编造资料里没有的信息。",
    base: [[1, 1.5], [1.5, 2.5], [2, 3], [1.5, 2.5], [0.5, 1]],
    calls: [30, 80, 200, 500],
  },
  {
    id: "quote",
    name: "报价单生成助手",
    pain: "做报价单",
    re: /报价|询价|算价|核价/,
    ind: ["制造加工", "批发贸易", "专业服务", "会展活动"],
    uses: ["excel", "email", "wechat", "erp", "files"],
    sys: ["erp", "crm"],
    pi: false,
    task: "按客户需求、公司价目表和计价规则，生成报价单初稿（品名、规格、数量、单价、小计、有效期），交负责人审核后发出。",
    input: "客户询价内容（邮件或聊天）、价目表、计价规则（阶梯价、运费等）",
    output: "按公司模板排好的报价单初稿；超出规则的价格标红待审",
    data: "价目表、历史报价单、计价与折扣规则",
    review: "所有报价发出前由负责人审核签字；折扣和特价只能由负责人填写。",
    steps: [
      "收集 30 份历史报价单，整理价目表和计价规则",
      "配置报价模板和计算规则，用历史询价试算",
      "销售并行使用，对比智能体初稿与人工报价的差异",
      "确认规则无误后，作为报价初稿工具日常使用",
    ],
    accept: "用 30 份历史询价重新生成报价，逐项核对单价和合计是否符合规则，差异由负责人逐条确认原因。",
    risk: "前提：价目表和计价规则写得清楚。风险：特殊工艺或非标品无法套规则，必须人工报价。",
    base: [[1, 1.5], [1, 2], [2, 3], [1.5, 2], [0.5, 1]],
    calls: [5, 15, 40, 100],
  },
  {
    id: "doc",
    name: "合同/单据审核辅助",
    pain: "审核合同/单据",
    re: /合同|审核单据|单据审核|发票审核|审单|票据|条款/,
    ind: ["专业服务", "医药健康", "批发贸易", "制造加工"],
    uses: ["files", "paper", "email", "erp"],
    sys: ["oa", "erp", "fin"],
    pi: true,
    task: "对照公司的审核清单，逐项检查合同或单据（抬头、金额、日期、关键条款、签章），列出缺项和疑点，供审核人参考。",
    input: "合同、送货单、发票等单据的扫描件或电子版",
    output: "审核意见表：检查项、结果（符合/缺失/存疑）、原文位置",
    data: "审核清单、合同模板、历史单据样本",
    review: "智能体只列疑点、不下结论；签字和放行由审核人负责。",
    steps: [
      "把审核要点整理成清单，挑 30 份历史单据（含有问题的）作样本",
      "配置识别与核对规则，在样本上试跑",
      "审核人并行使用：先看智能体疑点再人工审核，记录漏检",
      "补充清单项，确定哪些单据类型可以先用",
    ],
    accept: "用已知结果的 30 份历史单据测试，检查疑点是否覆盖了人工发现的问题，漏检条目逐一复盘。",
    risk: "前提：审核标准能写成清单。风险：扫描件模糊会识别错；法律判断不能交给智能体。",
    base: [[1, 1.5], [1.5, 2.5], [2, 3], [2, 2.5], [0.5, 1]],
    calls: [5, 20, 50, 120],
  },
  {
    id: "minutes",
    name: "会议/工单纪要助手",
    pain: "整理会议纪要/工单",
    re: /会议|纪要|工单|报修|维修记录|交接班|周报/,
    ind: ["制造加工", "物流配送", "专业服务", "会展活动"],
    uses: ["files", "im", "excel", "paper"],
    sys: ["im", "oa"],
    pi: false,
    task: "把会议录音转写文字、维修或报修工单整理成结构化纪要：结论、待办、负责人、截止时间。",
    input: "会议录音转写文字、工单描述、交接班记录",
    output: "统一格式的纪要和待办清单，发到工作群并同步到表格",
    data: "录音转写文本、工单记录、人员名单",
    review: "纪要发出前由会议主持人或班组长确认；涉及决定和金额的内容必须人工核对。",
    steps: [
      "收集 10 次会议或 50 条工单作为样本，定好纪要模板",
      "配置整理规则，生成纪要并与人工版本对比",
      "主持人或班组长每次确认后发出，记录修改量",
      "固定流程：会后或工单关闭后自动生成初稿",
    ],
    accept: "连续 10 次会议或 50 条工单，由主持人对照原始记录检查待办和负责人是否齐全，记录遗漏项。",
    risk: "前提：会议有录音或工单有文字记录。风险：多人同时说话时转写会出错；保密会议不建议使用。",
    base: [[0.5, 1], [1, 1.5], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [5, 15, 40, 100],
  },
  {
    id: "dedupe",
    name: "报名名单去重助手",
    pain: "报名名单去重",
    re: /报名|名单|重复|去重|签到|参会/,
    ind: ["会展活动", "教育培训", "专业服务"],
    uses: ["excel", "shop", "wechat", "im"],
    sys: ["crm", "im"],
    pi: true,
    task: "合并多个渠道的报名表，按手机号、姓名、单位等字段找出重复和信息不全的报名，生成待复查清单。",
    input: "各渠道导出的报名表（小程序、在线表单、手工登记）",
    output: "合并后的名单，以及疑似重复和缺字段清单（标明依据），交工作人员确认",
    data: "报名表、签到表、历史参会名单",
    review: "合并或删除记录前由工作人员确认；手机号等个人信息只在内部表格中处理。",
    steps: [
      "收集上一场活动的报名表，人工标注真正的重复项",
      "配置去重规则（手机号、姓名加单位等），在旧数据上试跑",
      "下一场活动报名期间每天运行，工作人员复查疑似项",
      "根据复查结果调整规则，固定为报名期的日常流程",
    ],
    accept: "用上一场已人工去重的名单测试，逐条比对疑似重复清单与人工结果，记录漏标和误标。",
    risk: "前提：报名表字段基本一致。风险：同名不同人、一人多号会误判，所以只标记、不自动删除。",
    base: [[0.5, 1], [1, 2], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [5, 15, 40, 100],
  },
  {
    id: "purchase",
    name: "采购比价助手",
    pain: "采购比价",
    re: /采购|比价|供应商|进货/,
    ind: ["制造加工", "会展活动", "餐饮", "医药健康", "批发贸易"],
    uses: ["email", "excel", "wechat", "files", "erp"],
    sys: ["erp", "fin"],
    pi: false,
    task: "汇总各家供应商的报价，按同一规格整理成比价表，标出价格、交期、付款条件的差异，供采购负责人决定。",
    input: "供应商报价（邮件附件、聊天文字、表格）、采购需求单",
    output: "统一口径的比价表和差异说明；最终选择一栏留给负责人填写",
    data: "采购需求、供应商名单、历史采购价",
    review: "选哪家、是否下单由采购负责人决定；智能体不联系供应商。",
    steps: [
      "整理近期 20 次采购的报价和最终选择作为样本",
      "配置规格对齐规则和比价表模板，用样本试算",
      "采购员并行使用，对比人工比价表与智能体结果",
      "确认口径后，作为采购前的固定步骤",
    ],
    accept: "用 20 次历史采购复算比价表，逐项核对单价、合计和条款摘要是否与原报价一致。",
    risk: "前提：报价单能拿到电子版。风险：规格描述不统一时会对错行，需要人工确认对应关系。",
    base: [[0.5, 1], [1, 2], [1.5, 2.5], [1, 1.5], [0.5, 1]],
    calls: [5, 10, 30, 80],
  },
  {
    id: "recon",
    name: "对账助手",
    pain: "月底对账",
    re: /对账|账单|回款|收款|应收|应付|结算|流水/,
    ind: ["批发贸易", "零售门店", "餐饮", "专业服务"],
    uses: ["excel", "erp", "shop", "files"],
    sys: ["fin", "erp", "shop"],
    pi: false,
    task: "把银行流水、平台账单和自家订单/发票逐笔匹配，列出对不上的款项和原因线索，生成对账差异表。",
    input: "银行流水导出、平台账单、订单与发票台账",
    output: "已匹配明细和差异清单（金额、日期、可能原因），交会计核对",
    data: "银行流水、平台账单、订单与发票台账",
    review: "差异处理和记账由会计确认；智能体不改账、不发起付款。",
    steps: [
      "取上月完整的流水和台账，由会计标出正确的匹配结果",
      "配置匹配规则（金额、日期、单号），在上月数据上试跑",
      "月底并行对账，会计逐条核对差异清单",
      "确认规则后作为月结前的固定步骤",
    ],
    accept: "用上月已对完的账测试，逐笔比较匹配结果与会计结果，差异条目逐条复盘。",
    risk: "前提：能导出电子流水和账单。风险：合并付款、分批付款会匹配错，需要人工判断；财务数据要控制查看权限。",
    base: [[1, 1.5], [1.5, 3], [1.5, 2.5], [1.5, 2.5], [0.5, 1]],
    calls: [5, 15, 40, 100],
  },
  {
    id: "resume",
    name: "招聘筛简历辅助",
    pain: "筛选简历",
    re: /招聘|简历|面试|招人/,
    ind: ["餐饮", "零售门店", "物流配送", "制造加工"],
    uses: ["files", "email", "shop"],
    sys: ["im", "oa"],
    pi: true,
    task: "按岗位要求清单，把收到的简历整理成统一的摘要表（经历、技能、可到岗时间），并标出与要求对应的条目，供招聘人员筛选。",
    input: "招聘平台导出的简历、岗位要求",
    output: "候选人摘要表，每一条对应要求都注明简历原文依据",
    data: "岗位说明、简历文件",
    review: "是否约面试由招聘人员决定；智能体不做淘汰，不使用年龄、性别等与岗位无关的信息。",
    steps: [
      "写清岗位要求，挑 30 份已处理过的简历作样本",
      "配置摘要模板和对应规则，在样本上试跑",
      "招聘人员并行使用，记录摘要遗漏和错误",
      "确认无误后，用于新岗位的初筛整理",
    ],
    accept: "用 30 份历史简历测试，由招聘人员检查摘要是否与简历原文一致，并确认没有与岗位无关的筛选条件。",
    risk: "前提：岗位要求明确。风险：涉及个人信息，需要限定查看权限、定期删除；避免任何歧视性筛选。",
    base: [[0.5, 1], [1, 1.5], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [5, 15, 40, 120],
  },
  {
    id: "kb",
    name: "内部知识库问答",
    pain: "查制度/找资料",
    re: /制度|手册|规范|SOP|找资料|查资料|新员工|带新人|说明书|培训资料/,
    ind: ["专业服务", "教育培训", "医药健康", "制造加工"],
    uses: ["files", "im", "excel"],
    sys: ["im", "oa"],
    pi: false,
    task: "把制度、操作手册、产品资料整理成内部知识库，员工提问时给出答案并附原文出处；查不到就如实说查不到。",
    input: "员工在工作群或网页里的提问",
    output: "带出处的答案；没有资料时提示联系对应负责人",
    data: "制度文件、操作手册、产品说明、培训资料",
    review: "资料由各部门负责人审核后再入库；涉及处罚、薪酬的问题转人事。",
    steps: [
      "收集现有制度和手册，挑出新员工最常问的 30 个问题",
      "整理文档，配置知识库和引用规则",
      "选 5 名员工试用，记录答错和找不到的问题",
      "补齐资料，开放给全员使用并指定维护人",
    ],
    accept: "用 30 个常见问题测试，逐条检查答案与原文是否一致、出处是否正确，查不到时是否如实说明。",
    risk: "前提：文档基本齐全。风险：文档版本过期会给出旧答案，需要指定维护人。",
    base: [[0.5, 1], [1.5, 2.5], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [10, 30, 80, 200],
  },
  {
    id: "inspect",
    name: "巡检记录整理助手",
    pain: "整理巡检记录",
    re: /巡检|点检|检查表|温湿度|冷链|设备检查|安全检查/,
    ind: ["制造加工", "餐饮", "物流配送", "医药健康"],
    uses: ["paper", "excel", "files", "im"],
    sys: ["im", "erp"],
    pi: false,
    task: "把巡检、点检记录（纸质表拍照、表格、语音描述）整理成统一台账，标出异常项和超期未检，生成整改待办。",
    input: "巡检表照片、点检表格、现场语音记录",
    output: "巡检台账，以及异常和超期清单，推送给负责人",
    data: "巡检项目清单、历史巡检记录、设备/区域名单",
    review: "异常是否成立、如何整改由负责人确认；涉及安全的异常仍按原流程上报。",
    steps: [
      "统一巡检表模板，收集近一个月的记录作为样本",
      "配置识别与异常规则，在样本上试跑",
      "巡检员并行提交，主管核对台账和异常清单",
      "确认后替代手工汇总台账",
    ],
    accept: "用一个月的历史记录测试，逐条核对台账与原始记录，检查异常和超期项是否都被列出。",
    risk: "前提：巡检项目固定。风险：照片模糊、手写难认时会漏项；安全事项不能只依赖智能体。",
    base: [[0.5, 1], [1.5, 2.5], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [5, 15, 40, 100],
  },
  {
    id: "copy",
    name: "营销文案草稿（需人工审）",
    pain: "写宣传文案",
    re: /文案|朋友圈|推文|宣传|海报|小红书|抖音|直播|新款图片/,
    ind: ["零售门店", "餐饮", "教育培训", "会展活动"],
    uses: ["files", "excel", "shop", "wechat"],
    sys: ["shop"],
    pi: false,
    task: "根据商品资料和活动信息，起草朋友圈、公众号或平台商品描述的草稿，只写资料里有的事实，发布前由人工审核。",
    input: "商品资料（名称、规格、价格、实拍图说明）、活动规则",
    output: "几版文案草稿，每版注明用到的资料条目；不写资料里没有的功效或数字",
    data: "商品资料、过往发布的文案、用语规范",
    review: "所有文案发布前人工审核；不夸大、不写未经证实的功效和数据，医药、食品类按广告法审核。",
    steps: [
      "整理 20 个商品的资料和用语规范，列出禁用表述",
      "配置文案模板和禁用词检查",
      "运营人员试用，记录修改量和被拦下的表述",
      "确定审核流程后日常使用",
    ],
    accept: "试用期抽查 30 篇草稿，由运营负责人逐篇检查是否有夸大或资料以外的信息，记录修改原因。",
    risk: "前提：商品资料准确。风险：模型可能写出夸张表述，必须人工审核；医药类广告受严格限制。",
    base: [[0.5, 1], [1, 1.5], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [5, 15, 40, 100],
  },
  {
    id: "bomdiff",
    name: "清单变更比对助手",
    pain: "清单改版核对",
    re: /清单.{0,6}(?:改|变|版)|改版|变更|版本|BOM|物料清单|对一遍/,
    ind: ["会展活动", "制造加工"],
    uses: ["excel", "email", "files", "im"],
    sys: ["erp", "im"],
    pi: false,
    task: "比对物料清单（或 BOM、执行表）的新旧两版，列出新增、删除、数量变化的条目，生成变更单和需要通知的人。",
    input: "新旧两版清单（Excel 或共享表格）",
    output: "变更明细（条目、旧值、新值）和采购/执行变更单草稿",
    data: "物料清单各版本、物料台账、供应商对应表",
    review: "变更单由项目负责人确认后，再通知采购或供应商。",
    steps: [
      "收集 3 个项目的多版清单，人工标出真实变更",
      "配置比对规则和变更单模板，在样本上试跑",
      "下一个项目每次改版都运行，项目负责人核对变更单",
      "确认后作为改版后的固定步骤",
    ],
    accept: "用已知变更的历史版本测试，逐条核对变更明细是否齐全、数量是否正确。",
    risk: "前提：清单有相对固定的列。风险：改了名称的条目可能被当成「删除＋新增」，需要人工确认。",
    base: [[0.5, 1], [1, 1.5], [1.5, 2], [1, 1.5], [0.5, 1]],
    calls: [5, 10, 30, 80],
  },
];
export const PAINS = TEMPLATES.map((t) => t.pain);
export const FALLBACK = ["kb", "minutes", "copy"];

/* ---------- 访谈问题（8 个主题） ---------- */
// 模型主持访谈时，这 8 个主题是服务端的访谈提纲：每个主题由模型结合前面的回答现场写问题，
// 回答太短时追问（不超过 2 次）；问题总数（含追问）服务端硬性限制 ≤10。规则版本直接用下面的固定问法。
export const QUESTIONS = [
  {
    id: "base",
    short: "企业概况",
    ask: "先认识一下：贵公司怎么称呼？做哪个行业，大概多少人？",
    hint: "公司名称选填；行业、人数点选或打字都行。",
    name: true,
    groups: [
      { key: "industry", label: "行业", single: true, options: INDUSTRIES },
      { key: "size", label: "人数", single: true, options: SIZES },
    ],
    ph: "补充一句，例如：做汽车零部件加工，有两个车间",
  },
  {
    id: "flow",
    short: "业务与流程",
    ask: "主要做什么业务？一天的工作大概是怎么走的？",
    hint: "点选涉及的环节，再用一句话把流程串起来，建议会更准。",
    groups: [{ key: "flow", options: FLOWS }],
    ph: "例如：客户发邮件下单 → 车间排产 → 仓库备料发货",
  },
  {
    id: "pain",
    short: "最费时的环节",
    ask: "哪个环节最费时间、最容易出错？",
    hint: "可以多选；用自己的话描述一下具体情况更好。",
    groups: [{ key: "pain", options: PAINS }],
    ph: "例如：每天从邮件抄 30 多张订单，型号常抄错",
  },
  {
    id: "data",
    short: "数据在哪里",
    ask: "这些环节用到的数据，现在都放在哪里？",
    hint: "可以多选。数据的样子决定接入的工作量。",
    groups: [{ key: "data", options: DATA.map((d) => d.label) }],
    ph: "例如：订单在邮件里，库存是仓库每天更新的 Excel",
  },
  {
    id: "sys",
    short: "已有系统",
    ask: "已经在用哪些系统或软件？",
    hint: "可以多选。需要对接的系统越多，工期越长。",
    groups: [{ key: "sys", options: SYSTEMS.map((d) => d.label) }],
    ph: "例如：金蝶只用来记账，平时用企业微信沟通",
  },
  {
    id: "guard",
    short: "人工把关与合规",
    ask: "哪些步骤必须人工把关？有没有合规或隐私方面的要求？",
    hint: "这些会写进每个建议的「人工复核点」，也会计入工期。",
    groups: [{ key: "guard", options: GUARDS.map((d) => d.label) }],
    ph: "例如：报价必须经理签字；客户电话和地址不能外传",
  },
  {
    id: "plan",
    short: "预算与时间",
    ask: "预算和期望的上线时间，大概在什么区间？",
    hint: "给个大概区间就行，报告会拿它和估算做对照。",
    groups: [
      { key: "budget", label: "预算", single: true, options: BUDGETS.map((b) => b[0]) },
      { key: "time", label: "上线时间", single: true, options: TIMES.map((b) => b[0]) },
    ],
    ph: "例如：预算 3 到 5 万，希望 2 个月内先上线一项",
  },
  {
    id: "first",
    short: "最想先解决",
    ask: "如果只能先解决一件事，最希望先解决什么？",
    hint: "选一项或用一句话说说原因，它会排在试点第一位。",
    groups: [{ key: "first", single: true, options: [] }],
    ph: "例如：先把邮件订单录入理顺，业务员每天花在这上面的时间最多",
  },
];

/* ---------- 红线：不承诺收益数字 ---------- */
const RED_SRC = [
  "\\d+(?:\\.\\d+)?\\s*(?:个)?(?:月|年|周)内?(?:就能|就可以|即可|可以|能)?(?:回本|收回成本)",
  "(?:ROI|roi|投资回报率?|回报率|收益率)(?:[^。；，,\\n]{0,8}?\\d+(?:\\.\\d+)?\\s*(?:%|％|倍))?",
  "(?:节省|节约|减少|降低|提升|提高|增加|增长|缩短|提效|增收|减员|省下|省出|多赚|翻)[^。；，,\\n]{0,10}?\\d+(?:\\.\\d+)?\\s*(?:%|％|倍|成|个百分点)(?:的)?(?:人力|成本|时间|效率|工时|收入|利润|销量|营收)?",
  "\\d+(?:\\.\\d+)?\\s*(?:%|％)\\s*的?(?:效率|成本|人力|时间|收入|利润|销量|营收|产能|工时)",
  "(?:节省|节约|省下|省出|减少)\\s*\\d+(?:\\.\\d+)?\\s*(?:万|千|元|小时|个?工时|个?人|天)",
  "回本|收回成本|稳赚|包赚",
  "(?:保证|确保|承诺|必定|一定能)[^。；\\n]{0,8}?(?:收益|增收|盈利|增长|回报|提效|赚)",
  "(?:效率|产能|销量|营收|收入|利润|业绩)\\s*(?:提升|提高|增长|翻)\\s*\\d",
  "(?:提升|提高|增长|增加|节省|减少|降低|缩短)[^。；，\\n]{0,6}?(?:一半|翻倍|[一二两三四五六七八九十]+(?:倍|成))",
  "翻倍|翻一番|翻番",
];
export const RED_LINE = RED_SRC.map((s) => new RegExp(s));
export const RED_NOTE = "〔期望效果，待试点验证〕";
export function redlineScan(text) {
  const hits = [];
  for (const re of RED_LINE) {
    const m = text.match(new RegExp(re.source, "g"));
    if (m) hits.push(...m);
  }
  return hits;
}
// 访谈原话里如果出现收益数字，写进报告前改写为「待试点验证」
export function cleaner() {
  const memo = new Map();
  const fn = (s = "") => {
    const key = String(s);
    if (memo.has(key)) return memo.get(key)[0];
    let out = key,
      n = 0;
    for (const re of RED_LINE)
      out = out.replace(new RegExp(re.source, "g"), () => {
        n++;
        return RED_NOTE;
      });
    memo.set(key, [out, n]);
    return out;
  };
  fn.count = () => [...memo.values()].reduce((s, v) => s + v[1], 0);
  return fn;
}

/* ---------- 文字解析 ---------- */
function cnNum(s = "") {
  const d = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  return s
    .replace(/十([一二三四五六七八九])/g, (_, a) => "1" + d[a])
    .replace(/([一二两三四五六七八九])十/g, (_, a) => d[a] + "0")
    .replace(/十/g, "10")
    .replace(/[一二两三四五六七八九]/g, (c) => d[c]);
}
export function parseSize(text = "") {
  const m = cnNum(text).match(/(\d+)\s*(?:多|来)?\s*(?:个)?\s*(?:人|名员工|位员工|员工|名)/);
  if (!m) return "";
  const n = +m[1];
  return n <= 10 ? SIZES[0] : n <= 50 ? SIZES[1] : n <= 200 ? SIZES[2] : SIZES[3];
}
export function parseBudget(text = "") {
  const s = cnNum(text);
  let m = s.match(/(\d+(?:\.\d+)?)\s*万?\s*(?:到|至|-|–|—|~|～)\s*(\d+(?:\.\d+)?)\s*万/);
  if (m) return [+m[1], +m[2]];
  m = s.match(/(\d+(?:\.\d+)?)\s*万/);
  if (m) return [+m[1], +m[1]];
  m = s.match(/(\d+)\s*千/);
  if (m) return [+m[1] / 10, +m[1] / 10];
  return null;
}
export function parseMonths(text = "") {
  const s = cnNum(text);
  if (/半年/.test(s)) return 6;
  let m = s.match(/(\d+(?:\.\d+)?)\s*个?\s*月/);
  if (m) return +m[1];
  m = s.match(/(\d+)\s*周/);
  if (m) return Math.max(0.5, +m[1] / 4.3);
  return null;
}
function detectIndustry(text = "") {
  for (const [k, re] of INDUSTRY_RE) if (re.test(text)) return k;
  return "";
}
// 从原话里截出包含关键词的那一句，用来写「因为你提到…」
export function quote(text = "", re) {
  if (!text || !re) return "";
  const parts = text.split(/[。；;！!？?\n，,]/).map((x) => x.trim()).filter(Boolean);
  for (const p of parts) {
    const m = p.match(re);
    if (!m) continue;
    if (p.length <= 28) return p;
    const at = m.index;
    const from = Math.max(0, at - 12);
    return (from ? "…" : "") + p.slice(from, from + 26) + (from + 26 < p.length ? "…" : "");
  }
  return "";
}
const uniq = (a) => [...new Set(a)];
// 提到了、且前面没有「没有 / 不 / 无 / 未」之类的否定词（例如「没有上 ERP」不算有 ERP）
export function mentions(text = "", re) {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  for (const m of text.matchAll(g)) {
    const before = text.slice(Math.max(0, m.index - 4), m.index);
    if (!/没|不|无|未/.test(before)) return true;
  }
  return false;
}
export const join = (a, s = "、") => a.filter(Boolean).join(s);

export const blank = () => ({ name: "", picks: {}, text: "" });
export function isAnswered(a) {
  return !!(
    a &&
    ((a.name || "").trim() ||
      (a.text || "").trim() ||
      Object.values(a.picks || {}).some((v) => v && v.length))
  );
}
// 「最想先解决」的选项来自前面选过或提到的环节
export function optionsFor(q, answers) {
  if (q.id !== "first") return q.groups.map((g) => g.options);
  const a = answers.pain || blank();
  const picked = a.picks?.pain || [];
  const said = TEMPLATES.filter((t) => t.re.test(a.text || "")).map((t) => t.pain);
  const list = uniq([...picked, ...said]);
  return [list.length ? list : PAINS];
}
// 用户气泡里显示的回答
export function summarize(q, a) {
  if (!a) return "";
  const p = a.picks || {};
  const bits = [];
  if (q.name) bits.push((a.name || "").trim());
  for (const g of q.groups) {
    const v = p[g.key] || [];
    if (v.length) bits.push(g.label && !q.name && q.groups.length > 1 ? g.label + "：" + v.join("、") : v.join("、"));
  }
  const head = join(bits, q.name ? " · " : "；");
  const t = (a.text || "").trim();
  return head && t ? head + "。" + t : head || t;
}

// 对话记录 → 按主题合并的回答（同一主题的追问回答拼在一起），规则引擎和模型都用它
export function answersFromTurns(turns = []) {
  const out = {};
  for (const t of turns) {
    if (!t || !t.answer || !isAnswered(t.answer)) continue;
    const a = out[t.topic] || blank();
    const picks = { ...a.picks };
    for (const [k, v] of Object.entries(t.answer.picks || {})) picks[k] = uniq([...(picks[k] || []), ...(v || [])]);
    out[t.topic] = {
      name: (a.name || "").trim() || (t.answer.name || "").trim(),
      picks,
      text: join([(a.text || "").trim(), (t.answer.text || "").trim()], "；"),
    };
  }
  return out;
}

/* ---------- 从回答整理事实 ---------- */
export function facts(answers, clean = (s) => s) {
  const A = (id) => answers[id] || blank();
  const T = (id) => clean((A(id).text || "").trim());
  const P = (id, k) => A(id).picks?.[k] || [];
  const all = QUESTIONS.map((q) => A(q.id).text || "").join("。");
  const name = clean((A("base").name || "").trim()) || "贵公司";
  const industry =
    P("base", "industry")[0] || detectIndustry(T("base") + " " + name) || detectIndustry(all) || "其他";
  const size = P("base", "size")[0] || parseSize(T("base")) || parseSize(all) || "";
  const tier = size ? SIZES.indexOf(size) : 1;
  const fromList = (list, labels, text) =>
    list.filter((d) => labels.includes(d.label) || mentions(text, d.re)).map((d) => d.id);
  let data = fromList(DATA, P("data", "data"), A("data").text || "");
  if (!data.length) data = fromList(DATA, [], all);
  const sys = fromList(SYSTEMS, P("sys", "sys"), A("sys").text || "").filter((x) => x !== "none");
  const guard = fromList(GUARDS, P("guard", "guard"), A("guard").text || "").filter((x) => x !== "none");
  const bPick = BUDGETS.find((b) => b[0] === P("plan", "budget")[0]);
  const tPick = TIMES.find((b) => b[0] === P("plan", "time")[0]);
  const budget = bPick ? bPick[1] : parseBudget(A("plan").text || "");
  const months = tPick ? tPick[1] : parseMonths(A("plan").text || "");
  return {
    name,
    industry,
    size,
    tier: tier < 0 ? 1 : tier,
    data,
    sys,
    guard,
    budget,
    budgetLabel: bPick ? bPick[0] : budget ? fmtWan(budget) : "",
    months,
    timeLabel: tPick ? tPick[0] : months ? "约 " + fmtNum(months) + " 个月" : "",
    T,
    P,
  };
}

/* ---------- 打分：选出 3 个智能体 ---------- */
export function rank(answers, clean = (s) => s) {
  const f = facts(answers, clean);
  const { T, P } = f;
  const flowPicks = P("flow", "flow");
  const other = join([T("data"), T("sys"), T("guard"), T("base")], "。");
  const firstPick = P("first", "first")[0];
  return TEMPLATES.map((t, order) => {
    let score = 0;
    const why = [];
    if (P("pain", "pain").includes(t.pain)) {
      score += 5;
      why.push("你把「" + t.pain + "」列为最费时的环节");
    }
    const q1 = quote(T("pain"), t.re);
    if (q1) {
      score += 4;
      why.push("你提到「" + q1 + "」");
    }
    const q2 = quote(T("first"), t.re);
    if (firstPick === t.pain || q2) {
      score += 4;
      why.push("你说最想先解决「" + (q2 || t.pain) + "」");
    }
    const q3 = quote(T("flow"), t.re) || flowPicks.find((p) => t.re.test(p));
    if (q3) {
      score += 2;
      why.push("你的工作流程里有「" + q3 + "」");
    }
    if (quote(other, t.re)) score += 1;
    if (score > 0 && t.ind.includes(f.industry)) {
      score += 1;
      why.push("和" + f.industry + "的日常业务直接相关");
    }
    const have = t.uses.filter((d) => f.data.includes(d));
    if (score > 0 && have.length) {
      score += 1;
      why.push("需要的数据已经有：" + labels(DATA, have));
    }
    return { t, score, why, order };
  }).sort((a, b) => b.score - a.score || a.order - b.order);
}
export const labels = (list, ids) => join(ids.map((id) => list.find((d) => d.id === id)?.label));

/* ---------- 工期与价格 ---------- */
export const RATE = [1000, 1500]; // 元/人天，示例参考价
export const PHASES = ["需求梳理", "数据接入与清洗", "智能体配置与提示词", "测试与人工复核流程", "培训上线"];
export const SIZE_ADD = [0, 0.5, 1, 2];
export const INTEG_ADD = 2;
export const COMP = { pi: 1, health: 2, reg: 1 };
export const LOCAL = [3, 5];
export const DAYS_PER_WEEK = 4;
export const WORKDAYS = 22;
export const CALL_PRICE = [0.02, 0.1];
export const SERVER = [100, 300];
export const SERVER_LOCAL = [300, 600];
const r05 = (x) => Math.round(x * 2) / 2;
const ceil10 = (x) => Math.ceil(x / 10) * 10;

export const CX = { 标准: 0, 较复杂: 1, 复杂: 2 };
/**
 * 单个智能体的工期与价格（公式见 BASIS）。
 * @param t 模板
 * @param f 企业事实（facts() 或模型画像合并后的结果）
 * @param opt.uses 模型选定的数据来源 id（只能是企业已有的）；不给时按模板与企业数据的交集
 * @param opt.sys  模型选定的对接系统 id（只能是企业已有的）；不给时按模板与企业系统的交集
 * @param opt.cx   复杂度 { level: "标准"|"较复杂"|"复杂", why }；规则版本不判定，按标准 +0
 */
export function costOf(t, f, opt = {}) {
  const used = (opt.uses && opt.uses.length ? opt.uses : t.uses).filter((d) => f.data.includes(d));
  const srcs = used.length ? used : ["excel"];
  const coef = Math.max(...srcs.map((id) => DATA.find((d) => d.id === id).coef));
  const coefFrom = DATA.find((d) => srcs.includes(d.id) && d.coef === coef);
  const sys = (opt.sys ? opt.sys : t.sys).filter((s) => f.sys.includes(s));
  const integ = Math.max(0, sys.length - 1) * INTEG_ADD;
  const comp = [];
  if (t.pi && f.guard.includes("pi")) comp.push(["个人信息", COMP.pi]);
  if (t.pi && f.guard.includes("health")) comp.push(["健康/处方信息", COMP.health]);
  if (f.guard.includes("reg")) comp.push(["行业监管", COMP.reg]);
  const compSum = comp.reduce((s, c) => s + c[1], 0);
  const add = SIZE_ADD[f.tier];
  const rows = PHASES.map((k, i) => {
    const [lo, hi] = t.base[i];
    if (i !== 1) return { k, lo, hi };
    return {
      k,
      lo: r05(lo * coef),
      hi: r05(hi * coef),
      base: [lo, hi],
      coef,
      note: (used.length ? labels(DATA, srcs) : "未说明数据位置，按 Excel 估算") + "，取最高系数 ×" + coef.toFixed(1) + "（" + coefFrom.label + "）",
    };
  });
  rows.push({
    k: "系统集成",
    lo: integ,
    hi: integ,
    note: sys.length
      ? "对接 " + sys.length + " 个系统：" + labels(SYSTEMS, sys) + (sys.length > 1 ? "；第 1 个含在数据接入中，其余每个 +" + INTEG_ADD : "；含在数据接入中")
      : "不对接系统",
  });
  rows.push({
    k: "合规要求",
    lo: compSum,
    hi: compSum,
    note: comp.length ? comp.map(([k, v]) => k + " +" + v).join("，") : "未涉及",
  });
  rows.push({
    k: "人数规模（培训）",
    lo: add,
    hi: add,
    note: (f.size || "人数未说明，按 10–50 人") + " +" + add,
  });
  const level = opt.cx && CX[opt.cx.level] !== undefined ? opt.cx.level : "";
  const cx = level ? CX[level] : 0;
  rows.push({
    k: "复杂度加项",
    lo: cx,
    hi: cx,
    note: level ? "SAIG 判定「" + level + "」" + (opt.cx.why ? "：" + opt.cx.why : "") + " +" + cx : "规则版本不判定复杂度，按标准 +0",
  });
  const lo = rows.reduce((s, r) => s + r.lo, 0);
  const hi = rows.reduce((s, r) => s + r.hi, 0);
  const weeks = [Math.ceil(lo / DAYS_PER_WEEK) + 1, Math.ceil(hi / DAYS_PER_WEEK) + 1];
  const calls = t.calls[f.tier];
  return {
    rows,
    srcs,
    sys,
    days: [lo, hi],
    weeks,
    price: [lo * RATE[0], hi * RATE[1]],
    run: { calls, month: calls * WORKDAYS, cost: [ceil10(calls * WORKDAYS * CALL_PRICE[0]), ceil10(calls * WORKDAYS * CALL_PRICE[1])] },
  };
}

// 按周排试点步骤：4 个阶段分到 W 周里
export function weekPlan(steps, W) {
  const w = Math.min(6, Math.max(2, W));
  const map = {
    2: [[1, [0, 1]], [2, [2, 3]]],
    3: [[1, [0]], [2, [1]], [3, [2, 3]]],
    4: [[1, [0]], [2, [1]], [3, [2]], [4, [3]]],
    5: [[1, [0]], [2, [1]], ["3–4", [2]], [5, [3]]],
    6: [[1, [0]], ["2–3", [1]], ["4–5", [2]], [6, [3]]],
  }[w];
  return map.map(([wk, idx]) => ["第 " + wk + " 周", idx.map((i) => steps[i]).join("；")]);
}

/* ---------- 生成报告 ---------- */
// 企业的把关/合规要求 → 写进每个建议的「人工复核点」
export function extraReview(g) {
  const out = [];
  if (g.includes("pi")) out.push("电话、地址等个人信息在送入模型前脱敏，原始数据只留在公司内部");
  if (g.includes("health")) out.push("不生成用药、诊疗建议，相关问题一律转药师或医生");
  if (g.includes("reg")) out.push("保留每次人工审核的记录，便于监管检查");
  if (g.includes("local")) out.push("选用可本地部署的模型或私有化服务，数据不出公司");
  if (g.includes("money")) out.push("涉及金额、付款的字段只读不改，由人工确认");
  if (g.includes("sign")) out.push("需要签字的文件仍走原审批流程");
  return out;
}
export const reviewFor = (t, g) => extraReview(g).filter((x) => t.pi || !/个人信息|用药/.test(x));

// 合计、运行成本、与预算/时间的对照：规则版本和模型版本共用
export function totals(f, sugs) {
  const g = f.guard;
  const common = g.includes("local") ? [{ k: "本地部署环境搭建（项目公共项）", lo: LOCAL[0], hi: LOCAL[1] }] : [];
  const days = [
    sugs.reduce((s, x) => s + x.days[0], 0) + common.reduce((s, x) => s + x.lo, 0),
    sugs.reduce((s, x) => s + x.days[1], 0) + common.reduce((s, x) => s + x.hi, 0),
  ];
  const price = [days[0] * RATE[0], days[1] * RATE[1]];
  const weeks = [
    sugs.reduce((s, x) => s + x.weeks[0], 0) + (common.length ? 1 : 0),
    sugs.reduce((s, x) => s + x.weeks[1], 0) + (common.length ? 1 : 0),
  ];
  const server = g.includes("local") ? SERVER_LOCAL : SERVER;
  const run = {
    rows: sugs.map((s) => ({ name: s.name, ...s.run })),
    server,
    serverNote: g.includes("local") ? "本地设备的电费与运维（设备采购另行报价）" : "轻量云服务器或现有电脑加定时任务",
    total: [
      sugs.reduce((s, x) => s + x.run.cost[0], 0) + server[0],
      sugs.reduce((s, x) => s + x.run.cost[1], 0) + server[1],
    ],
  };

  // 预算与时间对照
  let budgetFit = "访谈中没有给出预算区间，报告只给估算，不做对照。";
  if (f.budget) {
    const cap = f.budget[1] == null ? Infinity : f.budget[1] * 10000;
    let acc = 0,
      k = 0;
    for (const s of sugs) {
      if (acc + s.price[1] > cap) break;
      acc += s.price[1];
      k++;
    }
    budgetFit =
      price[1] <= cap
        ? "三项合计上限 " + yuan(price[1]) + "，在预算「" + f.budgetLabel + "」以内。"
        : k > 0
          ? "三项合计上限 " + yuan(price[1]) + " 超出预算「" + f.budgetLabel + "」。建议先做前 " + k + " 项（上限 " + yuan(acc) + "），其余放到下一阶段。"
          : "第 1 项上限 " + yuan(sugs[0].price[1]) + " 已超出预算「" + f.budgetLabel + "」。建议把第 1 项缩小到一个部门或一类单据试点，或调整预算。";
  }
  let timeFit = "访谈中没有给出期望上线时间。";
  if (f.months) {
    const cap = f.months * 4.3;
    timeFit =
      weeks[1] <= cap
        ? "三项按顺序试点约 " + range(weeks) + " 周，在期望的「" + f.timeLabel + "」以内。"
        : sugs[0].weeks[1] <= cap
          ? "期望「" + f.timeLabel + "」内可先完成第 1 项（" + range(sugs[0].weeks) + " 周），其余两项顺延。"
          : "期望「" + f.timeLabel + "」偏紧：第 1 项需要 " + range(sugs[0].weeks) + " 周，建议先缩小试点范围（例如只做一类订单或一个门店）。";
  }
  return { common, days, price, weeks, run, budgetFit, timeFit };
}

// 现状 8 条：按访谈原话整理（规则版本）
export function statusRows(f) {
  const T = f.T,
    P = f.P;
  const say = (picks, text) => join([picks.length ? picks.join("、") : "", text ? "原话：「" + text + "」" : ""], "。");
  return [
    ["企业概况", join([f.name, f.industry, f.size || "人数未说明"], "，") + (T("base") ? "。补充：「" + T("base") + "」" : "")],
    ["业务与流程", say(P("flow", "flow"), T("flow")) || "未说明"],
    ["最费时的环节", say(P("pain", "pain"), T("pain")) || "未说明"],
    ["数据在哪里", say(P("data", "data"), T("data")) || (f.data.length ? labels(DATA, f.data) : "未说明")],
    ["已有系统", say(P("sys", "sys"), T("sys")) || "未说明"],
    ["人工把关与合规", say(P("guard", "guard"), T("guard")) || "未说明"],
    [
      "预算与时间",
      join([f.budgetLabel ? "预算 " + f.budgetLabel : "", f.timeLabel ? "期望上线 " + f.timeLabel : ""], "；") +
        (T("plan") ? (f.budgetLabel || f.timeLabel ? "。" : "") + "原话：「" + T("plan") + "」" : "") || "未说明",
    ],
    ["最想先解决", say(P("first", "first"), T("first")) || "未说明"],
  ];
}

export function diagnose(answers, meta = {}) {
  const clean = cleaner();
  const f = facts(answers, clean);
  const ranked = rank(answers, clean);
  let chosen = ranked.filter((x) => x.score > 0).slice(0, 3);
  for (const id of FALLBACK) {
    if (chosen.length >= 3) break;
    if (chosen.some((c) => c.t.id === id)) continue;
    const t = TEMPLATES.find((x) => x.id === id);
    chosen.push({ t, score: 0, why: ["通用起步项：不改动现有业务流程，适合先熟悉智能体的用法"] });
  }
  const sugs = chosen.map((c, i) => {
    const t = c.t;
    const k = costOf(t, f);
    const rx = reviewFor(t, f.guard);
    return {
      no: i + 1,
      id: t.id,
      name: t.name,
      why: c.why.slice(0, 3),
      score: c.score,
      task: t.task,
      input: t.input,
      output: t.output,
      data: t.data + (k.srcs.length ? "（来源：" + labels(DATA, k.srcs) + "）" : ""),
      review: t.review + (rx.length ? "另外：" + rx.join("；") + "。" : ""),
      plan: weekPlan(t.steps, k.weeks[1]),
      accept: t.accept,
      risk: t.risk,
      ...k,
    };
  });

  const r = {
    company: { name: f.name, industry: f.industry, size: f.size || "人数未说明" },
    meta: {
      source: meta.source || "live",
      engine: "rule",
      sample: meta.sample,
      startedAt: meta.startedAt || null,
      finishedAt: meta.finishedAt || null,
      questions: meta.questions || QUESTIONS.length,
      date: meta.date || "",
    },
    status: statusRows(f),
    sugs,
    ...totals(f, sugs),
    basis: BASIS,
    assumptions: ASSUMPTIONS,
    disclaimer: DISCLAIMER,
    rewritten: clean.count(),
  };
  const hits = redlineScan(reportText(r));
  r.redline = { ok: hits.length === 0, hits, rules: RED_RULES };
  return r;
}

export const DISCLAIMER = "建议不构成收益承诺，效果以试点验证为准。工期和价格为估算区间，单价为示例参考价，实际以服务方报价为准。所有企业资料均为演示用虚构信息。";
export const BASIS = [
  "人天单价：按 1 名实施工程师 1,000–1,500 元/人天估算（示例参考价，不含第三方软件授权费）。价格下限 = 人天下限 × 1,000，价格上限 = 人天上限 × 1,500。",
  "五个阶段：需求梳理、数据接入与清洗、智能体配置与提示词、测试与人工复核流程、培训上线，各自的基础人天来自模板库。",
  "数据源系数只乘在「数据接入与清洗」上，取该智能体用到的数据里最高的一档：Excel/共享表格 ×1.0，邮件 ×1.1，网店/平台后台、Word/PDF、企业微信/钉钉/飞书 ×1.2，微信聊天、纸质单据 ×1.3，ERP/进销存 ×1.5。结果按 0.5 人天取整。",
  "系统集成：第 1 个需要对接的系统含在数据接入里，每多 1 个 +2 人天。",
  "合规要求：涉及个人信息 +1 人天、涉及健康/处方信息 +2 人天（只加在会接触个人信息的智能体上），有行业监管要求每项智能体 +1 人天；需要本地部署时另加项目公共项 3–5 人天。",
  "人数规模（培训）：10 人以内 +0，10–50 人 +0.5，50–200 人 +1，200 人以上 +2 人天。",
  "复杂度加项：SAIG 模型按访谈内容判定每个智能体的实施复杂度（标准 +0 / 较复杂 +1 / 复杂 +2 人天），判定理由写在表下；规则版本一律按标准 +0。模型只给模板、数据来源、对接系统和复杂度，不直接给人天或价格。",
  "工期：每个智能体 = ⌈人天 ÷ 4⌉ 周（1 名实施人员每周约 4 个有效人天）+ 1 周企业并行试用；三项按顺序推进时工期相加。",
];
export const ASSUMPTIONS = [
  "每月按 22 个工作日计算。",
  "模型调用按每次 0.02–0.10 元估算（单次约 2–5 千字输入输出，按常见通用大模型接口价位粗估，以实际选用的模型价格为准）。",
  "每天调用次数按人数档估算，见上表；月费用向上取整到 10 元。",
  "服务器：轻量云服务器或现有电脑加定时任务，每月 100–300 元；需要本地部署时按设备电费与运维 300–600 元/月估算，设备采购另计。",
  "不含 ERP、网店平台等第三方接口的授权或年费。",
];
export const RED_RULES = [
  "百分比形式的效益数字",
  "倍数形式的效益数字",
  "多久收回投入一类的表述",
  "投资收益类指标",
  "对效果打包票一类的措辞",
  "节省多少钱、多少人、多少小时一类的数字",
];

// 报告全文（纯文字），红线自检扫描的就是这段
export function reportText(r) {
  const out = [
    r.company.name,
    r.company.industry,
    r.company.size,
    ...r.status.flat(),
    ...(r.diag ? [r.diag.summary, ...r.diag.items.flatMap((x) => [x.aspect, x.finding, x.quote || ""]), ...r.diag.readiness.flatMap((x) => [x.dim, x.level, x.note])] : []),
    ...r.sugs.flatMap((s) => [
      s.name,
      s.stage || "",
      s.users || "",
      s.systemsText || "",
      ...(s.week1 || []),
      ...(s.metrics || []),
      ...s.why,
      s.task,
      s.input,
      s.output,
      s.data,
      s.review,
      ...s.plan.flat(),
      s.accept,
      s.risk,
      ...s.rows.flatMap((x) => [x.k, x.note || ""]),
    ]),
    ...r.common.map((c) => c.k),
    r.budgetFit,
    r.timeFit,
    ...r.basis,
    ...r.assumptions,
    r.run.serverNote,
    r.disclaimer,
  ];
  return out.join("\n");
}

// 公式表：行 = 阶段与加项，列 = 三个智能体 + 合计
export function formulaTable(r) {
  const rows = r.sugs[0].rows.map((row, i) => {
    const cells = r.sugs.map((s) => s.rows[i]);
    return {
      k: row.k,
      cells,
      total: [cells.reduce((a, c) => a + c.lo, 0), cells.reduce((a, c) => a + c.hi, 0)],
    };
  });
  return rows;
}

/* ---------- 格式化 ---------- */
export const fmtNum = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(/\.0$/, ""));
export const range = ([a, b], f = fmtNum) => (a === b ? f(a) : f(a) + "–" + f(b));
export const money = (x) => x.toLocaleString("en-US");
export const yuan = (x) => "¥" + money(x);
export const yuanRange = ([a, b]) => "¥" + money(a) + "–" + money(b);
export function fmtWan([a, b]) {
  if (b == null) return fmtNum(a) + " 万以上";
  return a === b ? "约 " + fmtNum(a) + " 万" : fmtNum(a) + "–" + fmtNum(b) + " 万";
}
export function fmtDuration(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return Math.floor(s / 60) + " 分 " + String(s % 60).padStart(2, "0") + " 秒";
}
