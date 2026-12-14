// @vitest-environment node
import sharp from 'sharp';
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import {
  WordPressMigrationService,
  WXRParser,
  AdvancedMediaOptimizer,
  ImageAnalysisService
} from '../wordpress-migration.js';
import type { MigrationProgressUpdate } from '../wordpress-migration/types.js';
import { postMigrationOptimizer } from '../post-migration-optimizer.js';

const { lookup, from, uploadMedia } = vi.hoisted(() => ({
  lookup: vi.fn(),
  from: vi.fn(),
  uploadMedia: vi.fn<(input: { file: File; altText?: string }) => Promise<{ original: { id: string; url: string } }>>()
}));

vi.mock('node:dns/promises', () => ({ lookup }));
vi.mock('../media-manager.js', () => ({ mediaManager: { uploadMedia } }));
vi.mock('../cdn-manager.js', () => ({
  cdnManager: { generateOptimizedUrl: ({ url }: { url: string }) => url }
}));
vi.mock('../../site-config.js', () => ({
  getSiteContentRouting: async () => ({ articleBasePath: 'articles', articlePermalinkStyle: 'segment' })
}));
vi.mock('../../storage/buckets.js', () => ({
  getStorageBucketConfig: async () => ({ media: 'media' })
}));
vi.mock('../../supabase.js', () => ({
  supabaseAdmin: {
    from,
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn.example.com/${bucket}/${path}` } })
      })
    }
  }
}));

const fetchMedia = vi.fn<typeof fetch>();
const uploadedUrl = 'https://cdn.example.com/media/test-image.jpg';
type Row = Record<string, unknown>;

// Keep imported posts for the optimization pass. Other tables start empty on every import.
function setupDatabase(posts: Row[] = []) {
  const insertError = vi.fn<(table: string) => { message: string } | null>(() => null);
  const insert = vi.fn((table: string, value: Row | Row[]) => {
    const error = insertError(table);
    if (Array.isArray(value)) return { error };
    const row = { ...value, id: table + '-1' };
    if (!error && table === 'posts') posts.push(row);
    return { select: () => ({ single: async () => ({ data: error ? null : row, error }) }) };
  });

  from.mockImplementation((table: string) => ({
    select: () => ({
      data: table === 'posts' ? posts : [],
      error: null,
      eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      or: async () => ({ data: [], error: null }),
      ilike: (column: string, pattern: string) => ({
        order: () => ({
          limit: () => ({
            maybeSingle: async () => ({
              data: table === 'media_assets' && column === 'filename' && pattern === '%old-image.jpg%'
                ? { storage_path: 'optimized-image.jpg' }
                : null,
              error: null
            })
          })
        })
      })
    }),
    insert: (value: Row | Row[]) => insert(table, value),
    delete: () => ({ eq: async () => ({ error: null }) }),
    update: (changes: Row) => ({
      eq: async (key: string, value: string) => {
        const post = posts.find((row) => row[key] === value);
        if (!post || table !== 'posts') throw new Error('Unexpected update target');
        Object.assign(post, changes);
        return { error: null };
      }
    })
  }));
  return { posts, insert, insertError };
}

// Sample WXR data for testing
const sampleWXRContent = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0"
  xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:wfw="http://wellformedweb.org/CommentAPI/"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:wp="http://wordpress.org/export/1.2/">

<channel>
  <title>Test WordPress Site</title>
  <link>https://example.com</link>
  <description>A test WordPress site</description>
  <language>en-US</language>
  <wp:base_site_url>https://example.com</wp:base_site_url>
  <wp:base_blog_url>https://example.com</wp:base_blog_url>

  <wp:author>
    <wp:author_id>1</wp:author_id>
    <wp:author_login>admin</wp:author_login>
    <wp:author_email>admin@example.com</wp:author_email>
    <wp:author_display_name>Admin User</wp:author_display_name>
    <wp:author_first_name>Admin</wp:author_first_name>
    <wp:author_last_name>User</wp:author_last_name>
  </wp:author>

  <wp:category>
    <wp:term_id>1</wp:term_id>
    <wp:category_nicename>technology</wp:category_nicename>
    <wp:category_parent></wp:category_parent>
    <wp:cat_name>Technology</wp:cat_name>
    <wp:category_description>Technology related posts</wp:category_description>
  </wp:category>

  <wp:tag>
    <wp:term_id>1</wp:term_id>
    <wp:tag_slug>javascript</wp:tag_slug>
    <wp:tag_name>JavaScript</wp:tag_name>
    <wp:tag_description>JavaScript programming</wp:tag_description>
  </wp:tag>

  <item>
    <title>Test Blog Post</title>
    <link>https://example.com/2024/01/01/test-blog-post/</link>
    <pubDate>Mon, 01 Jan 2024 12:00:00 +0000</pubDate>
    <dc:creator>Admin User</dc:creator>
    <guid isPermaLink="false">https://example.com/?p=1</guid>
    <description></description>
    <content:encoded><![CDATA[<h2>Test Heading</h2>
<p>This is a test blog post with some content.</p>
<p><img src="https://example.com/wp-content/uploads/2024/01/test-image.jpg" alt="Test Image" /></p>
<p>More content here with a <a href="https://example.com/2024/01/02/another-post/">link to another post</a>.</p>]]></content:encoded>
    <excerpt:encoded><![CDATA[This is a test blog post excerpt.]]></excerpt:encoded>
    <wp:post_id>1</wp:post_id>
    <wp:post_date>2024-01-01 12:00:00</wp:post_date>
    <wp:post_date_gmt>2024-01-01 12:00:00</wp:post_date_gmt>
    <wp:comment_status>open</wp:comment_status>
    <wp:ping_status>open</wp:ping_status>
    <wp:post_name>test-blog-post</wp:post_name>
    <wp:status>publish</wp:status>
    <wp:post_parent>0</wp:post_parent>
    <wp:menu_order>0</wp:menu_order>
    <wp:post_type>post</wp:post_type>
    <wp:post_password></wp:post_password>
    <wp:is_sticky>0</wp:is_sticky>
    <category domain="category" nicename="technology">Technology</category>
    <category domain="post_tag" nicename="javascript">JavaScript</category>
    <wp:postmeta>
      <wp:meta_key>_yoast_wpseo_title</wp:meta_key>
      <wp:meta_value>Custom SEO Title</wp:meta_value>
    </wp:postmeta>
    <wp:postmeta>
      <wp:meta_key>_yoast_wpseo_metadesc</wp:meta_key>
      <wp:meta_value>Custom SEO description for the post</wp:meta_value>
    </wp:postmeta>
  </item>

  <item>
    <title>test-image.jpg</title>
    <link>https://example.com/wp-content/uploads/2024/01/test-image.jpg</link>
    <pubDate>Mon, 01 Jan 2024 11:00:00 +0000</pubDate>
    <dc:creator>Admin User</dc:creator>
    <guid isPermaLink="false">https://example.com/?attachment_id=2</guid>
    <description></description>
    <content:encoded><![CDATA[]]></content:encoded>
    <excerpt:encoded><![CDATA[Test image for blog post]]></excerpt:encoded>
    <wp:post_id>2</wp:post_id>
    <wp:post_date>2024-01-01 11:00:00</wp:post_date>
    <wp:post_date_gmt>2024-01-01 11:00:00</wp:post_date_gmt>
    <wp:comment_status>open</wp:comment_status>
    <wp:ping_status>closed</wp:ping_status>
    <wp:post_name>test-image-jpg</wp:post_name>
    <wp:status>inherit</wp:status>
    <wp:post_parent>1</wp:post_parent>
    <wp:menu_order>0</wp:menu_order>
    <wp:post_type>attachment</wp:post_type>
    <wp:post_password></wp:post_password>
    <wp:is_sticky>0</wp:is_sticky>
    <wp:attachment_url>https://example.com/wp-content/uploads/2024/01/test-image.jpg</wp:attachment_url>
  </item>

</channel>
</rss>`;

describe('WordPress Migration Integration Tests', () => {
  let migrationService: WordPressMigrationService;
  let wxrParser: WXRParser;
  let mediaOptimizer: AdvancedMediaOptimizer;
  let imageAnalyzer: ImageAnalysisService;
  let database: ReturnType<typeof setupDatabase>;
  let jpeg: Buffer;

  beforeAll(async () => {
    jpeg = await sharp({
      create: { width: 2400, height: 600, channels: 3, background: '#526e99' }
    }).jpeg().toBuffer();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    lookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    fetchMedia.mockImplementation(async () => new Response(new Uint8Array(jpeg), {
      headers: { 'Content-Type': 'image/jpeg' }
    }));
    vi.stubGlobal('fetch', fetchMedia);
    uploadMedia.mockResolvedValue({ original: { id: 'media-1', url: uploadedUrl } });
    database = setupDatabase();
    migrationService = new WordPressMigrationService();
    wxrParser = new WXRParser();
    mediaOptimizer = new AdvancedMediaOptimizer();
    imageAnalyzer = new ImageAnalysisService();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('WXR Parser', () => {
    it('should parse WordPress WXR export correctly', async () => {
      const result = await wxrParser.parseWXR(sampleWXRContent);

      expect(result.site.title).toBe('Test WordPress Site');
      expect(result.site.link).toBe('https://example.com');
      expect(result.authors).toHaveLength(1);
      expect(result.authors[0].authorDisplayName).toBe('Admin User');
      expect(result.categories).toHaveLength(1);
      expect(result.categories[0].catName).toBe('Technology');
      expect(result.tags).toHaveLength(1);
      expect(result.tags[0].tagName).toBe('JavaScript');
      expect(result.posts).toHaveLength(1);
      expect(result.posts[0].title).toBe('Test Blog Post');
      expect(result.posts[0].taxonomies).toEqual([
        { slug: 'technology', domain: 'category' },
        { slug: 'javascript', domain: 'post_tag' }
      ]);
      expect(result.attachments).toHaveLength(1);
      expect(result.attachments[0].attachmentUrl).toBe('https://example.com/wp-content/uploads/2024/01/test-image.jpg');
    });

    it('should extract post metadata correctly', async () => {
      const result = await wxrParser.parseWXR(sampleWXRContent);
      const post = result.posts[0];

      expect(post.postmeta).toHaveLength(2);
      expect(post.postmeta[0].metaKey).toBe('_yoast_wpseo_title');
      expect(post.postmeta[0].metaValue).toBe('Custom SEO Title');
      expect(post.postmeta[1].metaKey).toBe('_yoast_wpseo_metadesc');
      expect(post.postmeta[1].metaValue).toBe('Custom SEO description for the post');
    });

    it('should handle malformed WXR gracefully', async () => {
      const malformedWXR = '<invalid>xml</invalid>';
      
      await expect(wxrParser.parseWXR(malformedWXR)).rejects.toThrow('Invalid WXR format');
    });
  });

  describe('Image Analysis Service', () => {
    it('should analyze image and detect optimization opportunities', async () => {
      const result = await imageAnalyzer.analyzeImage(jpeg, 'large-image.jpg');

      expect(result.isOversized).toBe(true);
      expect(result.dimensions).toEqual({ width: 2400, height: 600 });
      expect(result.recommendedOptimizations.map((item) => item.type)).toEqual(['size', 'format']);
      expect(result.potentialSavings).toBeGreaterThan(0);
    });

    it('should generate contextual sizing recommendations', () => {
      const originalDimensions = { width: 2000, height: 1500 };
      
      const featuredRecommendations = imageAnalyzer.generateContextualSizes(originalDimensions, 'featured');
      expect(featuredRecommendations).toHaveLength(3); // Desktop, tablet, mobile
      expect(featuredRecommendations[0].width).toBe(1200);

      const thumbnailRecommendations = imageAnalyzer.generateContextualSizes(originalDimensions, 'thumbnail');
      expect(thumbnailRecommendations).toHaveLength(3); // Large, standard, small
      expect(thumbnailRecommendations[0].width).toBe(300);
    });
  });

  describe('Advanced Media Optimizer', () => {
    it('should optimize media during migration', async () => {
      const result = await mediaOptimizer.optimizeMediaDuringMigration(
        'https://example.com/wp-content/uploads/2024/01/test-image.jpg',
        'test-image.jpg',
        'featured'
      );

      expect(result.originalUrl).toBe('https://example.com/wp-content/uploads/2024/01/test-image.jpg');
      expect(result.primaryUrl).toBe(uploadedUrl);
      expect(result.totalSizeSavings).toBeGreaterThan(0);
      expect(uploadMedia).toHaveBeenCalledOnce();
      const { file } = uploadMedia.mock.calls[0][0];
      const metadata = await sharp(Buffer.from(await file.arrayBuffer())).metadata();
      expect(metadata).toMatchObject({ format: 'jpeg', width: 1920, height: 480 });
    });

    it('should handle media optimization failures gracefully', async () => {
      fetchMedia.mockResolvedValueOnce(new Response(null, { status: 404, statusText: 'Not Found' }));

      await expect(
        mediaOptimizer.optimizeMediaDuringMigration(
          'https://example.com/invalid-image.jpg',
          'invalid-image.jpg'
        )
      ).rejects.toThrow('Failed to download media');
    });
  });

  describe('WordPress Migration Service', () => {
    it('should import WordPress data successfully', async () => {
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      
      const result = await migrationService.importFromWXR(file, {
        includeDrafts: false,
        optimizeImages: true,
        generateAltText: true
      });

      expect(result.errors).toEqual([]);
      expect(result.success).toBe(true);
      expect(result.summary).toMatchObject({
        postsImported: 1, authorsImported: 1, categoriesImported: 1, tagsImported: 1, mediaImported: 1
      });
      expect(database.insert).toHaveBeenCalledWith('post_categories', [{ post_id: 'posts-1', category_id: 'categories-1' }]);
      expect(database.insert).toHaveBeenCalledWith('post_tags', [{ post_id: 'posts-1', tag_id: 'tags-1' }]);
      expect(database.posts[0]).toMatchObject({ author_id: 'authors-1', content: expect.stringContaining(uploadedUrl) });
    });

    it('should generate URL mappings for redirects', async () => {
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      
      const result = await migrationService.importFromWXR(file, {
        newBaseUrl: 'https://newsite.com'
      });

      const postMapping = result.urlMappings.find(m => m.type === 'post');
      expect(postMapping).toBeDefined();
      expect(postMapping?.originalUrl).toBe('https://example.com/2024/01/01/test-blog-post/');
      expect(postMapping?.newUrl).toBe('https://newsite.com/blog/test-blog-post/');
      expect(postMapping?.redirectStatus).toBe(301);
    });

    it('should handle migration errors gracefully', async () => {
      database.insertError.mockImplementation(() => ({ message: 'Insert failed' }));
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      const result = await migrationService.importFromWXR(file);

      expect(result.success).toBe(false);
      expect(result.errors).toContainEqual(expect.objectContaining({
        type: 'author', message: expect.stringContaining('Insert failed')
      }));
      expect(result.summary.postsImported).toBe(0);
    });
  });

  describe('Post-Migration Optimization', () => {
    beforeEach(() => {
      database = setupDatabase([{
        id: 'post-1',
        title: 'Test Post',
        excerpt: 'Test excerpt',
        content: [
          '![Old Image](https://example.com/wp-content/uploads/2024/01/old-image.jpg)',
          '[Related](https://example.com/2024/01/02/test-post/)',
          '[Missing](https://example.com/2024/01/02/missing-post/)'
        ].join('\n\n'),
        slug: 'test-post'
      }]);
    });

    it('should run complete post-migration optimization', async () => {
      const result = await postMigrationOptimizer.runPostMigrationOptimization();

      expect(result).toMatchObject({ contentScanned: 1, imageUrlsUpdated: 1, brokenLinksFixed: 1, seoIssuesFixed: 3 });
      expect(result.issues).not.toContainEqual(expect.objectContaining({ type: 'system' }));
      expect(database.posts[0].content).toContain('[Related](/articles/test-post/)');
      expect(database.posts[0].content).toContain('https://cdn.example.com/media/optimized-image.jpg');
    });

    it('should update image URLs in content', async () => {
      const result = await postMigrationOptimizer.scanAndUpdateImageUrls();

      expect(result).toEqual({ postsScanned: 1, urlsUpdated: 1 });
      expect(database.posts[0].content).toContain('![Old Image](https://cdn.example.com/media/optimized-image.jpg)');
    });

    it('should detect and repair broken links', async () => {
      const result = await postMigrationOptimizer.detectAndRepairBrokenLinks();

      expect(result.linksFixed).toBe(1);
      expect(result.issues).toMatchObject([{ type: 'broken-link', message: expect.stringContaining('missing-post') }]);
      expect(database.posts[0].content).toContain('[Related](/articles/test-post/)');
    });

    it('should generate SEO audit report', async () => {
      const result = await postMigrationOptimizer.generateSEOAuditReport();

      expect(result.issuesFixed).toBe(3);
      expect(result.recommendations).toMatchObject([{ postId: 'post-1' }]);
      expect(database.posts[0].seo_metadata).toMatchObject({
        metaTitle: 'Test Post', metaDescription: 'Test excerpt', canonicalUrl: '/articles/test-post/'
      });
    });
  });

  describe('End-to-End Migration Flow', () => {
    it('should complete full migration workflow', async () => {
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      
      // Step 1: Import WordPress data
      const migrationResult = await migrationService.importFromWXR(file, {
        includeDrafts: false,
        optimizeImages: true,
        generateAltText: true,
        articleBasePath: 'articles',
        newBaseUrl: 'https://newsite.com'
      });

      expect(migrationResult.errors).toEqual([]);
      expect(migrationResult.success).toBe(true);
      expect(migrationResult.optimizationReport.totalFilesProcessed).toBe(1);
      expect(migrationResult.urlMappings).toContainEqual(expect.objectContaining({
        type: 'post', newUrl: 'https://newsite.com/articles/test-blog-post/'
      }));

      const optimizationResult = await postMigrationOptimizer.runPostMigrationOptimization();
      expect(optimizationResult.contentScanned).toBe(1);
      expect(optimizationResult.issues).not.toContainEqual(expect.objectContaining({ type: 'system' }));
      expect(database.posts[0].content).toContain(uploadedUrl);
      expect(database.posts[0].seo_metadata).toMatchObject({ canonicalUrl: '/articles/test-blog-post/' });
    });

    it('should handle partial failures in migration workflow', async () => {
      fetchMedia.mockRejectedValueOnce(new Error('Network error'));
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      const result = await migrationService.importFromWXR(file);

      expect(result.success).toBe(false);
      expect(result.errors).toMatchObject([{ type: 'media', id: 2, message: expect.stringContaining('Network error') }]);
      expect(result.summary).toMatchObject({ postsImported: 1, mediaImported: 0 });
      expect(database.posts[0].content).toContain('https://example.com/wp-content/uploads/2024/01/test-image.jpg');
    });
  });

  describe('Progress Tracking and Error Reporting', () => {
    it('should track migration progress accurately', async () => {
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      const progress = vi.fn<(event: MigrationProgressUpdate) => void>();
      const result = await migrationService.importFromWXR(file, {}, progress);

      expect(result.success).toBe(true);
      expect(progress).toHaveBeenCalledWith(expect.objectContaining({ stage: 'parse', percent: 0 }));
      const ticks = progress.mock.calls.map(([event]) => event).filter((event) => event.status === 'progress');
      expect(ticks.map((event) => event.percent)).toEqual([20, 40, 60, 80, 100]);
      expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({ stage: 'complete', percent: 100 }));
    });

    it('should provide detailed error reporting', async () => {
      database.insertError.mockImplementation((table) => table === 'posts' ? { message: 'Unique constraint violation' } : null);
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      const result = await migrationService.importFromWXR(file);

      expect(result.errors).toMatchObject([{
        type: 'post', id: 1, message: 'Post import failed: Unique constraint violation'
      }]);
      expect(result.summary).toMatchObject({ postsImported: 0, mediaImported: 1 });
    });

    it('should provide optimization recommendations', async () => {
      const file = new File([sampleWXRContent], 'export.xml', { type: 'text/xml' });
      const result = await migrationService.importFromWXR(file, { optimizeImages: true });

      expect(result.optimizationReport).toMatchObject({
        totalFilesProcessed: 1, oversizedImagesOptimized: 1, totalSizeBefore: jpeg.byteLength,
        recommendations: [{ type: 'size', affectedFiles: 1 }]
      });
      expect(result.optimizationReport.sizeSavings).toBeGreaterThan(0);
    });
  });
});
