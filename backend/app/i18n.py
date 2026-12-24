from __future__ import annotations

from typing import Any

from app.constants import DEFAULT_UI_LANG
from app.schemas.events import UiLang

# 目标输出语言名称映射（供提示词动态语言指令使用）
LANGUAGE_NAMES: dict[UiLang, str] = {
    "zh": "简体中文",
    "ja": "日本語",
    "en": "English",
}

# 角色三语名牌映射
SPEAKER_NAMES: dict[UiLang, dict[str, str]] = {
    "zh": {
        "phoenix": "成步堂 龙一",
        "edgeworth": "御剑 怜侍",
        "judge": "裁判长",
        "ema": "宝月 茜",
        "system": "法庭系统",
    },
    "ja": {
        "phoenix": "成歩堂 龍一",
        "edgeworth": "御剣 怜侍",
        "judge": "裁判長",
        "ema": "宝月 茜",
        "system": "法廷システム",
    },
    "en": {
        "phoenix": "Phoenix Wright",
        "edgeworth": "Miles Edgeworth",
        "judge": "Judge",
        "ema": "Ema Skye",
        "system": "Court System",
    },
}

# 全量用户可见文案（按 ui_lang 分发，默认 zh）
MESSAGES: dict[UiLang, dict[str, str]] = {
    "zh": {
        # 常驻律师徽章
        "badge_name": "律师徽章",
        "badge_content": "成步堂龙一的律师徽章，闪闪发光。",
        # 固定法庭演出台词
        "court_in_session": "现在开庭！辩护方请陈述本次任务的初步执行方案。",
        "phoenix_present_image": "请法庭仔细看看这份图像证物，真相就藏在画面里！",
        "verdict_not_guilty": "本庭裁定：辩护方论证充分，证据确凿——宣判「无罪」！退庭！",
        "verdict_guilty": "辩护方始终无法回应检方的核心质疑，本庭宣判「有罪」！退庭！",
        "edgeworth_pass_verdict": "既然检方已无异议，本庭当庭宣判「无罪」！退庭！",
        "autopsy_judge_pause": "嗯？御剑检察官，你那边还有新的发现吗？",
        # 成步堂兜底台词与方案
        "phoenix_opening_fallback": "辩护方已受理任务「{task_preview}」，现在呈上初步执行方案！",
        "phoenix_plan_fallback": "1. 明确任务范围：{task}\n2. 核验前置约束与证物依据\n3. 将方案提交法庭审查",
        "phoenix_rebuttal_fallback": "根据辩护方刚刚补充的事实与证物，这项方案已经完全明确且具备安全保障！",
        "phoenix_plan_update_prefix": "【辩护方补充方案】",
        "edgeworth_reaction_fallback": "唔……！竟然还有这一手吗，成步堂……！",
        # 御剑兜底台词
        "edgeworth_initial_point_fallback": "缺少具体的约束条件、验收标准或操作授权依据。",
        "edgeworth_initial_fallback": "哼，连最起码的边界条件和具体依据都没说清楚，就敢把这种半成品呈上法庭吗，成步堂！",
        "edgeworth_press_phoenix_fallback": "请把你的质疑具体拆解一下，我们到底缺少哪些关键信息？",
        "edgeworth_press_line_fallback": "哼，既然辩护方连这点都听不明白，那我就再说清楚一点：{objection}",
        "edgeworth_badge_phoenix_fallback": "请看我胸前这枚闪闪发光的律师徽章！这证明我是如假包换的辩护律师！",
        "edgeworth_badge_snark_fallback": "成步堂……别每次词穷了就掏出你那枚闪闪发光的律师徽章！这可不能当需求规格或授权证明！",
        "edgeworth_autopsy_point_fallback": "缺少执行失败时的回滚窗口与关联影响核验预案。",
        "edgeworth_autopsy_line_fallback": "哼……刚才送来的「更新的尸检报告」显示，你的方案还漏掉了一个致命边界：万一执行中途出错，回滚预案和关联影响怎么处理？",
        "edgeworth_followup_point_fallback": "请正面提供具体证据或明确的技术规格。",
        "edgeworth_followup_line_fallback": "光凭空口白话可说服不了法庭，成步堂！请正面回答：{objection}",
        # 宝月茜鉴证兜底
        "forensics_summary_fallback": "已完成对图像证物「{name}」的科学鉴证。",
        "forensics_fact_fallback": "图像证物已提交法庭核验，请结合画面内容确认关键事实。",
        "forensics_ema_line_fallback": "科学地来看！我已经对「{name}」完成了图像鉴证，请看关键区域！",
        # 裁判长兜底
        "judge_reasoning_fallback": "本庭已结合控辩双方陈述与证物完成客观评估。",
        "judge_line_fallback": "本庭已听取控辩双方的陈述与证物。",
        # 业务与系统报错文案
        "err_task_empty": "任务描述不能为空，请输入需要审理的任务内容。",
        "err_session_not_found": "未找到编号为「{thread_id}」的庭审会话。",
        "err_session_not_waiting": "当前庭审会话「{thread_id}」不在等待用户响应状态（当前状态：{status}）。",
        "err_evidence_id_required": "选择「出示证物」时必须指定证物编号。",
        "err_evidence_not_found": "当前庭审中未找到编号为「{evidence_id}」的证物。",
        "err_evidence_text_too_large": "文本证物「{name}」超过 50KB 大小限制（当前 {size} 字节）。",
        "err_evidence_image_missing": "图片证物「{name}」缺少图像编码内容。",
        "err_evidence_image_invalid_base64": "图片证物「{name}」的 Base64 数据格式无效。",
        "err_evidence_image_too_large": "图片证物「{name}」超过 5MB 大小限制（当前 {size} 字节）。",
        "err_evidence_image_mime_unsupported": "图片证物「{name}」的格式「{mime}」不受支持，请上传 PNG/JPEG/WebP/GIF 图片。",
        "err_evidence_prompt_injection": "证物「{name}」疑似包含提示词注入或非法指令内容，已被法庭安全机制拦截。",
        "err_llm_key_missing": "未配置大模型密钥 OPENAI_API_KEY，请在 backend/.env 中填写后重启后端服务。",
        "err_vision_key_missing": "未配置视觉模型密钥，请在 backend/.env 中填写 VISION_API_KEY 或 OPENAI_API_KEY。",
        "err_structured_output_failed": "模型结构化输出解析失败（经过 3 级降级仍无法解析）：{detail}",
        "err_courtroom_engine_error": "法庭推理引擎发生异常：{detail}",
    },
    "ja": {
        "badge_name": "弁護士バッジ",
        "badge_content": "成歩堂龍一の弁護士バッジ。ピカピカに光っている。",
        "court_in_session": "これより開廷します！弁護側は、本件の初期実行計画を述べてください。",
        "phoenix_present_image": "この画像証拠をよく見てください！真実はこの中に映っています！",
        "verdict_not_guilty": "弁護側の主張と証拠は十分と認めます。よって「無罪」を言い渡します！閉廷！",
        "verdict_guilty": "弁護側は検察側の核心的な指摘に答えられませんでした。よって「有罪」を言い渡します！閉廷！",
        "edgeworth_pass_verdict": "検察側に異議がないとのことですので、「無罪」を言い渡します！閉廷！",
        "autopsy_judge_pause": "おや？御剣検事、何か新しい発見があるのですか？",
        "phoenix_opening_fallback": "弁護側は本件「{task_preview}」を受理しました。初期実行計画を提示します！",
        "phoenix_plan_fallback": "1. 要件の明確化：{task}\n2. 制約条件と証拠の確認\n3. 計画の提示",
        "phoenix_rebuttal_fallback": "弁護側が提示した事実と証拠により、計画の妥当性は完全に証明されました！",
        "phoenix_plan_update_prefix": "【弁護側追記計画】",
        "edgeworth_reaction_fallback": "ぐっ……！まさかそんな手があったとは、成歩堂……！",
        "edgeworth_initial_point_fallback": "具体的な前提条件、完了基準、または承認根拠が不足しています。",
        "edgeworth_initial_fallback": "フン、最低限の前提条件すら曖昧なまま、この程度の計画を法廷に出す気か、成歩堂！",
        "edgeworth_press_phoenix_fallback": "今の指摘をもう少し具体的に説明してもらえますか？何が不足しているんです？",
        "edgeworth_press_line_fallback": "フン、弁護側に理解力が欠けているようだな。改めて説明してやろう：{objection}",
        "edgeworth_badge_phoenix_fallback": "見てください、このピカピカに光る弁護士バッジを！ボクが正真正銘の弁護士である証拠です！",
        "edgeworth_badge_snark_fallback": "成歩堂……言葉に詰まるたびにその弁護士バッジを突きつけるのはやめろ！仕様書にも承認書にもならん！",
        "edgeworth_autopsy_point_fallback": "障害時のロールバック手順と波及範囲の検証が不足しています。",
        "edgeworth_autopsy_line_fallback": "フン……たった今届いた『更新された解剖記録』によれば、失敗時のロールバック手順と波及範囲が抜け落ちているぞ！",
        "edgeworth_followup_point_fallback": "具体的な証拠または仕様を明確に提示してください。",
        "edgeworth_followup_line_fallback": "口先だけでは法廷は納得せんぞ、成歩堂！正面から答えろ：{objection}",
        "forensics_summary_fallback": "画像証拠「{name}」の科学的鑑識を完了しました。",
        "forensics_fact_fallback": "画像証拠を法廷の確認用に提出しました。",
        "forensics_ema_line_fallback": "科学的に見て！「{name}」の画像鑑識が完了しました！",
        "judge_reasoning_fallback": "双方の主張と証拠を客観的に審査しました。",
        "judge_line_fallback": "双方の主張と証拠を確認しました。",
        "err_task_empty": "タスク内容が空です。審理するタスクを入力してください。",
        "err_session_not_found": "審理セッション「{thread_id}」が見つかりません。",
        "err_session_not_waiting": "審理セッション「{thread_id}」は現在ユーザー入力待ちではありません（状態：{status}）。",
        "err_evidence_id_required": "「証拠をつきつける」には証拠IDの指定が必要です。",
        "err_evidence_not_found": "審理内に証拠「{evidence_id}」が見つかりません。",
        "err_evidence_text_too_large": "テキスト証拠「{name}」が50KBの上限を超えています（{size} バイト）。",
        "err_evidence_image_missing": "画像証拠「{name}」に画像データが含まれていません。",
        "err_evidence_image_invalid_base64": "画像証拠「{name}」のBase64データが無効です。",
        "err_evidence_image_too_large": "画像証拠「{name}」が5MBの上限を超えています（{size} バイト）。",
        "err_evidence_image_mime_unsupported": "画像証拠「{name}」の形式「{mime}」は非対応です（PNG/JPEG/WebP/GIFのみ対応）。",
        "err_evidence_prompt_injection": "証拠「{name}」にプロンプトインジェクションまたは不正な指示が含まれているため、提出をブロックしました。",
        "err_llm_key_missing": "OPENAI_API_KEY が未設定です。backend/.env に設定して再起動してください。",
        "err_vision_key_missing": "ビジョンモデルのAPIキーが未設定です。VISION_API_KEY または OPENAI_API_KEY を設定してください。",
        "err_structured_output_failed": "構造化出力の解析に失敗しました：{detail}",
        "err_courtroom_engine_error": "法廷エンジンでエラーが発生しました：{detail}",
    },
    "en": {
        "badge_name": "Attorney's Badge",
        "badge_content": "Phoenix Wright's gleaming golden Attorney's Badge.",
        "court_in_session": "Court is now in session! Defense, please present your initial execution plan for this task.",
        "phoenix_present_image": "Take a close look at this photographic evidence—the truth is right there in the frame!",
        "verdict_not_guilty": "The defense has satisfied the court's concerns with solid evidence. I hereby declare this plan NOT GUILTY!",
        "verdict_guilty": "The defense has failed to answer the prosecution's core objections. This court finds the proposal GUILTY! Court is adjourned!",
        "edgeworth_pass_verdict": "Since the prosecution raises no objection, this court declares the plan NOT GUILTY! Court is adjourned!",
        "autopsy_judge_pause": "Hm? Prosecutor Edgeworth, do you have something else to add?",
        "phoenix_opening_fallback": "The defense is ready! Here is our initial plan for: {task_preview}",
        "phoenix_plan_fallback": "1. Clarify requirements for: {task}\n2. Validate constraints and evidence\n3. Present the plan for review",
        "phoenix_rebuttal_fallback": "With these newly presented facts and evidence, our plan is completely solid!",
        "phoenix_plan_update_prefix": "[Defense Update]",
        "edgeworth_reaction_fallback": "Ghh...! I did not expect that, Wright...!",
        "edgeworth_initial_point_fallback": "Missing concrete constraints, acceptance criteria, or authorization.",
        "edgeworth_initial_fallback": "Hmph! You dare bring such an under-specified plan into this courtroom without concrete constraints, Wright?",
        "edgeworth_press_phoenix_fallback": "Could you break down your objection more specifically? What exact details are missing?",
        "edgeworth_press_line_fallback": "Hmph. If the defense needs it spelled out: {objection}",
        "edgeworth_badge_phoenix_fallback": "Feast your eyes on this gleaming Attorney's Badge! It proves I'm a genuine defense attorney!",
        "edgeworth_badge_snark_fallback": "Wright... stop shoving that gleaming badge in my face every time you run out of arguments! It is neither a spec nor authorization!",
        "edgeworth_autopsy_point_fallback": "Missing rollback window and cascade impact verification.",
        "edgeworth_autopsy_line_fallback": "Hmph... According to this 'updated autopsy report,' you completely overlooked the rollback plan and downstream impact!",
        "edgeworth_followup_point_fallback": "Provide concrete evidence or clear technical specifications.",
        "edgeworth_followup_line_fallback": "Empty claims won't sway this court, Wright! Answer the objection directly: {objection}",
        "forensics_summary_fallback": "Completed forensic inspection of '{name}'.",
        "forensics_fact_fallback": "Image evidence submitted for courtroom verification.",
        "forensics_ema_line_fallback": "Scientifically speaking! I've completed the forensic scan of '{name}'!",
        "judge_reasoning_fallback": "Evaluated the defense rebuttal against the prosecution's objection.",
        "judge_line_fallback": "The court has heard both sides and reviewed the evidence.",
        "err_task_empty": "Task must not be empty.",
        "err_session_not_found": "Trial session '{thread_id}' was not found.",
        "err_session_not_waiting": "Trial '{thread_id}' is not waiting for user input (current status: {status}).",
        "err_evidence_id_required": "evidence_id is required when action is 'present'.",
        "err_evidence_not_found": "Evidence '{evidence_id}' was not found in trial '{thread_id}'.",
        "err_evidence_text_too_large": "Evidence '{name}' exceeds the 50KB text limit ({size} bytes).",
        "err_evidence_image_missing": "Image evidence '{name}' must include image_base64.",
        "err_evidence_image_invalid_base64": "Image evidence '{name}' contains invalid base64 data.",
        "err_evidence_image_too_large": "Image evidence '{name}' exceeds the 5MB limit ({size} bytes).",
        "err_evidence_image_mime_unsupported": "Image evidence '{name}' has unsupported MIME type '{mime}'.",
        "err_evidence_prompt_injection": "Evidence '{name}' was blocked because it contains suspected prompt-injection or rule-override instructions.",
        "err_llm_key_missing": "OPENAI_API_KEY is not configured. Please set OPENAI_API_KEY in backend/.env.",
        "err_vision_key_missing": "Vision API key is not configured. Set VISION_API_KEY or OPENAI_API_KEY in backend/.env.",
        "err_structured_output_failed": "Failed to parse structured output after 3 fallback levels: {detail}",
        "err_courtroom_engine_error": "Courtroom engine error: {detail}",
    },
}


def get_language_name(ui_lang: UiLang = DEFAULT_UI_LANG) -> str:
    """获取提示词中使用的目标语言名称。"""
    return LANGUAGE_NAMES.get(ui_lang, LANGUAGE_NAMES[DEFAULT_UI_LANG])


def get_speaker_name(speaker: str, ui_lang: UiLang = DEFAULT_UI_LANG) -> str:
    """获取角色在指定界面语言下的展示名牌。"""
    lang_map = SPEAKER_NAMES.get(ui_lang, SPEAKER_NAMES[DEFAULT_UI_LANG])
    return lang_map.get(speaker, speaker)


def get_text(ui_lang: UiLang, key: str, **kwargs: Any) -> str:
    """按语言与键名获取本地化文案并执行占位符格式化。"""
    lang_table = MESSAGES.get(ui_lang, MESSAGES[DEFAULT_UI_LANG])
    template = lang_table.get(key) or MESSAGES[DEFAULT_UI_LANG][key]
    return template.format(**kwargs) if kwargs else template
