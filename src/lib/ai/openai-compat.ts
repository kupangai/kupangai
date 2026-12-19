import type { AIProvider, ChatMessage, ChatOptions, ProviderConfig } from "./types";

export class OpenAICompatProvider implements AIProvider {
  constructor(private config: ProviderConfig) {}

  async chat(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const url = `${this.config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (this.config.apiKey) {
      headers["Authorization"] = `Bearer ${this.config.apiKey}`;
    }

    const body = {
      model: this.config.model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      max_tokens: options?.maxTokens ?? this.config.maxTokens ?? 8192,
      temperature: options?.temperature ?? this.config.temperature ?? 0.3,
    };

    const response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`OpenAI-compatible API error (${response.status}): ${text}`);
    }

    const data = await response.json();
    const choice = data.choices?.[0];
    if (choice?.finish_reason === "length") {
      throw new Error(
        "AI response was cut off (max tokens reached). Try reducing the batch size in Settings, or increasing the max tokens for your model.",
      );
    }
    return choice?.message?.content ?? "";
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
