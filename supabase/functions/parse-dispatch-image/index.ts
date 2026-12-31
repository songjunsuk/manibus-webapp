// ============================================================
// 마니버스 배차표 사진 자동 판독 (Supabase Edge Function)
//
// 관리자 앱에서 수정 배차표 사진(승무지시서·회차 시간표 1~2장)을 업로드하면
// Gemini Vision 으로 노선·오전/오후·순번·기사명·차량번호·회차 시각을 읽어
// 배차 행 배열로 돌려줍니다.
//
//   body: {
//     date: 'YYYY-MM-DD',
//     images: [{ imageBase64, mimeType }],   // 또는 imageBase64 · mimeType 한 장
//     routeHint?: '9500번' | '1000번' | '1400번' | '1500번'
//   }
//   응답: { ok: true, model, rows: DayRowInput[], warnings: string[] }
//
// 보안:
//   - JWT 검증 ON (기본) · 호출자가 profiles.role = 'admin' 인지 확인 (아니면 403)
//   - GEMINI_API_KEY 는 Supabase secret 환경변수로만 읽고 응답·로그에 쓰지 않습니다.
//
// 배포:
//   supabase functions deploy parse-dispatch-image --project-ref hvpnpldmqngbjuhytutq
//   supabase secrets set GEMINI_API_KEY=... --project-ref hvpnpldmqngbjuhytutq
//   (모델은 GEMINI_MODEL 로 덮어쓸 수 있고, 기본은 gemini-3.1-flash-lite)
// ============================================================

import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;

function pickKey(jsonEnv: string | undefined, legacy: string | undefined): string {
  if (jsonEnv) {
    try {
      const parsed = JSON.parse(jsonEnv) as Record<string, unknown>;
      const values = Object.values(parsed).filter(
        (value): value is string => typeof value === 'string' && value.length > 0,
      );
      if (values.length > 0) return values[0];
    } catch {
      // JSON 이 아니면 레거시 키로
    }
  }
  return legacy ?? '';
}

const serviceRoleKey = pickKey(
  Deno.env.get('SUPABASE_SECRET_KEYS'),
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
);
const anonKey = pickKey(
  Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'),
  Deno.env.get('SUPABASE_ANON_KEY'),
);
const geminiApiKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
// 2026-12 기준 새 API 키에서 2.5-flash 계열은 404(신규 사용자 제공 종료).
// 판독 속도(약 20초)와 정확도 균형을 위해 Flash-Lite(생각 2048)를 우선 사용하고, 실패 시 최신 Flash 로 폴백
const primaryModel = (Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.1-flash-lite').trim();
const fallbackModels = ['gemini-3.8-flash', 'gemini-flash-latest'];

const admin = createClient(supabaseUrl, serviceRoleKey);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

const ROUTES = ['9500번', '1000번', '1400번', '1500번'];
const MAX_IMAGES = 2;
const MAX_IMAGE_BASE64_CHARS = 4_000_000;
const MAX_TOTAL_CHARS = 7_000_000;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

interface ImagePart {
  imageBase64: string;
  mimeType: string;
}

function normalizeImages(body: Record<string, unknown>): ImagePart[] {
  const out: ImagePart[] = [];
  const rawList = Array.isArray(body.images) ? body.images : [];
  const candidates = [...rawList];
  if (typeof body.imageBase64 === 'string' && body.imageBase64.length > 0) {
    candidates.push({ imageBase64: body.imageBase64, mimeType: body.mimeType });
  }
  for (const item of candidates) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    let base64 = typeof obj.imageBase64 === 'string' ? obj.imageBase64.trim() : '';
    let mimeType = typeof obj.mimeType === 'string' ? obj.mimeType.trim().toLowerCase() : '';
    const dataUrl = typeof obj.dataUrl === 'string' ? obj.dataUrl : '';
    if (!base64 && dataUrl.startsWith('data:')) {
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
      if (match) {
        mimeType = mimeType || match[1].toLowerCase();
        base64 = match[2].trim();
      }
    }
    if (!base64) continue;
    if (!mimeType) mimeType = 'image/jpeg';
    if (mimeType === 'image/jpg') mimeType = 'image/jpeg';
    out.push({ imageBase64: base64, mimeType });
  }
  return out;
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          route: { type: 'string', enum: ROUTES },
          shift: { type: 'string', enum: ['오전', '오후'] },
          order: { type: 'string', description: '순번 두 자리 (예: 01)' },
          driver: { type: 'string', description: '기사 성명 (한글 그대로)' },
          car: { type: 'string', description: '차량번호 숫자 4자리 (예: 4566)' },
          trips: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string', description: '회차 이름 (예: 1회차)' },
                start: { type: 'string', description: '출발 시각 HH:MM (없으면 빈 문자열)' },
                end: { type: 'string', description: '도착·종료 시각 HH:MM (없으면 빈 문자열)' },
              },
              required: ['label', 'start', 'end'],
            },
          },
        },
        required: ['route', 'shift', 'order', 'driver', 'car', 'trips'],
      },
    },
  },
  required: ['rows'],
} as const;

function buildPrompt(date: string, routeHint: string): string {
  const hint = routeHint
    ? `이번 판독에서는 ${routeHint} 노선만 추출하세요.`
    : '사진에 나오는 9500번·1000번·1400번·1500번 노선을 모두 추출하세요.';
  return [
    `첨부한 사진은 마니버스 버스의 배차표입니다. 대상 날짜는 ${date} 입니다.`,
    '사진은 두 종류일 수 있습니다.',
    '- 승무지시서: 노선(1000·1400·1500·9500)마다 오전·오후 칸에 [순번, 차량번호, 성명] 표가 있습니다.',
    '- 회차 시간표: 노선·오전/오후마다 [순번, 차량번호, 성명, 1회차, 2회차, ...] 표가 있습니다. 회차 칸에는 시각 두 개가 위아래로 쌓여 있고, 위가 출발 시각(start), 아래가 도착(종료) 시각(end)입니다.',
    hint,
    '두 사진을 노선·근무(오전/오후)·순번으로 짝지어 한 줄(row)로 합치세요. 승무지시서의 차량번호·성명과 회차 시간표의 차량번호·성명이 같은지 확인하고, 다르면 두 사진 중 더 최신 정보처럼 보이는 쪽을 따르지 말고 승무지시서의 차량번호·성명을 기준으로 하되 시각은 회차 시간표에서 가져오세요.',
    '규칙:',
    '1) 이미지에 실제로 적힌 내용만 추출하고, 비어 있는 칸이나 번호 없는 빈 줄은 넣지 마세요. 절대 지어내지 마세요.',
    '2) route 는 "9500번"·"1000번"·"1400번"·"1500번" 중 하나로 적으세요.',
    '3) shift 는 "오전" 또는 "오후"만 적으세요.',
    '4) order 는 두 자리 순번(01, 02, ...)으로 적으세요.',
    '5) car 는 숫자만 적으세요 (예: 4566). "호"는 빼세요.',
    '6) 성명은 사진에 적힌 한글 이름을 그대로 옮기세요.',
    '7) 회차 시각은 사진에 적힌 그대로 24시간 HH:MM 형식으로 적으세요 (예: 05:00, 24:10). 회차 시간표가 없으면 trips 는 빈 배열로 두세요.',
    '8) 각 회차의 label 은 "1회차", "2회차" 처럼 적으세요.',
    '결과는 JSON 객체 {"rows": [...]} 하나만 반환하세요.',
  ].join('\n');
}

interface GeminiResult {
  status: number;
  text: string;
  errorMessage: string;
  model: string;
}

async function callGeminiOnce(
  model: string,
  apiKey: string,
  prompt: string,
  images: ImagePart[],
): Promise<GeminiResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const parts: Array<Record<string, unknown>> = images.map((image) => ({
    inlineData: { mimeType: image.mimeType, data: image.imageBase64 },
  }));
  parts.push({ text: prompt });
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        thinkingConfig: { thinkingBudget: model.includes('lite') ? 2048 : 0 },
      },
    }),
  });
  const raw = await response.text();
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string; status?: string } };
      if (parsed.error?.message) message = `${parsed.error.status ?? response.status}: ${parsed.error.message}`;
    } catch {
      // 본문이 JSON 이 아니면 상태 코드만
    }
    return { status: response.status, text: '', errorMessage: message, model };
  }
  let text = '';
  try {
    const parsed = JSON.parse(raw) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    text = (parsed.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? '')
      .join('')
      .trim();
  } catch {
    text = '';
  }
  return { status: response.status, text, errorMessage: '', model };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  try {
    // 1) 호출자 확인 — 로그인한 관리자만 판독할 수 있다.
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) return json({ error: 'missing authorization' }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return json({ error: 'unauthorized' }, 401);

    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('role')
      .eq('id', userData.user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || profile.role !== 'admin') return json({ error: 'forbidden' }, 403);

    if (!geminiApiKey) {
      return json({ error: 'AI 판독 설정이 준비되지 않았어요. (GEMINI_API_KEY 미설정)' }, 500);
    }

    // 2) 입력 확인
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return json({ error: '날짜 형식이 올바르지 않아요. (YYYY-MM-DD)' }, 400);
    }
    const routeHintRaw = typeof body.routeHint === 'string' ? body.routeHint.trim() : '';
    const routeHint = ROUTES.includes(routeHintRaw) ? routeHintRaw : '';
    const images = normalizeImages(body);
    if (images.length === 0) return json({ error: '판독할 배차표 사진이 없어요.' }, 400);
    if (images.length > MAX_IMAGES) {
      return json({ error: `사진은 최대 ${MAX_IMAGES}장까지 분석할 수 있어요.` }, 400);
    }
    let total = 0;
    for (const image of images) {
      if (!ALLOWED_MIME.has(image.mimeType)) {
        return json({ error: 'JPG · PNG · WEBP 이미지만 분석할 수 있어요.' }, 400);
      }
      if (image.imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return json({ error: '사진 용량이 너무 커요. 사진을 줄여 다시 시도해 주세요.' }, 413);
      }
      total += image.imageBase64.length;
    }
    if (total > MAX_TOTAL_CHARS) {
      return json({ error: '사진 용량이 너무 커요. 장수를 줄여 다시 시도해 주세요.' }, 413);
    }

    // 3) Gemini Vision 호출 (모델이 없으면 404 일 때만 다음 Flash 모델로)
    const prompt = buildPrompt(date, routeHint);
    const models = Array.from(new Set([primaryModel, ...fallbackModels].filter(Boolean)));
    let result: GeminiResult | null = null;
    for (const model of models) {
      const attempt = await callGeminiOnce(model, geminiApiKey, prompt, images);
      result = attempt;
      if (attempt.status === 404) continue;
      break;
    }
    if (!result) return json({ error: 'AI 판독 모델을 찾지 못했어요.' }, 502);
    if (result.status < 200 || result.status >= 300) {
      const quota = result.status === 429 ? ' 잠시 후 다시 시도해 주세요.' : '';
      return json(
        { error: `AI 판독에 실패했어요. 기존 배차표는 그대로 유지됩니다. (${result.errorMessage})${quota}` },
        502,
      );
    }
    if (!result.text) {
      return json({ error: 'AI 판독 결과가 비어 있어요. 기존 배차표는 그대로 유지됩니다.' }, 422);
    }

    // 4) JSON 해석 — 실패하면 기존 배차표를 건드리지 않도록 오류로 끝낸다.
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.text);
    } catch {
      return json({ error: 'AI 판독 결과를 해석하지 못했어요. 기존 배차표는 그대로 유지됩니다.' }, 422);
    }
    const rows = (parsed as { rows?: unknown })?.rows;
    if (!Array.isArray(rows) || rows.length === 0) {
      return json({ error: '사진에서 배차 정보를 찾지 못했어요. 기존 배차표는 그대로 유지됩니다.' }, 422);
    }

    const warnings: string[] = [];
    if (images.length === 1) warnings.push('사진 1장만 분석했어요. 회차 시간표 사진도 함께 올리면 시각까지 읽어요.');
    return json({ ok: true, model: result.model, date, rows, warnings });
  } catch (error) {
    console.error('[parse-dispatch-image] 오류:', error instanceof Error ? error.message : error);
    return json({ error: '사진 판독 중 오류가 발생했어요. 기존 배차표는 그대로 유지됩니다.' }, 500);
  }
});
