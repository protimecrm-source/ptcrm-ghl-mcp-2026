/**
 * Gemini API client — minimal wrapper around generativelanguage.googleapis.com
 *
 * Uses the REST `generateContent` endpoint with the X-goog-api-key header.
 * Returns the concatenated text from the first candidate.
 */

import axios, { AxiosError } from 'axios';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-flash-latest';

export interface GeminiGenerateTextOptions {
  apiKey: string;
  userMessage: string;
  systemPrompt?: string;
  model?: string;
  maxOutputTokens?: number;
  temperature?: number;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
}

export async function generateText(opts: GeminiGenerateTextOptions): Promise<string> {
  const {
    apiKey,
    userMessage,
    systemPrompt,
    model = DEFAULT_MODEL,
    maxOutputTokens = 8192,
    temperature,
  } = opts;

  if (!apiKey) throw new Error('Gemini API key is required');

  const url = `${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:generateContent`;

  const body: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: userMessage }] }],
    generationConfig: {
      maxOutputTokens,
      ...(temperature !== undefined ? { temperature } : {}),
    },
  };
  if (systemPrompt) {
    body.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  let resp;
  try {
    resp = await axios.post<GeminiResponse>(url, body, {
      headers: {
        'Content-Type': 'application/json',
        'X-goog-api-key': apiKey,
      },
      timeout: 60_000,
    });
  } catch (err) {
    const axErr = err as AxiosError<GeminiResponse>;
    const status = axErr.response?.status;
    const apiMsg = axErr.response?.data?.error?.message;
    throw new Error(
      `Gemini request failed${status ? ` (HTTP ${status})` : ''}: ${apiMsg || axErr.message}`,
    );
  }

  const data = resp.data;
  if (data.error?.message) throw new Error(`Gemini error: ${data.error.message}`);
  if (data.promptFeedback?.blockReason) {
    throw new Error(`Gemini blocked the prompt: ${data.promptFeedback.blockReason}`);
  }

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map(p => p.text ?? '').join('');
  if (!text) throw new Error('Gemini returned an empty response');
  return text;
}
