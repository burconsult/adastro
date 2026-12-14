import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GatewayTextProvider } from '../lib/providers/gateway.js';
import { OpenAiAudioProvider, OpenAiTextProvider } from '../lib/providers/openai.js';
import { GeminiTextProvider } from '../lib/providers/gemini.js';
import { getApiTimeoutMs } from '../lib/config.js';

const mocks = vi.hoisted(() => ({
  responses: vi.fn(),
  speech: vi.fn(),
  getGenerativeModel: vi.fn(),
  generateContent: vi.fn()
}));

vi.mock('@/lib/env.js', () => ({ getEnv: () => 'test' }));
vi.mock('openai', () => ({
  default: class {
    responses = { create: mocks.responses };
    audio = { speech: { create: mocks.speech } };
  }
}));
vi.mock('@google/generative-ai', async (importOriginal) => ({
  ...await importOriginal<typeof import('@google/generative-ai')>(),
  GoogleGenerativeAI: class {
    getGenerativeModel = mocks.getGenerativeModel;
  }
}));

describe('AI provider requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    { name: 'OpenAI', Provider: OpenAiTextProvider },
    { name: 'Gateway', Provider: GatewayTextProvider }
  ])('sends Responses API image inputs and JSON mode through $name', async ({ Provider }) => {
    mocks.responses.mockResolvedValueOnce({ output_text: '{}' });
    await new Provider().generateText({
      prompt: 'Describe in JSON',
      responseFormat: 'json_object',
      images: [{ url: 'https://example.com/photo.jpg' }]
    });

    expect(mocks.responses).toHaveBeenCalledWith(expect.objectContaining({
      text: { format: { type: 'json_object' } },
      input: [{
        role: 'user',
        content: [
          { type: 'input_text', text: 'Describe in JSON' },
          { type: 'input_image', detail: 'auto', image_url: 'https://example.com/photo.jpg' }
        ]
      }]
    }));
  });

  it('requests MP3 narration using the speech API response format', async () => {
    mocks.speech.mockResolvedValueOnce({ arrayBuffer: async () => new ArrayBuffer(3) });
    const audio = await new OpenAiAudioProvider().generateAudio({ text: 'Read this.' });

    expect(mocks.speech).toHaveBeenCalledWith(expect.objectContaining({ input: 'Read this.', response_format: 'mp3' }));
    expect(audio.mimeType).toBe('audio/mpeg');
    expect(audio.data.byteLength).toBe(3);
  });

  it('passes the API timeout and version to the Gemini model', async () => {
    mocks.getGenerativeModel.mockReturnValueOnce({ generateContent: mocks.generateContent });
    mocks.generateContent.mockResolvedValueOnce({ response: { text: () => 'OK' } });
    await new GeminiTextProvider().generateText({ prompt: 'Summarize' });

    expect(mocks.getGenerativeModel).toHaveBeenCalledWith(
      expect.objectContaining({ model: expect.any(String) }),
      { apiVersion: 'v1beta', timeout: getApiTimeoutMs() }
    );
    expect(mocks.generateContent).toHaveBeenCalledWith(expect.objectContaining({
      safetySettings: expect.arrayContaining([
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_LOW_AND_ABOVE' }
      ])
    }));
  });
});
