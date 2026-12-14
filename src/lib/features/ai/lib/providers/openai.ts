import OpenAI from 'openai';
import { getEnv } from '../../../../env.js';
import {
  DEFAULT_AUDIO_MODELS,
  DEFAULT_IMAGE_MODELS,
  DEFAULT_TEXT_MODELS,
  getApiTimeoutMs
} from '../config.js';
import type {
  AiAudioProvider,
  AiImageProvider,
  AiProviderId,
  AiTextProvider,
  GenerateAudioOptions,
  GenerateAudioResponse,
  GenerateImageOptions,
  GenerateImageResponse,
  GenerateTextOptions,
  GenerateTextResponse
} from '../types.js';

const providerKey: AiProviderId = 'openai';

let client: OpenAI | null = null;

function getClient(): OpenAI {
  const apiKey = getEnv('OPENAI_API_KEY');
  if (!apiKey) {
    throw new Error('OpenAI provider is not configured. Set OPENAI_API_KEY.');
  }

  if (!client) {
    client = new OpenAI({
      apiKey,
      timeout: getApiTimeoutMs(),
      dangerouslyAllowBrowser: false
    });
  }

  return client;
}

const isObject = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null
);

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) return error.message;
  if (isObject(error) && typeof error.message === 'string') return error.message;
  return String(error);
};

const shouldRetryWithoutResponseFormat = (error: unknown) => {
  const message = getErrorMessage(error).toLowerCase();
  return message.includes('text.format') || message.includes('response_format') || message.includes('json_object');
};

const shouldRetryWithoutTemperature = (error: unknown) => {
  const message = getErrorMessage(error).toLowerCase();
  return message.includes('temperature') || message.includes('unsupported parameter');
};

const shouldRetryWithFallbackModel = (error: unknown) => {
  const message = getErrorMessage(error).toLowerCase();
  return (
    message.includes('model') && (
      message.includes('not found')
      || message.includes('does not exist')
      || message.includes('do not have access')
      || message.includes('insufficient')
      || message.includes('permission')
    )
  );
};

const shouldRetryWithLegacyImageSize = (error: unknown) => {
  const message = getErrorMessage(error).toLowerCase();
  return message.includes('invalid value') && message.includes('supported values') && message.includes('1024x1536');
};

const toLegacyOpenAiImageSize = (size: string): string => {
  if (size === '1792x1024') return '1536x1024';
  if (size === '1024x1792') return '1024x1536';
  return size;
};

export class OpenAiTextProvider implements AiTextProvider {
  async generateText(options: GenerateTextOptions): Promise<GenerateTextResponse> {
    const {
      prompt,
      system,
      model = DEFAULT_TEXT_MODELS.openai,
      temperature = 0.7,
      maxOutputTokens = 800,
      responseFormat,
      images = []
    } = options;

    if (!model) {
      throw new Error('OpenAI text generation model is not configured.');
    }

    const input: OpenAI.Responses.ResponseInput = [];
    if (system) {
      input.push({ role: 'system', content: system });
    }
    if (images.length > 0) {
      input.push({
        role: 'user',
        content: [
          { type: 'input_text', text: prompt },
          ...images.map((image) => ({
            type: 'input_image' as const,
            detail: 'auto' as const,
            image_url: image.url
          }))
        ]
      });
    } else {
      input.push({ role: 'user', content: prompt });
    }

    const requestBase = {
      model,
      input,
      max_output_tokens: maxOutputTokens
    } as const;

    const candidateModels = [model, 'gpt-4o-mini', 'gpt-4o']
      .filter((candidate, index, arr) => typeof candidate === 'string' && candidate.trim().length > 0 && arr.indexOf(candidate) === index);

    let response: OpenAI.Responses.Response | null = null;
    let lastError: unknown = null;

    for (const candidateModel of candidateModels) {
      const paramAttempts = [
        { includeTemperature: true, includeResponseFormat: Boolean(responseFormat) },
        { includeTemperature: false, includeResponseFormat: Boolean(responseFormat) },
        { includeTemperature: true, includeResponseFormat: false },
        { includeTemperature: false, includeResponseFormat: false }
      ];

      for (const attempt of paramAttempts) {
        if (!responseFormat && attempt.includeResponseFormat) continue;
        try {
          response = await getClient().responses.create({
            ...requestBase,
            model: candidateModel,
            ...(attempt.includeTemperature ? { temperature } : {}),
            ...(attempt.includeResponseFormat && responseFormat ? { text: { format: { type: responseFormat } } } : {})
          });
          lastError = null;
          break;
        } catch (error) {
          lastError = error;
          if (shouldRetryWithoutResponseFormat(error) || shouldRetryWithoutTemperature(error)) {
            continue;
          }
          if (candidateModel !== model && shouldRetryWithFallbackModel(error)) {
            continue;
          }
          if (candidateModel === model && shouldRetryWithFallbackModel(error)) {
            break;
          }
          throw error;
        }
      }

      if (response) break;
    }

    if (!response) {
      throw (lastError instanceof Error ? lastError : new Error('OpenAI text generation failed.'));
    }

    return {
      text: response.output_text ?? '',
      provider: providerKey,
      usage: response.usage
        ? {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            totalTokens: response.usage.total_tokens
          }
        : undefined,
      model: typeof response.model === 'string' && response.model ? response.model : model,
      raw: response
    };
  }
}

export class OpenAiImageProvider implements AiImageProvider {
  async generateImage(options: GenerateImageOptions): Promise<GenerateImageResponse> {
    const { prompt, model = DEFAULT_IMAGE_MODELS.openai, size = '1024x1024' } = options;

    if (!model) {
      throw new Error('OpenAI image generation model is not configured.');
    }

    const candidateModels = [model, 'gpt-image-1', 'gpt-image-1-mini']
      .filter((candidate, index, arr) => arr.indexOf(candidate) === index);

    let response: Awaited<ReturnType<OpenAI['images']['generate']>> | null = null;
    let lastError: unknown = null;

    for (const candidateModel of candidateModels) {
      const requestBase = { model: candidateModel, prompt, size } as const;
      try {
        response = await getClient().images.generate({
          ...requestBase,
          response_format: 'b64_json'
        });
        lastError = null;
        break;
      } catch (firstError) {
        lastError = firstError;
        if (shouldRetryWithoutResponseFormat(firstError)) {
          try {
            response = await getClient().images.generate(requestBase);
            lastError = null;
            break;
          } catch (secondError) {
            lastError = secondError;
          }
        }

        if (shouldRetryWithLegacyImageSize(lastError)) {
          const legacyRequestBase = {
            ...requestBase,
            size: toLegacyOpenAiImageSize(requestBase.size)
          } as const;
          try {
            response = await getClient().images.generate({
              ...legacyRequestBase,
              response_format: 'b64_json'
            });
            lastError = null;
            break;
          } catch (legacyFirstError) {
            lastError = legacyFirstError;
            if (shouldRetryWithoutResponseFormat(legacyFirstError)) {
              try {
                response = await getClient().images.generate(legacyRequestBase);
                lastError = null;
                break;
              } catch (legacySecondError) {
                lastError = legacySecondError;
              }
            }
          }
        }

        if (shouldRetryWithFallbackModel(lastError)) {
          continue;
        }

        throw lastError;
      }
    }

    if (!response) {
      throw (lastError instanceof Error ? lastError : new Error('OpenAI image generation failed.'));
    }

    const image = response.data?.[0];
    const base64Payload = image && (
      (typeof (image as any).b64_json === 'string' && (image as any).b64_json)
      || (typeof (image as any).base64 === 'string' && (image as any).base64)
    );
    if (base64Payload) {
      return {
        data: Buffer.from(base64Payload, 'base64'),
        mimeType: 'image/png',
        provider: providerKey,
        model: typeof (image as any)?.model === 'string' ? (image as any).model : model
      };
    }

    const imageUrl = image && typeof (image as any).url === 'string' ? (image as any).url : null;
    if (imageUrl) {
      const fetched = await fetch(imageUrl);
      if (!fetched.ok) {
        throw new Error(`OpenAI image URL fetch failed (${fetched.status})`);
      }
      const arrayBuffer = await fetched.arrayBuffer();
      const mimeType = fetched.headers.get('content-type') || 'image/png';
      return {
        data: Buffer.from(arrayBuffer),
        mimeType,
        provider: providerKey,
        model: typeof (image as any)?.model === 'string' ? (image as any).model : model
      };
    }

    throw new Error('OpenAI image generation did not return image data.');
  }
}

export class OpenAiAudioProvider implements AiAudioProvider {
  async generateAudio(options: GenerateAudioOptions): Promise<GenerateAudioResponse> {
    const {
      text,
      voice = 'alloy',
      model = DEFAULT_AUDIO_MODELS.openai,
      speed
    } = options;

    if (!model) {
      throw new Error('OpenAI audio generation model is not configured.');
    }

    const response = await getClient().audio.speech.create({
      model,
      voice,
      input: text,
      response_format: 'mp3',
      speed
    });

    const arrayBuffer = await response.arrayBuffer();
    return {
      data: Buffer.from(arrayBuffer),
      mimeType: 'audio/mpeg',
      provider: providerKey,
      model,
      voice
    };
  }
}
