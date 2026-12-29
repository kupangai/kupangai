import type { AIProvider, ProviderConfig } from "./types";
import { OpenAICompatProvider } from "./openai-compat";
import { AnthropicProvider } from "./anthropic";
import { GeminiProvider } from "./gemini";
import { hasOrigin } from "~/lib/permissions";
import { tr } from "~/lib/i18n/background";

/**
 * Without host access, the browser applies CORS: the answer is only readable if the
 * server allows the extension's origin, and otherwise fetch just throws a TypeError.
 */
export function createProvider(config: ProviderConfig): AIProvider {
  const provider = createClient(config);
  const noAccess = () => tr("error.noProviderAccess");
  return {
    async chat(messages, options) {
      try {
        return await provider.chat(messages, options);
      } catch (e) {
        if (e instanceof TypeError && !(await hasOrigin(config.baseUrl))) throw new Error(await noAccess());
        throw e;
      }
    },
    async testConnection() {
      const result = await provider.testConnection();
      if (result.ok || (await hasOrigin(config.baseUrl))) return result;
      return { ok: false, message: await noAccess() };
    },
  };
}

function createClient(config: ProviderConfig): AIProvider {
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
