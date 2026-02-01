/**
 * ScrapeForAI - LLM-Ready Web Scraping API
 * Cloudflare Worker that converts URLs to clean markdown for LLMs
 */

// Simple HTML to Markdown converter
function htmlToMarkdown(html) {
  let md = html;
  
  // Remove script, style, nav, footer, header tags
  md = md.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  md = md.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  md = md.replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '');
  md = md.replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '');
  md = md.replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '');
  md = md.replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, '');
  
  // Convert headings
  md = md.replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n');
  md = md.replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n');
  md = md.replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n');
  md = md.replace(/<h4[^>]*>(.*?)<\/h4>/gi, '\n#### $1\n');
  md = md.replace(/<h5[^>]*>(.*?)<\/h5>/gi, '\n##### $1\n');
  md = md.replace(/<h6[^>]*>(.*?)<\/h6>/gi, '\n###### $1\n');
  
  // Convert paragraphs and breaks
  md = md.replace(/<p[^>]*>(.*?)<\/p>/gi, '\n$1\n');
  md = md.replace(/<br\s*\/?>/gi, '\n');
  
  // Convert lists
  md = md.replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n');
  md = md.replace(/<\/?[uo]l[^>]*>/gi, '\n');
  
  // Convert links
  md = md.replace(/<a[^>]*href=["']([^"']*)["'][^>]*>(.*?)<\/a>/gi, '[$2]($1)');
  
  // Convert bold and italic
  md = md.replace(/<(strong|b)[^>]*>(.*?)<\/\1>/gi, '**$2**');
  md = md.replace(/<(em|i)[^>]*>(.*?)<\/\1>/gi, '*$2*');
  
  // Convert code
  md = md.replace(/<code[^>]*>(.*?)<\/code>/gi, '`$1`');
  md = md.replace(/<pre[^>]*>(.*?)<\/pre>/gi, '\n```\n$1\n```\n');
  
  // Remove remaining HTML tags
  md = md.replace(/<[^>]+>/g, '');
  
  // Decode HTML entities
  md = md.replace(/&nbsp;/g, ' ');
  md = md.replace(/&amp;/g, '&');
  md = md.replace(/&lt;/g, '<');
  md = md.replace(/&gt;/g, '>');
  md = md.replace(/&quot;/g, '"');
  md = md.replace(/&#39;/g, "'");
  
  // Clean up whitespace
  md = md.replace(/\n{3,}/g, '\n\n');
  md = md.trim();
  
  return md;
}

// Extract main content (simple heuristic)
function extractMainContent(html) {
  // Try to find main, article, or content divs
  const mainMatch = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch) return mainMatch[1];
  
  const articleMatch = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch) return articleMatch[1];
  
  // Fall back to body
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) return bodyMatch[1];
  
  return html;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    
    // CORS headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
    
    // Handle CORS preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }
    
    // Health check
    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ status: 'ok', service: 'scrapeforai-api' }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    
    // API documentation
    if (url.pathname === '/' || url.pathname === '/docs') {
      return new Response(JSON.stringify({
        name: 'ScrapeForAI API',
        version: '1.0.0',
        description: 'Convert any URL to LLM-ready markdown',
        endpoints: {
          'POST /v1/scrape': {
            description: 'Scrape a URL and return clean markdown',
            body: { url: 'string', format: 'markdown|text|json' },
            response: { markdown: 'string', title: 'string', wordCount: 'number' }
          },
          'GET /v1/scrape?url=...': {
            description: 'Quick scrape via GET request',
          }
        },
        pricing: {
          free: '100 credits on signup',
          developer: '$29/mo - 5,000 scrapes',
          growth: '$79/mo - 20,000 scrapes',
          agentic: '$199/mo - 60,000 scrapes'
        }
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    
    // Scrape endpoint
    if (url.pathname === '/v1/scrape') {
      let targetUrl;
      let format = 'markdown';
      
      if (request.method === 'GET') {
        targetUrl = url.searchParams.get('url');
        format = url.searchParams.get('format') || 'markdown';
      } else if (request.method === 'POST') {
        try {
          const body = await request.json();
          targetUrl = body.url;
          format = body.format || 'markdown';
        } catch (e) {
          return new Response(JSON.stringify({ error: 'Invalid JSON body' }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }
      
      if (!targetUrl) {
        return new Response(JSON.stringify({ error: 'url parameter required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      
      try {
        // Fetch the URL
        const response = await fetch(targetUrl, {
          headers: {
            'User-Agent': 'ScrapeForAI/1.0 (LLM-Ready Web Scraper)',
            'Accept': 'text/html,application/xhtml+xml',
          },
        });
        
        if (!response.ok) {
          return new Response(JSON.stringify({ 
            error: `Failed to fetch URL: ${response.status}` 
          }), {
            status: 502,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        
        const html = await response.text();
        
        // Extract title
        const titleMatch = html.match(/<title[^>]*>(.*?)<\/title>/i);
        const title = titleMatch ? titleMatch[1].trim() : 'Untitled';
        
        // Extract and convert content
        const mainContent = extractMainContent(html);
        const markdown = htmlToMarkdown(mainContent);
        const wordCount = markdown.split(/\s+/).length;
        
        // Return based on format
        if (format === 'text') {
          return new Response(markdown, {
            headers: { ...corsHeaders, 'Content-Type': 'text/plain' },
          });
        }
        
        return new Response(JSON.stringify({
          success: true,
          url: targetUrl,
          title,
          markdown,
          wordCount,
          scrapedAt: new Date().toISOString(),
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
        
      } catch (e) {
        return new Response(JSON.stringify({ 
          error: `Scrape failed: ${e.message}` 
        }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }
    
    // 404 for unknown routes
    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  },
};
