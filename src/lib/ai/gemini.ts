import type { AIProvider, ChatMessage, ChatOptions, ProviderConfig } from "./types";

interface GeminiContent {
  role: "user" | "model";
  parts: { text: string }[];
}

export class GeminiProvider implements AIProvider {
  constructor(private config: ProviderConfig) {}

  async chat(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const baseUrl = this.config.baseUrl.replace(/\/+$/, "");
    const url = `${baseUrl}/v1beta/models/${this.config.model}:generateContent?key=${this.config.apiKey}`;

    const systemMessages = messages.filter((m) => m.role === "system");
    const nonSystemMessages = messages.filter((m) => m.role !== "system");

    const contents: GeminiContent[] = nonSystemMessages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        maxOutputTokens: options?.maxTokens ?? this.config.maxTokens ?? 8192,
        temperature: options?.temperature ?? this.config.temperature ?? 0.3,
      },
    };

    if (systemMessages.length > 0) {
      body.systemInstruction = {
        parts: [{ text: systemMessages.map((m) => m.content).join("\n\n") }],
      };
    }

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${text}`);
    }

    const data = await response.json();
    const candidate = data.candidates?.[0];
    if (candidate?.finishReason === "MAX_TOKENS") {
      throw new Error(
        "AI response was cut off (max tokens reached). Try reducing the batch size in Settings, or increasing the max tokens for your model.",
      );
    }
    return (
      candidate?.content?.parts
        ?.map((p: { text: string }) => p.text)
        .join("") ?? ""
    );
  }

  async testConnection(): Promise<{ ok: boolean; message: string }> {
    try {
      const result = await this.chat([
        { role: "user", content: "Reply with the word OK." },
      ], { maxTokens: 10 });
      return { ok: true, message: `Connected. Response: "${result.trim()}"` };
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : "Connection failed",
      };
    }
  }
}
