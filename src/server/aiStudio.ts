import { GoogleGenAI, Modality, createPartFromUri, type Part } from '@google/genai';
import type Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { DomainError, getDeskPayload, requireActor, requireOfficeMembership } from './domain.ts';

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new DomainError(
      503,
      'GEMINI_KEY_MISSING',
      'GEMINI_API_KEY is not configured in server secrets.'
    );
  }
  return key;
}

function createStandardAi(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function createBetaAi(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function sanitizeUpstreamError(err: unknown, fallback: string): DomainError {
  if (err instanceof DomainError) return err;
  const msg = err instanceof Error ? err.message : String(err);
  const statusMatch = msg.match(/\b(400|401|402|403|404|429|500|503)\b/);
  const status = statusMatch ? Number(statusMatch[1]) : 502;
  const isBillingOrPerm =
    status === 402 ||
    status === 403 ||
    /billing|paid|permission|tier|quota|not enabled|forbidden/i.test(msg);
  const safeMsg = isBillingOrPerm
    ? `This Gemini capability requires an enabled paid API key or active quota (${msg.slice(0, 180)}).`
    : `${fallback}: ${msg.slice(0, 220)}`;
  return new DomainError(status === 401 || status === 403 ? status : 502, 'GEMINI_API_ERROR', safeMsg, {
    retryable: true,
  });
}

// 1. Calibrated Decisions API (gemini-decision-1)
export async function runDecisionEvaluation(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    subjectText?: string;
    threadId?: string | null;
    noulPrompt?: string;
    choicePrompt?: string;
    choiceOptions?: Record<string, string>;
    scorePrompt?: string;
    scoreCriteria?: string[];
  }
) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey);
  const desk = getDeskPayload(db, office.id, actor.id);

  let contextText = (body.subjectText || '').trim().slice(0, 12000);
  if (!contextText && body.threadId) {
    const th = desk.threads.find((item) => item.id === body.threadId);
    if (th) {
      contextText = [
        `Office: ${office.name} (${office.timezone})`,
        `Contact: ${th.contact.name} (${th.contact.email})`,
        `Opportunity: ${th.opportunity?.title || 'Inquiry'} · Stage: ${th.opportunity?.stage || 'Qualified'}`,
        `Messages:`,
        ...th.messages.map((m) => `[${m.direction}] ${m.senderName}: ${m.body}`),
      ].join('\n');
    }
  }
  if (!contextText) {
    throw new DomainError(400, 'MISSING_INPUT', 'Provide subject text or select a conversation to evaluate.');
  }

  const choiceCriteria: Record<string, string> =
    body.choiceOptions && Object.keys(body.choiceOptions).length >= 2
      ? body.choiceOptions
      : {
          vip_concierge: 'High-value lead needing immediate senior calendar scheduling and concierge follow-up',
          staff_handoff: 'Standard booking or prep request ready to hand off to an assigned operator',
          general_triage: 'General question or incomplete info requiring a polite clarifying reply first',
        };

  const scoreCriteria =
    Array.isArray(body.scoreCriteria) && body.scoreCriteria.length >= 2
      ? body.scoreCriteria.slice(0, 10)
      : [
          '1 - Low urgency informational inquiry',
          '2 - Routine request within 48 hours',
          '3 - Active opportunity needing same-day reply',
          '4 - Time-sensitive slot negotiation or high-value deal',
          '5 - Critical escalation or competing offer conflict risk',
        ];

  try {
    const betaAi = createBetaAi();
    const response = await betaAi.decisions.create({
      model: 'models/gemini-decision-1',
      input: contextText,
      questions: {
        escalate: {
          type: 'noul',
          instructions:
            (body.noulPrompt || '').trim() ||
            'Should this request be escalated for immediate priority manager attention today?',
          criteria: {
            true_description: 'Contains urgent scheduling, revenue stakes, dissatisfaction, or blocking risk',
            false_description: 'Can be handled through standard queued follow-up',
          },
        },
        routing: {
          type: 'choice',
          instructions:
            (body.choicePrompt || '').trim() ||
            'Select the best operational handling track for this request.',
          criteria: choiceCriteria,
        },
        priority_score: {
          type: 'score',
          instructions:
            (body.scorePrompt || '').trim() ||
            'Rate overall operational priority from level 0 (lowest) to highest rubric level.',
          criteria: scoreCriteria,
        },
      },
    });
    return {
      model: 'gemini-decision-1',
      officeId: office.id,
      answers: response.answers || {},
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Decisions API evaluation failed');
  }
}

// 2. Genie 4 Interactive World Ephemeral Token Mint (models/genie-4)
export async function createGenieSession(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined
) {
  const actor = requireActor(db, actorIdHeader);
  requireOfficeMembership(db, actor.id, officeKey);

  try {
    const betaAi = createBetaAi();
    const interaction = await betaAi.interactions.create({
      model: 'models/genie-4',
      api_version: 'v1beta',
    });
    const tokenRes = await betaAi.interactions.authTokens.create(interaction.id, {
      api_version: 'v1beta',
    });
    return {
      interactionId: interaction.id,
      authToken: tokenRes.auth_token || '',
      expiresAt: tokenRes.expires_at || '',
      model: 'models/genie-4',
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Failed to initialize Genie 4 live world session');
  }
}

// 3. Document & File Analysis (.pdf, .docx, .xlsx, .pptx, .csv, .txt) via gemini-4-hydrogen
export async function analyzeUploadedDocument(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    fileName?: string;
    mimeType?: string;
    base64Data?: string;
    prompt?: string;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey);

  const fileName = (body.fileName || 'document.pdf').slice(0, 160);
  const mimeType = (body.mimeType || 'application/pdf').slice(0, 120);
  const base64Data = (body.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  const prompt =
    (body.prompt || '').trim().slice(0, 4000) ||
    'Analyze this uploaded document thoroughly: extract key facts, dates, metrics, stakeholders, risks, and clear recommended action items.';

  if (!base64Data) {
    throw new DomainError(400, 'MISSING_FILE', 'Upload a document (.pdf, .docx, .xlsx, .pptx, .csv, or .txt) first.');
  }

  const bytes = Buffer.from(base64Data, 'base64');
  if (bytes.length > 35 * 1024 * 1024) {
    throw new DomainError(413, 'FILE_TOO_LARGE', 'Maximum supported document size is 35 MB.');
  }

  const ai = createStandardAi();
  let tempPath: string | null = null;
  let uploadedFileName: string | null = null;

  try {
    let filePart: Part;
    if (bytes.length <= 12 * 1024 * 1024) {
      filePart = {
        inlineData: {
          mimeType,
          data: base64Data,
        },
      };
    } else {
      const safeExt = path.extname(fileName).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
      tempPath = path.join(os.tmpdir(), `kis-doc-${crypto.randomUUID()}${safeExt}`);
      await fs.writeFile(tempPath, bytes);
      const uploaded = await ai.files.upload({
        file: tempPath,
        config: { mimeType, displayName: fileName },
      });
      uploadedFileName = uploaded.name || null;
      if (!uploaded.uri) {
        throw new Error('File upload did not return a valid URI.');
      }
      filePart = createPartFromUri(uploaded.uri, uploaded.mimeType || mimeType);
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [
        {
          role: 'user',
          parts: [
            filePart,
            {
              text: `Workspace context: Keep IT Simple (${office.name}, ${office.timezone}). File name: ${fileName}.\n\nUser request: ${prompt}`,
            },
          ],
        },
      ],
    });

    return {
      model: 'gemini-4-hydrogen',
      fileName,
      mimeType,
      analysis: response.text || 'No analysis returned.',
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Document analysis failed');
  } finally {
    if (tempPath) {
      await fs.unlink(tempPath).catch(() => {});
    }
    if (uploadedFileName) {
      await ai.files.delete({ name: uploadedFileName }).catch(() => {});
    }
  }
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

// 4. Smart Multimodal Semantic Search & Match (gemini-embedding-2)
export async function runSemanticMatch(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    queryText?: string;
    mediaBase64?: string;
    mediaMimeType?: string;
    customCandidates?: Array<{ id: string; title: string; body: string }>;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey);
  const desk = getDeskPayload(db, office.id, actor.id);

  const queryText = (body.queryText || '').trim().slice(0, 4000);
  const mediaBase64 = (body.mediaBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  const mediaMimeType = (body.mediaMimeType || '').trim();

  if (!queryText && !mediaBase64) {
    throw new DomainError(400, 'MISSING_QUERY', 'Enter search text or attach an image/audio reference to match.');
  }

  const candidates: Array<{ id: string; kind: string; title: string; text: string }> = [
    ...desk.threads.map((th) => ({
      id: th.id,
      kind: 'thread',
      title: `${th.contact.name} (${th.opportunity?.title || 'Thread'})`,
      text: `${th.contact.name} — ${th.opportunity?.title || ''} — ${th.messages.map((m) => m.body).join(' ')}`,
    })),
    ...desk.tasks.map((tk) => ({
      id: tk.id,
      kind: 'task',
      title: `Task: ${tk.title}`,
      text: `Task assigned to ${tk.assigneeName}: ${tk.title} (${tk.status})`,
    })),
    ...(Array.isArray(body.customCandidates)
      ? body.customCandidates.slice(0, 10).map((c) => ({
          id: String(c.id || crypto.randomUUID()),
          kind: 'custom',
          title: String(c.title || 'Custom Note').slice(0, 120),
          text: String(c.body || '').slice(0, 2000),
        }))
      : []),
  ];

  if (candidates.length === 0) {
    return { model: 'gemini-embedding-2', matches: [] };
  }

  try {
    const ai = createStandardAi();
    const queryParts: Part[] = [];
    if (queryText) queryParts.push({ text: queryText });
    if (mediaBase64 && mediaMimeType) {
      queryParts.push({ inlineData: { mimeType: mediaMimeType, data: mediaBase64 } });
    }

    const queryEmbedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: [{ role: 'user', parts: queryParts }],
    });
    const queryVec = queryEmbedRes.embeddings?.[0]?.values || [];
    if (queryVec.length === 0) {
      throw new Error('Embedding model returned empty query vector.');
    }

    const candEmbedRes = await ai.models.embedContent({
      model: 'gemini-embedding-2',
      contents: candidates.map((c) => ({ role: 'user', parts: [{ text: c.text }] })),
    });

    const scored = candidates
      .map((cand, idx) => {
        const vec = candEmbedRes.embeddings?.[idx]?.values || [];
        const score = cosineSimilarity(queryVec, vec);
        return {
          id: cand.id,
          kind: cand.kind,
          title: cand.title,
          snippet: cand.text.slice(0, 180),
          similarity: Number(score.toFixed(4)),
        };
      })
      .sort((a, b) => b.similarity - a.similarity);

    return {
      model: 'gemini-embedding-2',
      officeId: office.id,
      dimensions: queryVec.length,
      matches: scored,
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Semantic embedding search failed');
  }
}

// 5. Multi-Turn Chatbot + Search & Maps Grounding
const ALLOWED_CHAT_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

export async function runStudioChat(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    model?: string;
    systemInstruction?: string;
    history?: Array<{ role: 'user' | 'model'; text: string }>;
    message?: string;
    includeOfficeContext?: boolean;
    groundingMode?: 'none' | 'search' | 'maps';
    latitude?: number;
    longitude?: number;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  const { office } = requireOfficeMembership(db, actor.id, officeKey);
  const desk = getDeskPayload(db, office.id, actor.id);

  const requestedModel = (body.model || 'gemini-4-hydrogen').trim();
  const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : 'gemini-4-hydrogen';
  const message = (body.message || '').trim().slice(0, 8000);
  if (!message) {
    throw new DomainError(400, 'EMPTY_MESSAGE', 'Enter a message to send.');
  }

  const baseSystem =
    (body.systemInstruction || '').trim().slice(0, 4000) ||
    `You are an expert operations and agency strategist working inside Keep IT Simple for ${office.name} (${office.timezone}, currency ${office.currency}). Be concise, accurate, and practical.`;

  const officeContextBlock = body.includeOfficeContext
    ? `\n\nLive Office State:\n- Open threads: ${desk.threads.map((th) => `${th.contact.name} (${th.status}, ${th.lastMessagePreview.slice(0, 80)})`).join('; ')}\n- Open tasks: ${desk.tasks.filter((tk) => tk.status === 'open').map((tk) => `${tk.title} -> ${tk.assigneeName}`).join('; ')}`
    : '';

  const groundingMode = body.groundingMode || 'none';

  try {
    const ai = createStandardAi();
    const formattedHistory = (Array.isArray(body.history) ? body.history : [])
      .slice(-16)
      .filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({
        role: m.role,
        parts: [{ text: m.text.slice(0, 8000) }],
      }));

    if (groundingMode === 'search' || groundingMode === 'maps') {
      const effectiveModel = 'gemini-4-hydrogen';
      const tools = groundingMode === 'search' ? [{ googleSearch: {} }] : [{ googleMaps: {} }];
      const hasCoords =
        groundingMode === 'maps' &&
        typeof body.latitude === 'number' &&
        typeof body.longitude === 'number' &&
        Number.isFinite(body.latitude) &&
        Number.isFinite(body.longitude);

      const response = await ai.models.generateContent({
        model: effectiveModel,
        contents: [
          ...formattedHistory,
          { role: 'user', parts: [{ text: message }] },
        ],
        config: {
          systemInstruction: baseSystem + officeContextBlock,
          tools,
          ...(hasCoords
            ? {
                toolConfig: {
                  retrievalConfig: {
                    latLng: { latitude: body.latitude, longitude: body.longitude },
                  },
                },
              }
            : {}),
        },
      });

      const meta = response.candidates?.[0]?.groundingMetadata;
      const chunks = meta?.groundingChunks || [];
      const searchSources: Array<{ title: string; uri: string }> = [];
      const mapSources: Array<{ title: string; uri: string; snippets: string[] }> = [];

      for (const ch of chunks) {
        if (ch.web?.uri) {
          searchSources.push({
            title: ch.web.title || ch.web.uri,
            uri: ch.web.uri,
          });
        }
        if (ch.maps?.uri) {
          const snippets = (ch.maps.placeAnswerSources?.reviewSnippets || [])
            .map((s) => s.review || s.title || '')
            .filter(Boolean);
          mapSources.push({
            title: ch.maps.title || 'Google Maps Place',
            uri: ch.maps.uri,
            snippets,
          });
        }
      }

      return {
        model: effectiveModel,
        reply: response.text || '',
        searchSources,
        mapSources,
        webSearchQueries: meta?.webSearchQueries || [],
      };
    }

    const chat = ai.chats.create({
      model,
      history: formattedHistory,
      config: {
        systemInstruction: baseSystem + officeContextBlock,
      },
    });
    const res = await chat.sendMessage({ message });
    return {
      model,
      reply: res.text || '',
      searchSources: [],
      mapSources: [],
      webSearchQueries: [],
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Gemini chat request failed');
  }
}

// 6. Lyria 3 Music Generation (lyria-3-clip-preview / lyria-3-pro-preview)
export async function generateLyriaMusic(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    prompt?: string;
    mode?: 'clip' | 'pro';
    imageBase64?: string;
    imageMimeType?: string;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  requireOfficeMembership(db, actor.id, officeKey);

  const prompt = (body.prompt || '').trim().slice(0, 2000);
  if (!prompt) {
    throw new DomainError(400, 'MISSING_PROMPT', 'Describe the music mood, genre, BPM, or instruments first.');
  }

  const model = body.mode === 'pro' ? 'lyria-3-pro-preview' : 'lyria-3-clip-preview';
  const parts: Part[] = [{ text: prompt }];
  const imageBase64 = (body.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (imageBase64 && body.imageMimeType) {
    parts.push({ inlineData: { mimeType: body.imageMimeType, data: imageBase64 } });
  }

  try {
    const ai = createStandardAi();
    const response = await ai.models.generateContentStream({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        responseModalities: [Modality.AUDIO, Modality.TEXT],
      },
    });

    const audioChunks: Buffer[] = [];
    let audioMimeType = 'audio/mpeg';
    const textChunks: string[] = [];

    for await (const chunk of response) {
      const candParts = chunk.candidates?.[0]?.content?.parts || [];
      for (const p of candParts) {
        if (p.text) textChunks.push(p.text);
        if (p.inlineData?.data) {
          audioMimeType = p.inlineData.mimeType || audioMimeType;
          audioChunks.push(Buffer.from(p.inlineData.data, 'base64'));
        }
      }
    }

    if (audioChunks.length === 0) {
      throw new Error('Lyria returned no audio chunks.');
    }

    const mergedBase64 = Buffer.concat(audioChunks).toString('base64');
    return {
      model,
      audioMimeType,
      audioDataUrl: `data:${audioMimeType};base64,${mergedBase64}`,
      lyrics: textChunks.join('').trim(),
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Lyria music generation failed');
  }
}

// 7. Omni Flash Text-to-Video & Image-to-Video (gemini-omni-1.2-flash)
export async function generateOmniVideo(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    prompt?: string;
    aspectRatio?: '16:9' | '9:16';
    imageBase64?: string;
    imageMimeType?: string;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  requireOfficeMembership(db, actor.id, officeKey);

  const prompt = (body.prompt || '').trim().slice(0, 2000);
  if (!prompt) {
    throw new DomainError(400, 'MISSING_PROMPT', 'Describe the video motion or scene first.');
  }
  const aspectRatio = body.aspectRatio === '9:16' ? '9:16' : '16:9';
  const imageBase64 = (body.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  const imageMimeType = (body.imageMimeType || 'image/png').trim();

  try {
    const ai = createStandardAi();
    const input = imageBase64
      ? [
          { type: 'text' as const, text: prompt },
          { type: 'image' as const, data: imageBase64, mime_type: imageMimeType },
        ]
      : prompt;

    const interaction = await ai.interactions.create({
      model: 'gemini-omni-1.2-flash',
      input,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        delivery: 'inline',
      },
    });

    const outputs = (interaction as unknown as { outputs?: Array<Record<string, unknown>> }).outputs || [];
    for (const out of outputs) {
      if (out.type === 'video') {
        const mime = String(out.mime_type || 'video/mp4');
        if (typeof out.data === 'string' && out.data) {
          return {
            model: 'gemini-omni-1.2-flash',
            aspectRatio,
            videoDataUrl: `data:${mime};base64,${out.data}`,
          };
        }
        if (typeof out.uri === 'string' && out.uri) {
          return {
            model: 'gemini-omni-1.2-flash',
            aspectRatio,
            videoDataUrl: out.uri,
          };
        }
      }
    }
    throw new Error('Omni Flash completed without returning a video output.');
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Video generation failed');
  }
}

// 8. Pre-recorded Audio Transcription (gemini-3.5-transcribe)
export async function transcribeAudioFile(
  db: Database.Database,
  officeKey: string,
  actorIdHeader: string | undefined,
  body: {
    base64Data?: string;
    mimeType?: string;
    fileName?: string;
  }
) {
  const actor = requireActor(db, actorIdHeader);
  requireOfficeMembership(db, actor.id, officeKey);

  const base64Data = (body.base64Data || '').replace(/^data:[^;]+;base64,/, '').trim();
  const mimeType = (body.mimeType || 'audio/mp3').trim();
  if (!base64Data) {
    throw new DomainError(400, 'MISSING_AUDIO', 'Upload an audio file (.mp3, .wav, .webm, .m4a) first.');
  }

  try {
    const ai = createStandardAi();
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: base64Data } },
            { text: 'Transcribe this audio verbatim with accurate punctuation and speaker breaks if audible.' },
          ],
        },
      ],
    });
    return {
      model: 'gemini-3.5-transcribe',
      fileName: body.fileName || 'recording',
      transcript: response.text || '',
    };
  } catch (err) {
    throw sanitizeUpstreamError(err, 'Audio transcription failed');
  }
}

// 9. Live WebSocket Bridges (/ws/live for gemini-4-live, /ws/transcribe for gemini-3.5-transcribe-live)
export function attachLiveWebSockets(server: import('node:http').Server) {
  const liveWss = new WebSocketServer({ noServer: true });
  const transcribeWss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath === '/ws/live') {
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        handleLiveVoiceSocket(ws).catch((err) => {
          console.error('[ws/live error]', err);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: err instanceof Error ? err.message : 'Live session error' }));
            ws.close();
          }
        });
      });
    } else if (urlPath === '/ws/transcribe') {
      transcribeWss.handleUpgrade(request, socket, head, (ws) => {
        handleLiveTranscribeSocket(ws).catch((err) => {
          console.error('[ws/transcribe error]', err);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: err instanceof Error ? err.message : 'Live transcribe error' }));
            ws.close();
          }
        });
      });
    }
    // Leave other upgrade paths (such as Vite HMR) untouched
  });
}

async function handleLiveVoiceSocket(ws: WebSocket) {
  let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

  try {
    const betaAi = createBetaAi();
    session = await betaAi.live.connect({
      model: 'gemini-4-live',
      config: {
        responseModalities: [Modality.AUDIO],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction:
          'You are the Keep IT Simple voice concierge. Speak clearly, naturally, and concisely in either English or Bengali depending on the user.',
      },
      callbacks: {
        onopen: () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ready', model: 'gemini-4-live' }));
          }
        },
        onmessage: (msg) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              ws.send(
                JSON.stringify({
                  type: 'audio',
                  data: part.inlineData.data,
                  mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                })
              );
            }
          }
          if (msg.serverContent?.inputTranscription?.text) {
            ws.send(JSON.stringify({ type: 'input_transcript', text: msg.serverContent.inputTranscription.text }));
          }
          if (msg.serverContent?.outputTranscription?.text) {
            ws.send(JSON.stringify({ type: 'output_transcript', text: msg.serverContent.outputTranscription.text }));
          }
          if (msg.serverContent?.interrupted) {
            ws.send(JSON.stringify({ type: 'interrupted' }));
          }
          if (msg.serverContent?.turnComplete) {
            ws.send(JSON.stringify({ type: 'turn_complete' }));
          }
        },
        onerror: (e) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: e.message || 'Live voice connection error' }));
          }
        },
        onclose: () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'closed' }));
            ws.close();
          }
        },
      },
    });
  } catch (err) {
    const safe = sanitizeUpstreamError(err, 'Unable to open Gemini Live voice session');
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'error', message: safe.message }));
      ws.close();
    }
    return;
  }

  ws.on('message', (raw) => {
    if (!session) return;
    try {
      const payload = JSON.parse(raw.toString()) as { type?: string; data?: string; text?: string };
      if (payload.type === 'audio' && payload.data) {
        session.sendRealtimeInput({
          media: {
            data: payload.data,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } else if (payload.type === 'text' && payload.text) {
        session.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: payload.text.slice(0, 4000) }] }],
          turnComplete: true,
        });
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  const cleanup = () => {
    try {
      session?.close();
    } catch {
      // Ignore close errors
    }
    session = null;
  };
  ws.on('close', cleanup);
  ws.on('error', cleanup);
}

async function handleLiveTranscribeSocket(ws: WebSocket) {
  let session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;

  try {
    const betaAi = createBetaAi();
    session = await betaAi.live.connect({
      model: 'gemini-3.5-transcribe-live',
      config: {
        responseModalities: [Modality.TEXT],
      },
      callbacks: {
        onopen: () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ready', model: 'gemini-3.5-transcribe-live' }));
          }
        },
        onmessage: (msg) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.text) {
              ws.send(JSON.stringify({ type: 'transcript', text: part.text }));
            }
          }
          if (msg.serverContent?.turnComplete) {
            ws.send(JSON.stringify({ type: 'turn_complete' }));
          }
        },
        onerror: (e) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: e.message || 'Live transcription error' }));
          }
        },
        onclose: () => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'closed' }));
            ws.close();
          }
        },
      },
    });
  } catch (err) {
    const safe = sanitizeUpstreamError(err, 'Unable to open Gemini Live transcription session');
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'error', message: safe.message }));
      ws.close();
    }
    return;
  }

  ws.on('message', (raw) => {
    if (!session) return;
    try {
      const payload = JSON.parse(raw.toString()) as { type?: string; data?: string };
      if (payload.type === 'audio' && payload.data) {
        session.sendRealtimeInput({
          media: {
            data: payload.data,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      }
    } catch {
      // Ignore malformed client frames
    }
  });

  const cleanup = () => {
    try {
      session?.close();
    } catch {
      // Ignore close errors
    }
    session = null;
  };
  ws.on('close', cleanup);
  ws.on('error', cleanup);
}
