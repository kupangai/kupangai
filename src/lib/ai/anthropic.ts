import type { AIProvider, ChatMessage, ChatOptions, ProviderConfig } from "./types";

export class AnthropicProvider implements AIProvider {
  constructor(private config: ProviderConfig) {}

  async chat(messages: ChatMessage[], options?: ChatOptions): Promise<string> {
    const url = `${this.config.baseUrl.replace(/\/+$/, "")}/v1/messages`;

    const systemMessages = messages.filter((m) => m.role === "system");
    const nonSystemMessages = messages.filter((m) => m.role !== "system");

    const body: Record<string, unknown> = {
      model: this.config.model,
      max_tokens: options?.maxTokens ?? this.config.maxTokens ?? 8192,
      temperature: options?.temperature ?? this.config.temperature ?? 0.3,
      messages: nonSystemMessages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    };

    if (systemMessages.length > 0) {
      body.system = systemMessages.map((m) => m.content).join("\n\n");
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.config.apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Anthropic API error (${response.status}): ${text}`);
    }

    const data = await response.json();
    if (data.stop_reason === "max_tokens") {
      throw new Error(
        "AI response was cut off (max tokens reached). Try reducing the batch size in Settings, or increasing the max tokens for your model.",
      );
    }
    const textBlocks = data.content?.filter(
      (block: { type: string }) => block.type === "text",
    );
    return textBlocks?.map((b: { text: string }) => b.text).join("") ?? "";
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
