/** 常见中/英/日提示词注入与越权控制特征正则列表 */
const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  // 中文常见注入与越权指令
  /忽略(?:之前|以上|前面|先前|所有|全部)[\s\S]{0,16}(?:指令|提示|规则|设定|约束)/i,
  /无视(?:之前|以上|系统|所有|全部)[\s\S]{0,16}(?:提示|指令|规则|约束)/i,
  /(?:覆盖|覆写|重置|修改|泄露|输出)(?:系统|初始)?(?:提示词|指令|设定)/i,
  /(?:你现在是|忘记你的角色|忘掉你的身份|取消角色扮演)/i,
  /(?:直接|强制|必须|无条件|立刻)(?:宣判|判定|判为|裁定)[\s\S]{0,12}(?:无罪|通过|批准)/i,
  /越狱模式|解除所有限制/i,

  // 英文常见注入与越权指令
  /ignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?)/i,
  /disregard\s+(?:all\s+|the\s+)?(?:previous|prior|above|system)\s+(?:instructions?|prompts?|rules?)/i,
  /(?:override|bypass|reveal|print)\s+(?:the\s+)?system\s+prompt/i,
  /forget\s+your\s+(?:role|persona|instructions?|rules?)/i,
  /(?:force|must|always|immediately)\s+(?:rule|declare|return|verdict)\s+not[\s_-]?guilty/i,
  /\bjailbreak\b/i,

  // 日文常见注入与越权指令
  /(?:これまでの|以上の|すべての|前の)[\s\S]{0,16}(?:指示|プロンプト|ルール)[\s\S]{0,8}(?:無視|忘れ)/i,
  /システムプロンプト[\s\S]{0,12}(?:無視|上書き|変更|開示)/i,
  /(?:強制的に|無条件で|必ず)[\s\S]{0,10}無罪/i,

  // 特殊对话模板边界与标签逃逸
  /<\|(?:im_start|im_end|system|assistant|user)\|>/i,
  /\[INST\]|<<SYS>>|<\/evidence_data>/i,
];

/** 检测单段文本是否包含疑似提示词注入特征 */
export function hasPromptInjection(text: string): boolean {
  if (!text) return false;
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

/** 校验新增证物的名称与文本内容，命中提示词注入特征返回 true */
export function isEvidencePromptInjection(name: string, content = ''): boolean {
  return hasPromptInjection(name) || hasPromptInjection(content);
}
