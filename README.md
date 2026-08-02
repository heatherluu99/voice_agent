# Voice Agent

类似 [Wispr Flow](https://wisprflow.ai) 的 AI 语音助手原型：对着麦克风说话，系统会把语音转成文字，再自动做结构化分析。

## 做了什么

1. **录音**：浏览器录音，实时显示波形，结束后转成 `.wav` 上传到 Supabase Storage
2. **转写**：后端用 Groq 的 Whisper-large-v3 把音频转成文字
3. **功能处理**：转写结果交给 Function Dispatcher，用 Groq LLM 自动：
   - 提取待办事项（todos + 优先级）
   - 做情感分析（正/中/负 + 置信度 + 摘要）
4. **落库**：原始文本、处理后文本、功能结果 JSON 写入 Supabase `recordings` 表
5. **可观测**：PostHog 记产品事件；LangSmith 追踪整条 AI 链路

**一句话：说一段话 → 转成文字 → 自动抽出待办和情绪 → 存起来并在页面上展示。**

## 技术栈

- 前端：Next.js (App Router)、Tailwind CSS、Lucide React
- 数据库 / 存储：Supabase (`@supabase/supabase-js`)
- STT：Groq Cloud API（Whisper-large-v3）
- 功能 LLM：Groq（llama-3.3-70b-versatile）
- 埋点：PostHog（`posthog-js`）
- AI 可观测：LangSmith

## 本地运行

1. 安装依赖：

```bash
npm install
```

2. 复制环境变量并填写：

```bash
cp .env.example .env.local
```

需要配置：`NEXT_PUBLIC_SUPABASE_*`、`SUPABASE_SERVICE_ROLE_KEY`、`GROQ_API_KEY`；PostHog / LangSmith 可选。

3. 在 Supabase SQL Editor 执行 [`supabase/schema.sql`](supabase/schema.sql)，并创建公开 Storage bucket：`recordings`。

4. 启动开发服务器：

```bash
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000) 即可录音试用。
