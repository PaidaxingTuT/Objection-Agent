# Objection-Agent

Objection-Agent 是一个《逆转裁判》风格的 **多 Agent 对抗式审查（Adversarial Review）+ Human-in-the-Loop** Web 应用。它把「AI 提出方案 → 审查质疑 → 人工反驳 → 裁决」的流程包装成一场法庭庭审：成步堂龙一负责提出并辩护方案，御剑怜侍担任拦截器挑出模糊需求、逻辑漏洞与高危操作，宝月茜对图片证物做视觉鉴证，裁判长综合交锋结果作出裁决。

项目采用前后端分离架构：后端基于 FastAPI + LangGraph 编排多 Agent 状态机，并通过 SSE 向前端推送演出事件；前端基于 React + TypeScript 还原 NDS 像素法庭舞台与交互体验。

## 功能特性

- **多 Agent 法庭状态机**：LangGraph 状态图串联开庭、成步堂提案、御剑拦截、人工介入、图片鉴证与裁判长裁决，支持多轮交锋与血量扣减。
- **流式台词** 当上游模型支持流式输出时，SSE 通过 `court_preview` 提前展示当前节点的首句对白。正式事件 `court_event` 通过校验后才会更新血量、开放操作或结案，断线后可按序号补发。
- **宣判即结案** 有罪和无罪均以裁判长的判决结束。玩家可以直接再开一庭，应用不会实际执行委托任务。
- **三语独立配置**：界面/台词语言、弹字图片语言与角色语音语言分别支持简体中文、日本語、English，并可一键联动。
- **证物袋与图片鉴证**：支持文本、文本/代码文件与图片证物；图片证物由视觉模型提取信息并输出高亮区域与指认坐标，前端展示特写与小手指指认演出。
- **BYOK 模型接入**：兼容任意 OpenAI 格式网关（OpenAI、DeepSeek、Qwen、Ollama 等），支持为主模型与视觉模型分别配置密钥与地址。
- **像素法庭舞台**：按 256×192 比例分层拼装背景、角色动态立绘、前景桌台与 UI 演出层，包含横向镜头平移、打字机对话框、全屏喊话大字、血条与证物特写。
- **素材同步与零素材兜底**：前端开发/构建前自动从 `src/` 同步素材；素材缺失时音频与画面可降级运行。

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 后端 | Python 3.12+、FastAPI、Uvicorn、LangGraph、Pydantic v2、OpenAI Async SDK |
| 前端 | Vite、React 19、TypeScript、Tailwind CSS 4、Howler.js |
| 包管理 | 后端 `uv`，前端 `npm` |
| 测试 | pytest、pytest-asyncio、httpx |

## 项目结构

```text
.
├── backend/                  # FastAPI + LangGraph 后端服务
│   ├── app/
│   │   ├── api/              # REST 与 SSE 路由
│   │   ├── graph/            # 庭审状态图与各 Agent 节点
│   │   ├── llm/              # 模型网关、结构化输出与台词清洗
│   │   ├── prompts/          # 角色 Prompt 与多语言约束
│   │   ├── schemas/          # API、事件与 Agent 输出模型
│   │   ├── session/          # 内存会话与事件缓冲
│   │   └── tools/            # 证物校验等工具
│   ├── tests/                # 单元测试与接口测试
│   ├── .env.example          # 环境变量模板
│   └── pyproject.toml
├── frontend/                 # React 法庭舞台前端
│   ├── scripts/              # 素材同步脚本
│   ├── src/
│   │   ├── components/       # 舞台、对话框、证物袋等组件
│   │   ├── engine/           # SSE 客户端、演出队列、音频与素材映射
│   │   ├── hooks/            # 庭审会话状态整合
│   │   ├── i18n/             # 三语界面文案
│   │   └── styles/           # 像素舞台与演出动画样式
│   ├── package.json
│   └── vite.config.ts
├── src/                      # 法庭素材（背景、立绘、音频、UI、字体等）
├── pyproject.toml            # 仓库根目录 Python 配置
└── uv.lock
```

## 快速开始

### 1. 启动后端

前置要求：Python 3.12+ 与 [uv](https://docs.astral.sh/uv/)。

```bash
cd backend
cp .env.example .env
# 编辑 .env，填入 OPENAI_API_KEY 等模型配置
uv sync
uv run uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

后端默认监听 `http://127.0.0.1:8000`，健康检查接口为 `GET /api/health`，接口文档可查看 `http://127.0.0.1:8000/docs`。

### 2. 启动前端

前置要求：Node.js 18+ 与 npm。

```bash
cd frontend
npm install
npm run dev
```

开发服务器默认监听 `http://127.0.0.1:5173`，并将 `/api` 代理至 `http://127.0.0.1:8000`。`npm run dev` 与 `npm run build` 会自动执行 `sync-assets`，将根目录 `src/` 下的法庭素材复制到 `frontend/public/assets/`。

生产构建：

```bash
cd frontend
npm run build
```

## 环境变量

后端通过 `backend/.env` 读取配置，模板见 `backend/.env.example`：

| 变量 | 说明 | 默认值 |
| --- | --- | --- |
| `OPENAI_API_KEY` | 主模型 API Key（必填） | 空 |
| `OPENAI_BASE_URL` | OpenAI 兼容网关地址 | `https://api.openai.com/v1` |
| `MODEL_NAME` | 主模型名称 | `gpt-4o-mini` |
| `VISION_API_KEY` | 视觉模型 API Key，留空时复用主模型配置 | 空 |
| `VISION_BASE_URL` | 视觉模型网关地址，留空时复用主模型配置 | 空 |
| `VISION_MODEL_NAME` | 视觉模型名称，留空时复用主模型配置 | 空 |
| `CORS_ORIGINS` | 允许的跨域来源，逗号分隔，`*` 表示全部 | `*` |

## API 概览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 服务健康检查与模型配置状态 |
| `POST` | `/api/trial/start` | 提交任务与初始证物，创建庭审会话并返回 `thread_id` |
| `GET` | `/api/trial/{thread_id}/stream` | 订阅庭审 SSE 事件流，支持 `after_seq` 断线补发 |
| `POST` | `/api/trial/{thread_id}/respond` | 提交反驳、威慑、出示证物或新增证物 |

## 测试

```bash
cd backend
uv sync
uv run pytest
```

## 法庭素材

`src/` 目录集中存放法庭舞台使用的背景、角色立绘、BGM/SFX、三语喊话图片与语音、UI 演出组件及 Zpix 像素字体。

## 开源协议

本项目的原创代码和文档采用 [MIT 许可证](LICENSE)。

第三方依赖及图片、音频、字体等素材适用各自的许可条款。`src/portable-objection/` 保留其[原始 MIT 许可证](src/portable-objection/LICENSE)。
