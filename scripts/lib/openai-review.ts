import { OPENAI_MODEL, OPENAI_API_URL } from "./config";

let warnedMissingKey = false;

/**
 * Asks an LLM to reconsider a single low-confidence ASR word using its
 * sentence as context. Scoped narrowly (one word, not a full rewrite) to
 * minimize the risk of the model "fixing" text that was already correct.
 * Returns null whenever it can't help (no key, network/API error, or the
 * model itself isn't confident) - callers should just keep the original word.
 */
export async function suggestWordCorrection(
  sentenceText: string,
  flaggedWord: string,
): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    if (!warnedMissingKey) {
      console.warn(
        "[refine] OPENAI_API_KEY não definida - pulando revisão por IA (só a camada local com o modelo medium roda).",
      );
      warnedMissingKey = true;
    }
    return null;
  }

  try {
    const response = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Você revisa transcrições de fala em português brasileiro feitas por um modelo de reconhecimento de voz (ASR). " +
              'Dada uma frase e uma palavra marcada como incerta pelo ASR, responda em JSON no formato {"correction": string | null}: ' +
              "coloque a palavra corrigida se tiver certeza razoável, pelo contexto da frase, de qual era a palavra correta; " +
              "coloque null caso contrário. Corrija só essa palavra, não reescreva a frase, não mude pontuação.",
          },
          {
            role: "user",
            content: `Frase: "${sentenceText}"\nPalavra incerta: "${flaggedWord}"`,
          },
        ],
      }),
    });

    if (!response.ok) {
      console.warn(
        `[refine] OpenAI respondeu ${response.status} - mantendo palavra original.`,
      );
      return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;

    const parsed = JSON.parse(content);
    const correction = parsed?.correction;
    return typeof correction === "string" && correction.trim() !== ""
      ? correction.trim()
      : null;
  } catch (err) {
    console.warn(
      `[refine] Falha ao chamar a API da OpenAI: ${(err as Error).message}`,
    );
    return null;
  }
}
