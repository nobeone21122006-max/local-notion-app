// cloudflare-worker/worker.js
// Triển khai miễn phí trên Cloudflare Workers (10.000 Neurons/ngày miễn phí)
// 1. Vào https://dash.cloudflare.com -> Workers & Pages -> Create Worker -> dán code này -> Deploy
// 2. Vào Settings -> Bindings -> Add -> Workers AI -> đặt Variable name là: AI
// 3. (Khuyên dùng) Settings -> Variables & Secrets -> thêm Secret tên CLIENT_SECRET (tự đặt chuỗi bất kỳ, rồi nhập chuỗi đó vào ô Token Cloudflare trong Local Notion)

const ALLOWED_ORIGINS = new Set([
  'https://nobeone21122006-max.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function corsHeaders(origin) {
  const allowOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : 'https://nobeone21122006-max.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return Response.json(
        { error: { message: 'Method Not Allowed' } },
        { status: 405, headers }
      );
    }

    // Kiểm tra khóa bảo mật nếu bạn đã cài biến CLIENT_SECRET trên Worker
    if (env.CLIENT_SECRET) {
      const auth = request.headers.get('Authorization') || '';
      if (auth !== `Bearer ${env.CLIENT_SECRET}`) {
        return Response.json(
          { error: { message: 'Unauthorized: Sai mã bí mật CLIENT_SECRET.' } },
          { status: 401, headers }
        );
      }
    }

    if (!env.AI) {
      return Response.json(
        {
          error: {
            message:
              'Chưa gắn Workers AI binding tên "AI" trong Settings -> Bindings của Worker.',
          },
        },
        { status: 500, headers }
      );
    }

    try {
      const body = await request.json();
      const model =
        typeof body.model === 'string' && body.model.trim()
          ? body.model.trim()
          : '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
      const messages = Array.isArray(body.messages) ? body.messages : [];
      const stream = Boolean(body.stream);
      const maxTokens =
        typeof body.max_tokens === 'number' ? body.max_tokens : 1400;
      const temperature =
        typeof body.temperature === 'number' ? body.temperature : 0.7;

      const aiResult = await env.AI.run(model, {
        messages,
        max_tokens: maxTokens,
        temperature,
        stream,
      });

      if (stream) {
        return new Response(aiResult, {
          headers: {
            ...headers,
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        });
      }

      const text =
        aiResult?.response ??
        aiResult?.choices?.[0]?.message?.content ??
        '';
      return Response.json(
        { choices: [{ message: { role: 'assistant', content: text } }] },
        { headers }
      );
    } catch (err) {
      return Response.json(
        {
          error: {
            message: err instanceof Error ? err.message : 'Workers AI error',
          },
        },
        { status: 500, headers }
      );
    }
  },
};
