# Objection-Agent（异议！法庭多智能体）

> **把 AI 任务的「需求澄清、漏洞审查与高危拦截」搬进《逆转裁判》像素法庭！**
> 玩家扮演辩护律师 **成步堂 龙一**，在法庭上直面严格拦截的检察官 **御剑 怜侍** 与 **裁判长**，通过反驳、威慑追问与呈堂证物完成对抗式质证。

---

## 核心玩法

1. **提出任务，即刻开庭**：在整屏法庭全景起始页输入任意开发、运维或方案任务（可选预置文本/代码/图片证物），点击「开庭！」立即隐藏输入框切入法庭。
2. **严格拦截，拍桌「异议！」**：成步堂先自信陈述初步方案；检察官御剑怜侍对 **需求模糊 (`ambiguous`)**、**逻辑漏洞 (`logic_flaw`)** 与 **高危风险 (`high_risk`)** 严格拍桌拦截，庭审挂起等待玩家回应。
3. **玩家扮演成步堂，控辩交替交锋**：
   - **呈堂反驳**：直接输入澄清说明、约束条件或技术规格反驳检方；
   - **等等！（`HOLD_IT`）**：不扣血、不占回合，追问御剑将质疑拆解为具体可操作清单；
   - **法庭记录（证物袋）**：随时粘贴文本、上传代码文件（≤ 50KB）或上传图片截图（≤ 5MB）呈堂出示；常驻「律师徽章」彩蛋等你触发！
4. **信用度与宣判**：初始 **5 点信用度**，强词夺理会被裁判长扣血；高危或复杂任务在首轮回应后还可能由 Agent 语义自然触发「更新的尸检报告」二段反转（单场最多 1 次）。最终由裁判长敲槌宣判 **「无罪！」** 或 **「有罪！」**。

---

## 核心特性

- **原汁原味 NDS 像素法庭实机演出**
  - 5 层像素舞台拼装（背景 → `-talk.gif`/`-idle.gif` 角色立绘 → 前景桌台遮挡下半身 → 弹字/木槌/证物特写与闪屏层 → `Zpix` 像素对话框），严格 `image-rendering: pixelated`。
  - 辩护席与检察席切换采用仿原作 **380ms 横向平移推拉镜头**，切往裁判席与全景采用经典瞬切。
  - **喊话大字先行、小字分离**：全屏弹字与语音独立播放完毕后再显示正文，后端正则清洗 + 前端防御双重杜绝重复前缀。
  - 零素材降级兜底：图片失败自动降级为角色主题卡片，音频失败自动切换 Web Audio API 合成音效。
- **丝滑低延迟交互体验**
  - **开庭流水线并行**：开庭先即刻下发裁判长固定开庭词与木槌动画，前端播放期间后端并行推理首回合方案与检方审查。
  - **挂起静默预取（Speculative Prefetch）**：进入等待用户状态时，后端自动在后台静默并发预取「等等！」与「律师徽章」回复，点击时近 0 等待秒出；提交反驳或结案时自动取消清理。
  - **0 延迟两段式过场 + 慢速打字机节奏**：点击「反驳 / 等等 / 出示证物」瞬间触发大字、语音与成步堂台词，搭配自然放慢的打字机节奏平滑掩盖 AI 推理耗时。
  - **Structured Outputs 能力缓存与超时保护**：按 `(base_url, model)` 缓存 `json_schema`/`json_object` 支持状态避免重复 400 往返，并配置显式超时防挂起。
- **「法庭记录」证物袋与视觉指证**
  - 支持开庭前预置及庭审中动态新增文本、代码（≤ 50KB）与图片（≤ 5MB）证物。
  - 图片证物由 Vision 模型提取文字、事实结论与归一化坐标，前端弹出证物特写窗并用 `pointer.png` 小手指精准指认关键区域（坐标越界时自动优雅居中降级）。
  - **双层防提示词注入防护**：前后端同步拦截中/英/日常见提示词注入特征与控制标记，后端提示词使用 `<evidence_data>...</evidence_data>` 严格隔离不可信证物数据。
- **双行语言自由搭配**
  - **界面与台词**（简体中文 / 日本語 / English）与 **角色配音（同步绑定喊话弹字）**（简体中文 / 日本語 / English）各自独立切换，支持如「中文界面 + 日语配音与弹字」等经典组合。
- **纯 BYOK 轻量架构**
  - 零数据库、零 Redis，纯内存会话管理；兼容 OpenAI、DeepSeek、Qwen、Ollama 及任意 OpenAI 格式兼容接口。

---

## 系统架构

```mermaid
flowchart LR
    subgraph Frontend["前端 (Vite + React + TS + Tailwind + Howler)"]
        UI["StartScreen / CourtroomStage / DialogueBox<br/>ActionBar / EvidenceBagModal / TrialEndBar"]
        EQ["EventQueue 演出队列控制器"]
        AM["AudioManager (Howler + Web Audio 兜底)"]
        GD["evidenceGuard 前置防注入校验"]
    end

    subgraph Backend["后端 (FastAPI + LangGraph + AsyncOpenAI)"]
        API["REST + SSE API<br/>/health · /start · /stream · /respond"]
        SM["ThreadSessionManager + PrefetchStore<br/>单调序号 · 断线补发 · 静默预取 · 15s 心跳"]
        LG["LangGraph StateGraph<br/>open_court · phoenix · edgeworth · human_gate · forensics · judge"]
        GW["LLMGateway<br/>能力缓存 · 3 级结构化降级 · Vision · 显式超时"]
        SEC["evidence_utils + &lt;evidence_data&gt; 隔离"]
    end

    UI <-->|REST / SSE| API
    UI --> GD
    API --> EQ
    EQ --> UI
    EQ --> AM
    API <--> SM
    SM <--> LG
    LG <--> GW
    API --> SEC
```

---

## 技术栈

| 层级 | 技术选型 |
| :--- | :--- |
| **前端** | React 19 · TypeScript · Vite · Tailwind CSS · Howler.js · Lucide Icons |
| **后端** | Python 3.12+（推荐 3.14）· `uv` · FastAPI · Uvicorn · LangGraph (`MemorySaver` + `interrupt()`) · `openai` (`AsyncOpenAI`) · Pydantic v2 |
| **通信协议** | REST + 长连接 SSE（`court_event` 单调递增序号、`after_seq` 断线重连补发、15s `: ping` 心跳保活） |
| **测试** | `pytest` + `pytest-asyncio` + `httpx`（后端 47 项单测）· `tsc --noEmit && vite build`（前端严格类型检查） |

---

## 项目结构

```text
Objection-Agent/
├── backend/
│   ├── pyproject.toml              # uv 项目配置与依赖声明
│   ├── .python-version             # 锁定 Python 3.14
│   ├── .env.example                # BYOK 环境变量模板
│   ├── app/
│   │   ├── main.py                 # FastAPI 应用入口与 CORS 配置
│   │   ├── config.py               # Pydantic Settings 环境变量读取
│   │   ├── constants.py            # 全局常量、SSE 协议常量与防注入规则
│   │   ├── i18n.py                 # 中/日/英三语固定台词、兜底文案与报错
│   │   ├── api/trial.py            # /api/health 与 /api/trial/* 路由
│   │   ├── session/
│   │   │   ├── manager.py          # 内存会话总线与 SSE 事件推流
│   │   │   └── prefetch.py         # 挂起期间后台静默预取缓存
│   │   ├── llm/
│   │   │   ├── gateway.py          # AsyncOpenAI 网关（能力缓存 + 3 级降级 + Vision）
│   │   │   └── sanitizer.py        # 喊话大字前缀强清洗器
│   │   ├── prompts/courtroom.py    # 角色人设、逻辑分句与数据隔离中文提示词
│   │   ├── graph/
│   │   │   ├── state.py            # CourtState 状态定义
│   │   │   ├── builder.py          # LangGraph StateGraph 编排与 interrupt 路由
│   │   │   └── nodes/              # phoenix / edgeworth / forensics / judge
│   │   ├── schemas/                # REST / SSE / LLM Structured Output 模型
│   │   └── tools/evidence_utils.py # 证物大小/格式/防注入校验与徽章注入
│   └── tests/                      # 状态机、SSE、预取、安全、清洗、多语言测试
├── frontend/
│   ├── package.json
│   ├── vite.config.ts              # /api 反向代理（SSE 无缓冲配置）
│   ├── scripts/sync-assets.mjs     # 自动同步根目录 src/ 素材至 public/assets/
│   └── src/
│       ├── components/             # CourtroomStage / DialogueBox / ActionBar / EvidenceBagModal 等
│       ├── engine/                 # apiClient / eventQueue / audioManager / assetMap
│       ├── hooks/useTrialSession.ts# 庭审会话与 SSE 状态管理
│       ├── i18n/                   # zh / ja / en 三语字典与双行语言设置
│       ├── utils/evidenceGuard.ts  # 前端证物防提示词注入校验
│       └── config/constants.ts     # 演出节奏、上传限制与协议常量
├── src/                            # 原始美术、音频与 Zpix 像素字体素材库
└── docs/                           # 需求、架构、API 与演出设计文档
```

---

## 快速启动

### 环境要求

- **Python** `3.12+`（推荐 `3.14`）与 **[uv](https://docs.astral.sh/uv/)**
- **Node.js** `20+` 与 `npm`
- 一个可用的 **OpenAI 兼容 API Key**（如 OpenAI / DeepSeek / Qwen / Ollama）

### 1. 启动后端（`backend/`）

**Windows PowerShell：**
```powershell
cd backend
copy .env.example .env
# 编辑 backend/.env，填入你的 OPENAI_API_KEY、OPENAI_BASE_URL 与 MODEL_NAME
uv sync
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

**macOS / Linux：**
```bash
cd backend
cp .env.example .env
# 编辑 backend/.env，填入你的 OPENAI_API_KEY、OPENAI_BASE_URL 与 MODEL_NAME
uv sync
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. 启动前端（`frontend/`）

新开一个终端窗口：
```bash
cd frontend
npm install
npm run dev
```

> `npm run dev` 与 `npm run build` 会自动触发 `sync-assets`，将根目录 `src/` 下的背景、立绘、弹字、语音、音效与 `zpix.ttf` 字体同步至 `frontend/public/assets/`。

浏览器访问 Vite 输出地址（默认 `http://localhost:5173`）即可开庭！

---

## 环境变量说明（`backend/.env`）

| 变量名 | 必填 | 默认值 | 说明 |
| :--- | :---: | :--- | :--- |
| `OPENAI_API_KEY` | 是 | — | OpenAI 兼容接口密钥 |
| `OPENAI_BASE_URL` | 否 | `https://api.openai.com/v1` | 接口地址（支持 DeepSeek、Qwen、Ollama 等） |
| `MODEL_NAME` | 否 | `gpt-4o-mini` | 主庭审推理模型名称 |
| `VISION_API_KEY` | 否 | 复用主密钥 | 图片证物视觉分析独立密钥 |
| `VISION_BASE_URL` | 否 | 复用主地址 | 图片证物视觉分析独立接口地址 |
| `VISION_MODEL_NAME` | 否 | 复用主模型 | 图片证物视觉分析独立模型名称 |
| `LLM_TIMEOUT_SECONDS` | 否 | `45.0` | 单次模型请求超时时间（秒） |
| `CORS_ORIGINS` | 否 | `*` | 允许跨域来源（多个用英文逗号分隔） |

---

## API 概览

| 方法与路径 | 说明 |
| :--- | :--- |
| `GET /api/health` | 健康检查与模型配置状态探测 |
| `POST /api/trial/start` | 发起新庭审（自动注入常驻律师徽章，返回 `thread_id`、`hp` 与证物列表） |
| `GET /api/trial/{thread_id}/stream?after_seq=0` | 建立长连接 SSE 流，按序推送 `court_event` 演出帧（支持断线续传与 15s 心跳） |
| `POST /api/trial/{thread_id}/respond` | 提交用户操作（`rebut` / `hold_it` / `present`，支持附带 `new_evidence` 动态新增证物） |

---

## 测试与构建验证

```bash
# 后端全量单元测试（47 项，无需真实 API Key）
cd backend
uv run pytest -v

# 前端素材同步 + TypeScript 类型检查 + 生产构建
cd frontend
npm run build
```

---

## 素材说明与开源协议

- 根目录 `src/` 包含用于本地演示与还原《逆转裁判》视觉/听觉风格的像素立绘、背景、弹字、音效及 `Zpix` 像素字体，仅作学习与非商业技术展示用途；相关角色与原作版权归 Capcom 所有。
- 本项目代码采用 [MIT License](LICENSE) 开源协议。
