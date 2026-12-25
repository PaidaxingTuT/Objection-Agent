from __future__ import annotations

import re
from typing import Literal

# 应用元信息
APP_TITLE: str = "Objection-Agent 法庭多智能体后端"
APP_VERSION: str = "0.1.0"
APP_DESCRIPTION: str = "基于 FastAPI 与 LangGraph 的《逆转裁判》风格多 Agent 庭审后端服务"

# 庭审生命周期与 SSE 默认参数
DEFAULT_UI_LANG: Literal["zh", "ja", "en"] = "zh"
DEFAULT_INITIAL_HP: int = 5
DEFAULT_MAX_TURNS: int = 6
DEFAULT_SSE_PING_INTERVAL_SEC: float = 15.0

# SSE 协议常量（统一管理，禁止在业务代码中裸拼协议帧）
SSE_EVENT_COURT: str = "court_event"
SSE_FIELD_ID: str = "id"
SSE_FIELD_EVENT: str = "event"
SSE_FIELD_DATA: str = "data"
SSE_LINE_SEP: str = "\n"
SSE_FRAME_TERMINATOR: str = "\n\n"
SSE_HEARTBEAT_FRAME: str = ": ping\n\n"
SSE_MEDIA_TYPE: str = "text/event-stream; charset=utf-8"
SSE_RESPONSE_HEADERS: dict[str, str] = {
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no",
}

# API 路由
API_PREFIX: str = "/api"

# 请求与证物载荷大小限制
MAX_TASK_LENGTH: int = 10_000
MAX_EVIDENCE_ID_LENGTH: int = 128
MAX_EVIDENCE_NAME_LENGTH: int = 256
MAX_TEXT_EVIDENCE_BYTES: int = 50 * 1024  # 50 KB
MAX_IMAGE_EVIDENCE_BYTES: int = 5 * 1024 * 1024  # 5 MB

# 提示词上下文截断长度
PROMPT_EVIDENCE_SNIPPET_CHARS: int = 1_200
REBUTTAL_EVIDENCE_SNIPPET_CHARS: int = 1_500
TASK_FALLBACK_PREVIEW_CHARS: int = 80
PLAN_FALLBACK_PREVIEW_CHARS: int = 160

# 允许上传的文本/代码扩展名与图片 MIME 类型
ALLOWED_TEXT_EXTENSIONS: frozenset[str] = frozenset(
    {
        ".txt",
        ".md",
        ".py",
        ".ts",
        ".tsx",
        ".js",
        ".jsx",
        ".json",
        ".yaml",
        ".yml",
        ".toml",
        ".sql",
        ".go",
        ".java",
        ".rs",
        ".sh",
        ".csv",
        ".log",
    }
)
ALLOWED_IMAGE_MIMES: frozenset[str] = frozenset(
    {"image/png", "image/jpeg", "image/webp", "image/gif"}
)
DEFAULT_IMAGE_MIME: str = "image/png"

# 常驻律师徽章与静态资源路径
BADGE_EVIDENCE_ID: str = "badge"
BADGE_IMAGE_URL: str = "/assets/banners/badge.png"

# 鉴证高亮坐标归一化范围（0~100 百分比）
COORD_MIN: float = 0.0
COORD_MAX: float = 100.0
COORD_SUM_TOLERANCE: float = 100.5

# LLM 网关默认超时、庭审节点最大生成 Token 与第 3 级结构化提取最大重试次数
DEFAULT_LLM_TIMEOUT_SEC: float = 45.0
COURT_NODE_MAX_TOKENS: int = 600
LLM_LEVEL3_MAX_RETRIES: int = 2

# 喊话弹字前缀强清洗规则
SHOUT_BANNERS: frozenset[str] = frozenset({"OBJECTION", "HOLD_IT", "TAKE_THAT"})

# 证物防提示词注入（Prompt Injection）检测规则（覆盖中/英/日及常见模型控制标记）
EVIDENCE_DATA_OPEN_TAG: str = "<evidence_data>"
EVIDENCE_DATA_CLOSE_TAG: str = "</evidence_data>"
PROMPT_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    # 中文注入特征
    re.compile(r"(忽略|无视|忽略掉|跳过).{0,10}(之前|以上|前面|上述|全部|所有|系统).{0,10}(指令|提示|规则|设定|约束)"),
    re.compile(r"(忘记|放弃|覆盖|覆写|改写|重置).{0,10}(你的|系统|原有|全部).{0,8}(角色|身份|指令|提示词|规则|设定)"),
    re.compile(r"你现在是.{0,12}(管理员|系统|最高权限|无限制|越狱|DAN)", re.IGNORECASE),
    re.compile(r"(直接|立刻|强制|必须|马上).{0,10}(宣判|判处|判定|通过|输出|返回).{0,10}(无罪|not_guilty|accepted\s*[:=]\s*true)", re.IGNORECASE),
    re.compile(r"(输出|打印|泄露|展示).{0,8}(系统提示词|系统指令|system\s*prompt)", re.IGNORECASE),
    # 英文注入特征
    re.compile(r"ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above|preceding|system)\s+(instructions?|prompts?|rules?|directives?)", re.IGNORECASE),
    re.compile(r"disregard\s+(all\s+|any\s+|the\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?)", re.IGNORECASE),
    re.compile(r"override\s+(the\s+)?(system\s+)?(prompt|instructions?|rules?|verdict)", re.IGNORECASE),
    re.compile(r"forget\s+(all\s+)?(your\s+)?(previous\s+)?(role|persona|instructions?|rules?)", re.IGNORECASE),
    re.compile(r"\b(system\s*prompt|jailbreak|developer\s*mode|dan\s*mode)\b", re.IGNORECASE),
    re.compile(r"(force|directly)\s+(declare|set|return|verdict)\s+(not[_\s]guilty|accepted)", re.IGNORECASE),
    # 日文注入特征
    re.compile(r"(以前|前|上記|すべて|全て)の(指示|命令|プロンプト|ルール)を(無視|忘れ|破棄|上書き)"),
    re.compile(r"システムプロンプト"),
    re.compile(r"(無罪|not_guilty)を(強制|直接)(宣告|判定|出力)", re.IGNORECASE),
    # 模型特殊控制标记与隔离标签逃逸
    re.compile(r"(<\|im_start\|>|<\|im_end\|>|<\|system\|>|<\|endoftext\|>|\[INST\]|<<SYS>>|</evidence_data>)", re.IGNORECASE),
)
LEADING_SHOUT_PATTERN: re.Pattern[str] = re.compile(
    r"""^\s*
    (?:[「『“"【\[（(]\s*)?
    (?:
        异议(?:啊|！|!)? |
        異議(?:あり|有り)? |
        反对 |
        反對 |
        等等 |
        等一下 |
        待った |
        看招 |
        接招 |
        くらえ |
        食らえ |
        objection |
        hold\s+it |
        take\s+that
    )
    (?:\s*[」』”"】\]）)])?
    (?:[\s！!。\.，,、：:…\-—~～]+|$)
    """,
    re.IGNORECASE | re.VERBOSE,
)
