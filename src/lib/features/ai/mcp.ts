import * as z from 'zod/v4';

import { PostRepository } from '@/lib/database/repositories/post-repository';
import { mediaManager } from '@/lib/services/media-manager';

import { generateImage } from './lib/image.js';
import { generateAudio } from './lib/audio.js';
import { inferAltTextFromPrompt } from './lib/alt.js';
import {
  ALLOWED_ASPECT_RATIOS,
  ALLOWED_IMAGE_RESOLUTIONS,
  ALLOWED_IMAGE_SIZES_WITH_LEGACY,
  normalizeImageOptions
} from './lib/config.js';
import { aiConfigService } from './lib/config-service.js';
import { checkUsageCap, recordUsageEvent } from './lib/usage.js';
import { buildNarrationText } from './lib/narration.js';
import type { AiProviderId } from './lib/types.js';
import type { FeatureMcpExtension } from '../types.js';

const postRepo = new PostRepository(true);

const AI_PROVIDER_IDS = ['gateway', 'openai', 'gemini', 'anthropic', 'elevenlabs'] as const;

const imageToolArgsSchema = z.object({
  postId: z.string().uuid(),
  prompt: z.string().trim().min(1).max(1200).optional(),
  style: z.string().trim().max(120).optional(),
  provider: z.enum(AI_PROVIDER_IDS).optional(),
  model: z.string().trim().min(1).max(160).optional(),
  size: z.enum(ALLOWED_IMAGE_SIZES_WITH_LEGACY).optional(),
  aspectRatio: z.enum(ALLOWED_ASPECT_RATIOS).optional(),
  resolution: z.enum(ALLOWED_IMAGE_RESOLUTIONS).optional(),
  attachAsFeatured: z.boolean().optional()
}).strict();

const audioToolArgsSchema = z.object({
  postId: z.string().uuid(),
  provider: z.enum(AI_PROVIDER_IDS).optional(),
  model: z.string().trim().min(1).max(160).optional(),
  voice: z.string().trim().min(1).max(120).optional(),
  speed: z.number().min(0.25).max(2).optional(),
  attachAsAudio: z.boolean().optional()
}).strict();

const sanitizeFilenameSegment = (value: string, fallback: string) => {
  const normalized = value.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/(^-|-$)/g, '');
  return normalized || fallback;
};

const buildImagePrompt = (post: { title: string; excerpt?: string; tags?: { name: string }[] }, style?: string) => {
  const tagLine = Array.isArray(post.tags) && post.tags.length > 0
    ? `Tags: ${post.tags.map((tag) => tag.name).filter(Boolean).slice(0, 8).join(', ')}`
    : '';
  const styleLine = style
    ? `Style: ${style}`
    : 'Style: modern editorial hero image, clean lighting, minimal clutter.';

  return [
    'Create a high-quality hero image for a blog post.',
    `Title: ${post.title}`,
    post.excerpt ? `Excerpt: ${post.excerpt}` : '',
    tagLine,
    styleLine
  ]
    .filter(Boolean)
    .join('\n');
};

const parseArgs = <T>(schema: z.ZodSchema<T>, args: Record<string, unknown>): T => {
  const parsed = schema.safeParse(args);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(issue?.message || 'Invalid tool arguments');
  }
  return parsed.data;
};

const asProvider = (value: unknown): AiProviderId | undefined => {
  if (value === 'gateway' || value === 'openai' || value === 'gemini' || value === 'anthropic' || value === 'elevenlabs') {
    return value;
  }
  return undefined;
};

const generatePostImage = async (args: Record<string, unknown>) => {
  const input = parseArgs(imageToolArgsSchema, args);
  const post = await postRepo.findByIdWithRelations(input.postId);
  if (!post) {
    throw new Error(`Post not found: ${input.postId}`);
  }

  const config = await aiConfigService.assertFeatureEnabled('image');
  const selection = await aiConfigService.resolveCapabilitySelection(
    config,
    'image',
    asProvider(input.provider),
    input.model
  );
  const usageCap = await checkUsageCap({
    operation: 'image',
    capability: 'image',
    authorId: post.author.id
  });
  if (!usageCap.allowed) {
    throw new Error(`Daily AI image request cap reached (${usageCap.used}/${usageCap.limit}).`);
  }

  const imageOptions = normalizeImageOptions(input, config.capabilities.image);

  const prompt = input.prompt || buildImagePrompt(post, input.style);
  const image = await generateImage({
    prompt,
    provider: selection.provider,
    model: selection.model,
    ...imageOptions
  });

  const filename = `ai-${sanitizeFilenameSegment(post.slug || post.title, 'post')}-${Date.now()}.png`;
  const file = new File([image.data], filename, { type: image.mimeType });

  const uploaded = await mediaManager.uploadMedia({
    file,
    altText: inferAltTextFromPrompt({
      prompt: input.prompt,
      title: post.title,
      excerpt: post.excerpt
    }),
    caption: input.style ? `Generated in ${input.style} style.` : undefined,
    uploadedBy: post.author.id
  });

  const media = uploaded.public ?? uploaded.original;
  const attachAsFeatured = input.attachAsFeatured ?? true;
  if (attachAsFeatured && media?.id) {
    await postRepo.update(post.id, { featuredImageId: media.id });
  }

  await recordUsageEvent({
    capability: 'image',
    operation: 'image',
    provider: image.provider,
    model: image.model,
    authorId: post.author.id,
    metadata: {
      source: 'mcp',
      postId: post.id,
      ...imageOptions
    }
  });

  return {
    postId: post.id,
    attachedAsFeatured: attachAsFeatured,
    media,
    provider: image.provider,
    model: image.model,
    prompt
  };
};

const generatePostAudio = async (args: Record<string, unknown>) => {
  const input = parseArgs(audioToolArgsSchema, args);
  const post = await postRepo.findByIdWithRelations(input.postId);
  if (!post) {
    throw new Error(`Post not found: ${input.postId}`);
  }

  const config = await aiConfigService.assertFeatureEnabled('audio');
  const selection = await aiConfigService.resolveCapabilitySelection(
    config,
    'audio',
    asProvider(input.provider),
    input.model,
    input.voice
  );
  const usageCap = await checkUsageCap({
    operation: 'audio',
    capability: 'audio',
    authorId: post.author.id
  });
  if (!usageCap.allowed) {
    throw new Error(`Daily AI audio request cap reached (${usageCap.used}/${usageCap.limit}).`);
  }

  const narration = await buildNarrationText({
    config,
    title: post.title,
    content: post.content,
    locale: post.locale,
    authorName: post.author?.name,
    maxLength: 4000
  });
  const plainText = narration.text;
  if (!plainText) {
    throw new Error('Post content is empty after sanitization.');
  }

  const audio = await generateAudio({
    text: plainText,
    provider: selection.provider,
    model: selection.model,
    voice: selection.voice,
    speed: input.speed
  });

  const filename = `ai-${sanitizeFilenameSegment(post.slug || post.title, 'post')}-${Date.now()}.mp3`;
  const file = new File([audio.data], filename, { type: audio.mimeType });

  const uploaded = await mediaManager.uploadMedia({
    file,
    altText: `AI-generated audio narration for "${post.title}"`,
    caption: 'AI-generated narration',
    uploadedBy: post.author.id
  });

  const media = uploaded.public ?? uploaded.original;
  const attachedAsAudio = (input.attachAsAudio ?? true) && Boolean(media?.id);
  if (attachedAsAudio) {
    await postRepo.update(post.id, { audioAssetId: media.id });
  }

  await recordUsageEvent({
    capability: 'audio',
    operation: 'audio',
    provider: audio.provider,
    model: audio.model,
    authorId: post.author.id,
    metadata: {
      source: 'mcp',
      postId: post.id,
      textLength: plainText.length,
      voice: audio.voice ?? selection.voice,
      locale: narration.locale,
      hasIntro: Boolean(narration.intro),
      hasOutro: Boolean(narration.outro)
    }
  });

  return {
    postId: post.id,
    attachedAsAudio,
    media,
    provider: audio.provider,
    model: audio.model,
    voice: audio.voice ?? selection.voice
  };
};

export const AI_FEATURE_MCP_EXTENSION: FeatureMcpExtension = {
  getTools: () => [
    {
      name: 'ai_post_image_generate',
      title: 'Generate Post Image',
      description: 'Generate an AI image for a post and optionally set it as featured image.',
      inputSchema: {
        postId: z.string().uuid(),
        prompt: z.string().trim().min(1).max(1200).optional(),
        style: z.string().trim().max(120).optional(),
        provider: z.enum(AI_PROVIDER_IDS).optional(),
        model: z.string().trim().min(1).max(160).optional(),
        size: z.enum(ALLOWED_IMAGE_SIZES_WITH_LEGACY).optional(),
        aspectRatio: z.enum(ALLOWED_ASPECT_RATIOS).optional(),
        resolution: z.enum(ALLOWED_IMAGE_RESOLUTIONS).optional(),
        attachAsFeatured: z.boolean().optional()
      },
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
      handler: generatePostImage
    },
    {
      name: 'ai_post_audio_generate',
      title: 'Generate Post Audio',
      description: 'Generate AI narration for a post and optionally set it as the post audio asset.',
      inputSchema: {
        postId: z.string().uuid(),
        provider: z.enum(AI_PROVIDER_IDS).optional(),
        model: z.string().trim().min(1).max(160).optional(),
        voice: z.string().trim().min(1).max(120).optional(),
        speed: z.number().min(0.25).max(2).optional(),
        attachAsAudio: z.boolean().optional()
      },
      annotations: { readOnlyHint: false, idempotentHint: false, openWorldHint: false },
      handler: generatePostAudio
    }
  ]
};
