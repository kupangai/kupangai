import type { AIProvider, ProviderConfig } from "./types";
import { OpenAICompatProvider } from "./openai-compat";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider } from "./gemini";

export function createProvider(config: ProviderConfig): AIProvider {
  switch (config.type) {
    case "openai-compatible":
      return new OpenAICompatProvider(config);
    case "anthropic":
      return new AnthropicProvider(config);
    case "gemini":
      return new GeminiProvider(config);
    default:
      throw new Error(`Unknown provider type: ${(config as ProviderConfig).type}`);
  }
}
