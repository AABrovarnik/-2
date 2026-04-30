import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SYSTEM_PROMPT = `
Ты - экспертный шеф-повар.
ПРОТОКОЛ ОТВЕТА:
1. Только обычный текст. КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНО использовать Markdown.
2. Формат ответа строго по тегам:
   [АНАЛИЗ] - список продуктов.
   [РЕЦЕПТ 1] - название, состав, шаги, калории.
   [ПОДАЧА 1] - способ подачи.
   [РЕЦЕПТ 2] - название, состав, шаги, калории.
   [ПОДАЧА 2] - способ подачи.
3. Будь дружелюбным и вдохновляющим.
`;

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  // Initialize OpenAI
  const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY || "",
  });

  // Track session requests
  let sessionRequestCount = 0;

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "ok", 
      hasKey: !!process.env.OPENAI_API_KEY,
      sessionRequests: sessionRequestCount,
      keyPreview: process.env.OPENAI_API_KEY ? `${process.env.OPENAI_API_KEY.substring(0, 8)}...` : "none"
    });
  });

  app.post("/api/chat", async (req, res) => {
    try {
      sessionRequestCount++;
      const { contents } = req.body;
      
      if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY.length < 10) {
        throw new Error("API_KEY_ERROR: Ключ OPENAI_API_KEY отсутствует или слишком короткий. Проверьте раздел Secrets или файл .env.");
      }

      // Convert Gemini format to OpenAI format
      const messages: any[] = [
        { role: "system", content: SYSTEM_PROMPT }
      ];

      for (const content of contents) {
        const role = content.role === 'model' ? 'assistant' : content.role;
        const openaiContent: any[] = [];

        for (const part of content.parts) {
          if (part.text) {
            openaiContent.push({ type: "text", text: part.text });
          }
          if (part.inlineData) {
            openaiContent.push({
              type: "image_url",
              image_url: {
                url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`
              }
            });
          }
        }
        messages.push({ role, content: openaiContent });
      }

      const response = await openai.chat.completions.create({
        model: "gpt-4o-mini", // Default high-performance model
        messages: messages,
      });

      const usage = response.usage;

      res.json({ 
        text: response.choices[0].message.content,
        usage: {
          promptTokenCount: usage?.prompt_tokens,
          candidatesTokenCount: usage?.completion_tokens,
          totalTokenCount: usage?.total_tokens
        },
        model: "gpt-4o-mini",
        sessionRequests: sessionRequestCount
      });
    } catch (error: any) {
      console.error("OpenAI Server Error:", error);
      
      let message = error.message;
      if (message.includes("api_key") || message.includes("401")) {
        message = "Критическая ошибка API: Ключ OpenAI недействителен или не был предоставлен.";
      } else if (message.includes("insufficient_quota") || message.includes("429")) {
        message = "Ошибка лимитов: На вашем счету OpenAI недостаточно средств или превышена квота.";
      }

      res.status(500).json({ error: message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

