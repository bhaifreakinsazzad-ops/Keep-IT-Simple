import { useCallback, useEffect, useRef, useState } from 'react';
import { GoogleGenAI, InteractionWebRTCTransport, type InteractionWebRTCConnection } from '@google/genai';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  AudioLines,
  Cloud,
  Compass,
  ExternalLink,
  FileText,
  Film,
  Gamepad2,
  Globe,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Mic,
  MicOff,
  Music,
  Scale,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { DeskPayload, Language, ThreadSummary } from '../shared/types.ts';
import {
  analyzeDocumentApi,
  createGenieSessionApi,
  evaluateDecisionApi,
  generateMusicApi,
  generateVideoApi,
  semanticSearchApi,
  studioChatApi,
  transcribeAudioApi,
  type DecisionEvaluationResult,
} from '../lib/api.ts';
import {
  deleteCloudAiLog,
  loadCloudAiLogs,
  loadCloudWorkspaces,
  saveCloudAiLog,
  saveCloudWorkspace,
  signInWithGoogleCloud,
  signOutCloud,
  type CloudAiLogItem,
  type CloudWorkspaceSnapshot,
} from '../lib/firebase.ts';

type StudioTab = 'chat' | 'decisions' | 'docs' | 'voice' | 'media' | 'cloud';

interface GeminiCapabilitiesHubProps {
  lang: Language;
  desk: DeskPayload;
  actorId: string;
  cloudUser: FirebaseUser | null;
  initialTab?: StudioTab;
  onSelectThreadToDesk: (thread: ThreadSummary) => void;
  onRestoreCloudDraft: (docTitle: string, content: string) => void;
  onReturnToDesk: () => void;
}

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string; name: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve({
        base64,
        mimeType: file.type || 'application/octet-stream',
        name: file.name,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function int16ToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(new ArrayBuffer(int16.length * 4));
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function GeminiCapabilitiesHub({
  lang,
  desk,
  actorId,
  cloudUser,
  initialTab = 'chat',
  onSelectThreadToDesk,
  onRestoreCloudDraft,
  onReturnToDesk,
}: GeminiCapabilitiesHubProps) {
  const [tab, setTab] = useState<StudioTab>(initialTab);

  // === Tab 1: Chatbot + Search & Maps Grounding ===
  const [chatModel, setChatModel] = useState('gemini-4-hydrogen');
  const [chatSystem, setChatSystem] = useState(
    'You are an executive agency strategist inside Keep IT Simple. Give crisp, practical answers grounded in real schedules and workflows.'
  );
  const [groundingMode, setGroundingMode] = useState<'none' | 'search' | 'maps'>('none');
  const [includeOfficeCtx, setIncludeOfficeCtx] = useState(true);
  const [mapsLat, setMapsLat] = useState('23.8103');
  const [mapsLng, setMapsLng] = useState('90.4125');
  const [chatInput, setChatInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<
    Array<{
      role: 'user' | 'model';
      text: string;
      modelUsed?: string;
      searchSources?: Array<{ title: string; uri: string }>;
      mapSources?: Array<{ title: string; uri: string; snippets: string[] }>;
    }>
  >([]);

  // === Tab 2: Decisions & Multimodal Semantic Search ===
  const [decisionThreadId, setDecisionThreadId] = useState<string>(desk.threads[0]?.id || '');
  const [decisionCustomText, setDecisionCustomText] = useState('');
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionResult, setDecisionResult] = useState<DecisionEvaluationResult | null>(null);

  const [semQuery, setSemQuery] = useState('');
  const [semMedia, setSemMedia] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [semBusy, setSemBusy] = useState(false);
  const [semError, setSemError] = useState<string | null>(null);
  const [semMatches, setSemMatches] = useState<
    Array<{ id: string; kind: string; title: string; snippet: string; similarity: number }>
  >([]);

  // === Tab 3: Documents & Audio Transcription ===
  const [docFile, setDocFile] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [docPrompt, setDocPrompt] = useState('Summarize key obligations, dates, pricing, and next office actions.');
  const [docBusy, setDocBusy] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docAnalysis, setDocAnalysis] = useState('');

  const [audioFile, setAudioFile] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioTranscript, setAudioTranscript] = useState('');

  const [liveTransActive, setLiveTransActive] = useState(false);
  const [liveTransText, setLiveTransText] = useState('');
  const [liveTransError, setLiveTransError] = useState<string | null>(null);
  const liveTransCleanupRef = useRef<(() => void) | null>(null);

  // === Tab 4: Live Voice Conversation (gemini-4-live) ===
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceLog, setVoiceLog] = useState<Array<{ speaker: 'You' | 'Concierge'; text: string }>>([]);
  const [voiceTextTurn, setVoiceTextTurn] = useState('');
  const voiceWsRef = useRef<WebSocket | null>(null);
  const voiceCleanupRef = useRef<(() => void) | null>(null);

  // === Tab 5: Media & Genie 4 Worlds ===
  const [musicPrompt, setMusicPrompt] = useState('Warm acoustic morning ambient lo-fi guitar with gentle Rhodes piano, 82 BPM');
  const [musicMode, setMusicMode] = useState<'clip' | 'pro'>('clip');
  const [musicImage, setMusicImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [musicBusy, setMusicBusy] = useState(false);
  const [musicError, setMusicError] = useState<string | null>(null);
  const [musicResult, setMusicResult] = useState<{ audioDataUrl: string; lyrics: string; model: string } | null>(null);

  const [videoPrompt, setVideoPrompt] = useState('Sunlit glass desk beside a quiet river in Dhaka, morning light beams gliding across paper blueprints');
  const [videoAspect, setVideoAspect] = useState<'16:9' | '9:16'>('16:9');
  const [videoImage, setVideoImage] = useState<{ base64: string; mimeType: string; name: string } | null>(null);
  const [videoBusy, setVideoBusy] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [videoResult, setVideoResult] = useState<{ videoDataUrl: string; model: string } | null>(null);

  const [genieSetup, setGenieSetup] = useState('Interactive sunlit studio courtyard overlooking a calm riverfront terrace, warm morning light, walkable paths');
  const [genieStatus, setGenieStatus] = useState<'idle' | 'connecting' | 'running'>('idle');
  const [genieActionText, setGenieActionText] = useState('');
  const [genieError, setGenieError] = useState<string | null>(null);
  const genieVideoRef = useRef<HTMLVideoElement | null>(null);
  const genieConnRef = useRef<InteractionWebRTCConnection | null>(null);

  // === Tab 6: Cloud Auth & Firestore Sync ===
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudNotice, setCloudNotice] = useState<string | null>(null);
  const [cloudWorkspaces, setCloudWorkspaces] = useState<CloudWorkspaceSnapshot[]>([]);
  const [cloudLogs, setCloudLogs] = useState<CloudAiLogItem[]>([]);

  const refreshCloudData = useCallback(async () => {
    if (!cloudUser) {
      setCloudWorkspaces([]);
      setCloudLogs([]);
      return;
    }
    try {
      const [ws, logs] = await Promise.all([loadCloudWorkspaces(), loadCloudAiLogs()]);
      setCloudWorkspaces(ws);
      setCloudLogs(logs);
      setCloudError(null);
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Unable to fetch cloud records.');
    }
  }, [cloudUser]);

  useEffect(() => {
    refreshCloudData();
  }, [refreshCloudData]);

  // Ensure mic / WebSockets / Genie WebRTC cleanly tear down on unmount
  useEffect(() => {
    return () => {
      liveTransCleanupRef.current?.();
      voiceCleanupRef.current?.();
      if (genieConnRef.current) {
        genieConnRef.current.complete().catch(() => genieConnRef.current?.detach());
      }
    };
  }, []);

  const handleSaveLogToCloud = async (
    kind: CloudAiLogItem['kind'],
    title: string,
    summary: string,
    model: string
  ) => {
    if (!cloudUser) {
      setCloudNotice('Sign in via the Cloud Sync tab first to save AI insights to Firestore.');
      return;
    }
    try {
      await saveCloudAiLog({ kind, title, summary, model, tags: [desk.office.slug, kind] });
      setCloudNotice(`Saved "${title}" to Cloud Firestore.`);
      await refreshCloudData();
    } catch (err) {
      setCloudError(err instanceof Error ? err.message : 'Failed to save log.');
    }
  };

  // === Handlers ===
  const handleSendChat = async () => {
    const msg = chatInput.trim();
    if (!msg) return;
    const prevHistory = chatMessages.map((m) => ({ role: m.role, text: m.text }));
    setChatMessages((prev) => [...prev, { role: 'user', text: msg }]);
    setChatInput('');
    setChatBusy(true);
    setChatError(null);
    try {
      const res = await studioChatApi(desk.office.slug, actorId, {
        model: chatModel,
        systemInstruction: chatSystem,
        history: prevHistory,
        message: msg,
        includeOfficeContext: includeOfficeCtx,
        groundingMode,
        latitude: groundingMode === 'maps' && mapsLat ? Number(mapsLat) : undefined,
        longitude: groundingMode === 'maps' && mapsLng ? Number(mapsLng) : undefined,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          role: 'model',
          text: res.reply,
          modelUsed: res.model,
          searchSources: res.searchSources,
          mapSources: res.mapSources,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Chat failed');
    } finally {
      setChatBusy(false);
    }
  };

  const handleRunDecision = async () => {
    setDecisionBusy(true);
    setDecisionError(null);
    try {
      const res = await evaluateDecisionApi(desk.office.slug, actorId, {
        subjectText: decisionCustomText.trim() || undefined,
        threadId: decisionCustomText.trim() ? null : decisionThreadId || null,
      });
      setDecisionResult(res);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Decision evaluation failed');
    } finally {
      setDecisionBusy(false);
    }
  };

  const handleRunSemantic = async () => {
    setSemBusy(true);
    setSemError(null);
    try {
      const res = await semanticSearchApi(desk.office.slug, actorId, {
        queryText: semQuery,
        mediaBase64: semMedia?.base64,
        mediaMimeType: semMedia?.mimeType,
      });
      setSemMatches(res.matches);
    } catch (err) {
      setSemError(err instanceof Error ? err.message : 'Semantic search failed');
    } finally {
      setSemBusy(false);
    }
  };

  const handleAnalyzeDoc = async () => {
    if (!docFile) return;
    setDocBusy(true);
    setDocError(null);
    try {
      const res = await analyzeDocumentApi(desk.office.slug, actorId, {
        fileName: docFile.name,
        mimeType: docFile.mimeType,
        base64Data: docFile.base64,
        prompt: docPrompt,
      });
      setDocAnalysis(res.analysis);
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Document analysis failed');
    } finally {
      setDocBusy(false);
    }
  };

  const handleTranscribeFile = async () => {
    if (!audioFile) return;
    setAudioBusy(true);
    setAudioError(null);
    try {
      const res = await transcribeAudioApi(desk.office.slug, actorId, {
        base64Data: audioFile.base64,
        mimeType: audioFile.mimeType,
        fileName: audioFile.name,
      });
      setAudioTranscript(res.transcript);
    } catch (err) {
      setAudioError(err instanceof Error ? err.message : 'Transcription failed');
    } finally {
      setAudioBusy(false);
    }
  };

  const toggleLiveTranscription = async () => {
    if (liveTransActive) {
      liveTransCleanupRef.current?.();
      liveTransCleanupRef.current = null;
      setLiveTransActive(false);
      return;
    }

    setLiveTransError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext({ sampleRate: 16000 });
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/transcribe`);

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'transcript' && msg.text) {
            setLiveTransText((prev) => `${prev}${msg.text}`);
          } else if (msg.type === 'error') {
            setLiveTransError(msg.message || 'Live transcription error');
          }
        } catch {
          // ignore
        }
      };

      processor.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN) {
          const pcm = int16ToBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ type: 'audio', data: pcm }));
        }
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      const cleanup = () => {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((tr) => tr.stop());
        audioCtx.close().catch(() => {});
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
        setLiveTransActive(false);
      };

      ws.onclose = cleanup;
      liveTransCleanupRef.current = cleanup;
      setLiveTransActive(true);
    } catch (err) {
      setLiveTransError(err instanceof Error ? err.message : 'Microphone access denied.');
      setLiveTransActive(false);
    }
  };

  const toggleLiveVoice = async () => {
    if (voiceActive) {
      voiceCleanupRef.current?.();
      voiceCleanupRef.current = null;
      return;
    }

    setVoiceError(null);
    setVoiceStatus('connecting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const captureCtx = new AudioContext({ sampleRate: 16000 });
      const playCtx = new AudioContext({ sampleRate: 24000 });
      let nextPlayTime = playCtx.currentTime;

      const source = captureCtx.createMediaStreamSource(stream);
      const processor = captureCtx.createScriptProcessor(4096, 1, 1);

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/live`);
      voiceWsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ready') {
            setVoiceStatus('live');
          } else if (msg.type === 'audio' && msg.data) {
            const float32 = base64PcmToFloat32(msg.data);
            const buf = playCtx.createBuffer(1, float32.length, 24000);
            buf.copyToChannel(float32, 0);
            const srcNode = playCtx.createBufferSource();
            srcNode.buffer = buf;
            srcNode.connect(playCtx.destination);
            const startAt = Math.max(playCtx.currentTime, nextPlayTime);
            srcNode.start(startAt);
            nextPlayTime = startAt + buf.duration;
          } else if (msg.type === 'input_transcript' && msg.text) {
            setVoiceLog((prev) => [...prev, { speaker: 'You', text: msg.text }]);
          } else if (msg.type === 'output_transcript' && msg.text) {
            setVoiceLog((prev) => {
              const last = prev[prev.length - 1];
              if (last && last.speaker === 'Concierge') {
                return [...prev.slice(0, -1), { speaker: 'Concierge', text: `${last.text}${msg.text}` }];
              }
              return [...prev, { speaker: 'Concierge', text: msg.text }];
            });
          } else if (msg.type === 'error') {
            setVoiceError(msg.message || 'Live voice error');
          }
        } catch {
          // ignore
        }
      };

      processor.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN) {
          const pcm = int16ToBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ type: 'audio', data: pcm }));
        }
      };

      source.connect(processor);
      processor.connect(captureCtx.destination);

      const cleanup = () => {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((tr) => tr.stop());
        captureCtx.close().catch(() => {});
        playCtx.close().catch(() => {});
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
        voiceWsRef.current = null;
        setVoiceActive(false);
        setVoiceStatus('idle');
      };

      ws.onclose = cleanup;
      voiceCleanupRef.current = cleanup;
      setVoiceActive(true);
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Unable to start live voice session.');
      setVoiceActive(false);
      setVoiceStatus('idle');
    }
  };

  const handleStartGenieWorld = async () => {
    setGenieError(null);
    setGenieStatus('connecting');
    try {
      const sessionMeta = await createGenieSessionApi(desk.office.slug, actorId);
      const clientAi = new GoogleGenAI({
        apiKey: sessionMeta.authToken,
        apiVersion: 'v1beta',
      });
      const transport = new InteractionWebRTCTransport({
        videoElement: genieVideoRef.current,
      });
      const connection = (await clientAi.interactions.connect(sessionMeta.interactionId, {
        api_version: 'v1beta',
        transport,
      })) as InteractionWebRTCConnection;

      genieConnRef.current = connection;
      setGenieStatus('running');
      await connection.send({
        event_type: 'world_setup',
        prompt: genieSetup,
      } as unknown as Parameters<InteractionWebRTCConnection['send']>[0]);

      (async () => {
        try {
          for await (const ev of connection.receive()) {
            const evt = ev as { event_type?: string; error?: { message?: string } };
            if (evt.event_type === 'error') {
              setGenieError(evt.error?.message || 'Genie 4 stream error.');
            }
          }
        } catch (err) {
          setGenieError(err instanceof Error ? err.message : 'Genie 4 stream disconnected.');
        } finally {
          setGenieStatus('idle');
          genieConnRef.current = null;
        }
      })();
    } catch (err) {
      setGenieError(err instanceof Error ? err.message : 'Genie 4 initialization failed.');
      setGenieStatus('idle');
    }
  };

  const sendGenieAction = async (actionText: string) => {
    if (!genieConnRef.current || !actionText.trim()) return;
    try {
      await genieConnRef.current.send({
        event_type: 'user_action',
        text: actionText.trim(),
      } as unknown as Parameters<InteractionWebRTCConnection['send']>[0]);
    } catch (err) {
      setGenieError(err instanceof Error ? err.message : 'Failed to steer world.');
    }
  };

  const handleStopGenieWorld = async () => {
    const conn = genieConnRef.current;
    genieConnRef.current = null;
    setGenieStatus('idle');
    if (conn) {
      await conn.complete().catch(() => conn.detach());
    }
  };

  return (
    <div className="space-y-4">
      {/* Studio Header & Tab Bar */}
      <div className="paper-sheet-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#142328]/16 p-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onReturnToDesk}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#142328]/18 bg-[#F5F1E8] px-3 py-1.5 text-xs font-semibold text-[#142328] hover:bg-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{lang === 'bn' ? 'ডেস্কে ফিরুন' : 'Back to Desk'}</span>
          </button>
          <div>
            <h1 className="font-display text-lg font-bold text-[#142328]">
              Keep IT Simple · AI, Grounding, Media & Cloud Lab
            </h1>
            <p className="text-xs text-[#46575D]">
              Active Office: {desk.office.name} ({desk.office.timezone})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'chat', label: 'Chat & Search/Maps', icon: MessageSquare },
            { id: 'decisions', label: 'Decisions & Match', icon: Scale },
            { id: 'docs', label: 'Docs & Transcribe', icon: FileText },
            { id: 'voice', label: 'Live Voice', icon: AudioLines },
            { id: 'media', label: 'Music, Video & Genie 4', icon: Film },
            { id: 'cloud', label: cloudUser ? 'Cloud Sync (Signed In)' : 'Cloud Sync', icon: Cloud },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as StudioTab)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  tab === item.id
                    ? 'bg-[#006456] text-white'
                    : 'border border-[#142328]/14 bg-[#F5F1E8] text-[#142328] hover:bg-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {cloudNotice && (
        <div className="flex items-center justify-between rounded-xl border border-[#006456]/30 bg-[#E2F1EE] px-4 py-2 text-xs font-medium text-[#006456]">
          <span>{cloudNotice}</span>
          <button type="button" onClick={() => setCloudNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: Multi-Turn Chat + Search & Maps Grounding */}
      {tab === 'chat' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="paper-sheet-card space-y-4 rounded-2xl border border-[#142328]/16 p-4 lg:col-span-4">
            <h2 className="font-display text-sm font-bold text-[#142328]">Assistant & Grounding Controls</h2>

            <label className="block text-xs">
              <span className="font-semibold text-[#46575D]">Model Selection</span>
              <select
                value={chatModel}
                onChange={(e) => setChatModel(e.target.value)}
                disabled={groundingMode !== 'none'}
                className="mt-1 w-full rounded-lg border border-[#142328]/18 bg-white px-2.5 py-2 text-xs font-medium text-[#142328]"
              >
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Recommended Standard)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast Lite)</option>
                <option value="gemini-4-neon">gemini-4-neon (Pro Paid Key)</option>
                <option value="gemini-4-carbon">gemini-4-carbon (Max Paid Key)</option>
              </select>
            </label>

            <div>
              <span className="block text-xs font-semibold text-[#46575D]">Grounding Mode</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {[
                  { id: 'none', label: 'Standard', icon: Sparkles },
                  { id: 'search', label: 'Search', icon: Globe },
                  { id: 'maps', label: 'Maps', icon: MapPin },
                ].map((g) => {
                  const Icon = g.icon;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGroundingMode(g.id as 'none' | 'search' | 'maps')}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border py-2 text-xs font-semibold ${
                        groundingMode === g.id
                          ? 'border-[#006456] bg-[#006456] text-white'
                          : 'border-[#142328]/16 bg-[#F5F1E8] text-[#142328]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{g.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {groundingMode === 'maps' && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-2.5 text-xs">
                <label>
                  <span className="text-[11px] font-medium text-[#46575D]">Latitude</span>
                  <input
                    value={mapsLat}
                    onChange={(e) => setMapsLat(e.target.value)}
                    className="mt-0.5 w-full rounded border border-[#142328]/16 bg-white px-2 py-1 font-mono-tabular text-xs"
                  />
                </label>
                <label>
                  <span className="text-[11px] font-medium text-[#46575D]">Longitude</span>
                  <input
                    value={mapsLng}
                    onChange={(e) => setMapsLng(e.target.value)}
                    className="mt-0.5 w-full rounded border border-[#142328]/16 bg-white px-2 py-1 font-mono-tabular text-xs"
                  />
                </label>
              </div>
            )}

            <label className="block text-xs">
              <span className="font-semibold text-[#46575D]">Role / System Instruction</span>
              <textarea
                rows={4}
                value={chatSystem}
                onChange={(e) => setChatSystem(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#142328]/18 bg-white p-2.5 text-xs text-[#142328]"
              />
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-[#142328]">
              <input
                type="checkbox"
                checked={includeOfficeCtx}
                onChange={(e) => setIncludeOfficeCtx(e.target.checked)}
                className="accent-[#006456]"
              />
              <span>Ground in live {desk.office.name} threads & tasks</span>
            </label>
          </div>

          <div className="paper-sheet-card flex min-h-[480px] flex-col rounded-2xl border border-[#142328]/16 p-4 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-[#142328]/10 pb-2.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-[#46575D]">
                Multi-Turn Thread ({groundingMode === 'none' ? chatModel : `gemini-4-hydrogen + ${groundingMode}`})
              </span>
              <button
                type="button"
                onClick={() => setChatMessages([])}
                className="text-xs font-medium text-[#46575D] hover:text-[#142328]"
              >
                Clear Conversation
              </button>
            </div>

            <div className="my-3 flex-1 space-y-3 overflow-y-auto pr-1" style={{ maxHeight: 420 }}>
              {chatMessages.length === 0 && (
                <div className="rounded-xl border border-dashed border-[#142328]/18 bg-[#F5F1E8]/60 p-5 text-xs text-[#46575D]">
                  Ask anything about {desk.office.name}, switch on <strong>Search</strong> for real-time Google web results with citations, or turn on <strong>Maps</strong> to find real venues, cafes, and verified reviews nearby.
                </div>
              )}
              {chatMessages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3 text-sm ${
                    m.role === 'user'
                      ? 'ml-8 border-[#006456]/30 bg-[#E2F1EE]/75'
                      : 'mr-8 border-[#142328]/14 bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-semibold text-[#46575D]">
                    <span>{m.role === 'user' ? 'You' : `Gemini (${m.modelUsed || chatModel})`}</span>
                    {m.role === 'model' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveLogToCloud(
                            groundingMode === 'search' ? 'search' : groundingMode === 'maps' ? 'maps' : 'chat',
                            `Chat insight (${groundingMode})`,
                            m.text,
                            m.modelUsed || chatModel
                          )
                        }
                        className="text-[#006456] hover:underline"
                      >
                        Save to Cloud
                      </button>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#142328]">{m.text}</p>

                  {m.searchSources && m.searchSources.length > 0 && (
                    <div className="mt-2.5 border-t border-[#142328]/10 pt-2">
                      <p className="text-[11px] font-semibold text-[#006456]">Google Search Sources</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {m.searchSources.map((src, i) => (
                          <a
                            key={i}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-[#142328]/14 bg-[#F5F1E8] px-2 py-0.5 text-[11px] font-medium text-[#142328] hover:border-[#006456]"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {m.mapSources && m.mapSources.length > 0 && (
                    <div className="mt-2.5 space-y-1.5 border-t border-[#142328]/10 pt-2">
                      <p className="text-[11px] font-semibold text-[#8A460C]">Google Maps Places</p>
                      {m.mapSources.map((place, i) => (
                        <div key={i} className="rounded border border-[#8A460C]/20 bg-[#F7ECDF]/55 p-2 text-[11px]">
                          <a
                            href={place.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#8A460C] underline"
                          >
                            <span>{place.title}</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          {place.snippets.slice(0, 2).map((sn, j) => (
                            <p key={j} className="mt-0.5 text-[#46575D]">
                              “{sn}”
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {chatError && (
              <p className="mb-2 rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] px-3 py-2 text-xs text-[#8A460C]">
                {chatError}
              </p>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendChat();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  groundingMode === 'search'
                    ? 'Ask a live web search question…'
                    : groundingMode === 'maps'
                      ? 'Ask for nearby cafes, client meeting venues, or reviews…'
                      : 'Ask a multi-turn question…'
                }
                className="min-h-[42px] flex-1 rounded-xl border border-[#142328]/20 bg-white px-3 text-xs text-[#142328]"
              />
              <button
                type="submit"
                disabled={chatBusy || !chatInput.trim()}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#006456] px-4 text-xs font-semibold text-white disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{chatBusy ? 'Sending…' : 'Send'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: Decisions API (gemini-decision-1) & Semantic Match (gemini-embedding-2) */}
      {tab === 'decisions' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Left: Decisions Engine */}
          <div className="paper-sheet-card space-y-3 rounded-2xl border border-[#142328]/16 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#142328]">
                Calibrated Decisions (gemini-decision-1)
              </h2>
              <span className="rounded bg-[#E2F1EE] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#006456]">
                v1beta · noul / choice / score
              </span>
            </div>

            <label className="block text-xs">
              <span className="font-semibold text-[#46575D]">Evaluate Live Thread</span>
              <select
                value={decisionThreadId}
                onChange={(e) => setDecisionThreadId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#142328]/18 bg-white px-2.5 py-2 text-xs text-[#142328]"
              >
                {desk.threads.map((th) => (
                  <option key={th.id} value={th.id}>
                    {th.contact.name} — {th.lastMessagePreview.slice(0, 56)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#46575D]">Or Paste Custom Scenario (Overrides thread)</span>
              <textarea
                rows={3}
                value={decisionCustomText}
                onChange={(e) => setDecisionCustomText(e.target.value)}
                placeholder="Optional: paste a customer email, RFP note, or support escalation…"
                className="mt-1 w-full rounded-lg border border-[#142328]/18 bg-white p-2.5 text-xs text-[#142328]"
              />
            </label>

            <button
              type="button"
              onClick={handleRunDecision}
              disabled={decisionBusy}
              className="w-full rounded-xl bg-[#006456] py-2.5 text-xs font-semibold text-white hover:bg-[#004f44] disabled:opacity-50"
            >
              {decisionBusy ? 'Computing Calibrated Probabilities…' : 'Evaluate Escalation, Routing & Score'}
            </button>

            {decisionError && (
              <p className="rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] p-2.5 text-xs text-[#8A460C]">
                {decisionError}
              </p>
            )}

            {decisionResult && (
              <div className="space-y-2.5 rounded-xl border border-[#142328]/14 bg-[#F5F1E8] p-3.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#142328]">Calibrated Output</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveLogToCloud(
                        'decision',
                        `Decision Triage (${decisionThreadId || 'custom'})`,
                        JSON.stringify(decisionResult.answers, null, 2),
                        decisionResult.model
                      )
                    }
                    className="font-semibold text-[#006456] hover:underline"
                  >
                    Save to Cloud
                  </button>
                </div>

                {decisionResult.answers.escalate && (
                  <div className="rounded-lg bg-white p-2.5">
                    <p className="font-semibold text-[#142328]">
                      Urgent Escalation (Yes/No):{' '}
                      <span className={decisionResult.answers.escalate.noul >= 0.5 ? 'text-[#8A460C]' : 'text-[#006456]'}>
                        {decisionResult.answers.escalate.noul >= 0.5 ? 'ESCALATE NOW' : 'STANDARD QUEUE'}
                      </span>
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#46575D]">
                      P(true) = {(decisionResult.answers.escalate.noul * 100).toFixed(1)}% · Confidence ={' '}
                      {(decisionResult.answers.escalate.confidence * 100).toFixed(1)}%
                    </p>
                  </div>
                )}

                {decisionResult.answers.routing && (
                  <div className="rounded-lg bg-white p-2.5">
                    <p className="font-semibold text-[#142328]">
                      Recommended Track: <span className="text-[#006456]">{decisionResult.answers.routing.choice}</span>
                    </p>
                    <div className="mt-1 space-y-1">
                      {Object.entries(decisionResult.answers.routing.probabilities || {}).map(([opt, prob]) => (
                        <div key={opt} className="flex items-center justify-between font-mono-tabular text-[11px]">
                          <span>{opt}</span>
                          <span>{(prob * 100).toFixed(1)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {decisionResult.answers.priority_score && (
                  <div className="rounded-lg bg-white p-2.5">
                    <p className="font-semibold text-[#142328]">
                      Priority Level:{' '}
                      <span className="text-[#8A460C]">
                        {decisionResult.answers.priority_score.legend?.[String(decisionResult.answers.priority_score.score)] ||
                          `Level ${decisionResult.answers.priority_score.score + 1}`}
                      </span>
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Multimodal Semantic Search (gemini-embedding-2) */}
          <div className="paper-sheet-card space-y-3 rounded-2xl border border-[#142328]/16 p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#142328]">
                Multimodal Semantic Match (gemini-embedding-2)
              </h2>
              <span className="rounded bg-[#E2F1EE] px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#006456]">
                cosine ranking
              </span>
            </div>

            <label className="block text-xs">
              <span className="font-semibold text-[#46575D]">Semantic Query Text</span>
              <input
                value={semQuery}
                onChange={(e) => setSemQuery(e.target.value)}
                placeholder='e.g. "Needs Thursday late afternoon onboarding meeting in Dhaka"'
                className="mt-1 w-full rounded-lg border border-[#142328]/18 bg-white px-3 py-2 text-xs text-[#142328]"
              />
            </label>

            <label className="block text-xs">
              <span className="font-semibold text-[#46575D]">Optional Reference Image or Audio (Multimodal Embedding)</span>
              <input
                type="file"
                accept="image/*,audio/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setSemMedia(await fileToBase64(file));
                }}
                className="mt-1 block w-full text-xs text-[#46575D]"
              />
              {semMedia && <span className="mt-1 block text-[11px] text-[#006456]">Attached: {semMedia.name}</span>}
            </label>

            <button
              type="button"
              onClick={handleRunSemantic}
              disabled={semBusy || (!semQuery.trim() && !semMedia)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#142328] py-2.5 text-xs font-semibold text-white hover:bg-[#006456] disabled:opacity-50"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{semBusy ? 'Embedding & Ranking…' : 'Rank Matching Office Records'}</span>
            </button>

            {semError && (
              <p className="rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] p-2.5 text-xs text-[#8A460C]">
                {semError}
              </p>
            )}

            <div className="space-y-2">
              {semMatches.map((m) => (
                <div key={m.id} className="rounded-xl border border-[#142328]/12 bg-white p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#142328]">{m.title}</span>
                    <span className="font-mono-tabular rounded bg-[#E2F1EE] px-2 py-0.5 text-[11px] font-bold text-[#006456]">
                      {(m.similarity * 100).toFixed(1)}% match
                    </span>
                  </div>
                  <p className="mt-1 text-[#46575D]">{m.snippet}</p>
                  {m.kind === 'thread' && (
                    <button
                      type="button"
                      onClick={() => {
                        const found = desk.threads.find((th) => th.id === m.id);
                        if (found) onSelectThreadToDesk(found);
                      }}
                      className="mt-2 font-semibold text-[#006456] hover:underline"
                    >
                      Open Match on Desk
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Document & File Analyzer + Live & Recorded Transcription */}
      {tab === 'docs' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Document Analyzer */}
          <div className="paper-sheet-card space-y-3 rounded-2xl border border-[#142328]/16 p-4">
            <h2 className="font-display text-base font-bold text-[#142328]">
              Document & Spreadsheet Analyzer (gemini-4-hydrogen)
            </h2>
            <p className="text-xs text-[#46575D]">
              Upload `.pdf`, `.docx`, `.xlsx`, `.pptx`, `.csv`, or `.txt` files directly for native Gemini analysis.
            </p>

            <input
              type="file"
              accept=".pdf,.docx,.xlsx,.pptx,.csv,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) setDocFile(await fileToBase64(file));
              }}
              className="block w-full rounded-lg border border-[#142328]/16 bg-white p-2 text-xs text-[#142328]"
            />

            <textarea
              rows={2}
              value={docPrompt}
              onChange={(e) => setDocPrompt(e.target.value)}
              className="w-full rounded-lg border border-[#142328]/18 bg-white p-2.5 text-xs text-[#142328]"
            />

            <button
              type="button"
              onClick={handleAnalyzeDoc}
              disabled={docBusy || !docFile}
              className="w-full rounded-xl bg-[#006456] py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {docBusy ? 'Analyzing File…' : 'Analyze Document'}
            </button>

            {docError && (
              <p className="rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] p-2.5 text-xs text-[#8A460C]">
                {docError}
              </p>
            )}

            {docAnalysis && (
              <div className="space-y-2 rounded-xl border border-[#142328]/14 bg-white p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#006456]">{docFile?.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleSaveLogToCloud('document', docFile?.name || 'Document Analysis', docAnalysis, 'gemini-4-hydrogen')
                    }
                    className="font-semibold text-[#006456] hover:underline"
                  >
                    Save to Cloud
                  </button>
                </div>
                <p className="whitespace-pre-wrap leading-relaxed text-[#142328]">{docAnalysis}</p>
              </div>
            )}
          </div>

          {/* Audio Transcription (Live & Recorded) */}
          <div className="paper-sheet-card space-y-4 rounded-2xl border border-[#142328]/16 p-4">
            <h2 className="font-display text-base font-bold text-[#142328]">
              Audio Transcription (Live & Pre-Recorded)
            </h2>

            {/* Live Streaming Captions */}
            <div className="space-y-2 rounded-xl border border-[#142328]/14 bg-[#F5F1E8] p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#142328]">
                  Live Mic Transcription (gemini-3.5-transcribe-live)
                </span>
                <button
                  type="button"
                  onClick={toggleLiveTranscription}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    liveTransActive ? 'bg-[#8A460C] text-white' : 'bg-[#006456] text-white'
                  }`}
                >
                  {liveTransActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  <span>{liveTransActive ? 'Stop Live Captions' : 'Start Live Mic'}</span>
                </button>
              </div>
              {liveTransError && <p className="text-xs text-[#8A460C]">{liveTransError}</p>}
              <div className="min-h-[84px] rounded-lg border border-[#142328]/12 bg-white p-2.5 text-xs text-[#142328]">
                {liveTransText || (liveTransActive ? 'Listening… speak into your microphone.' : 'Press Start Live Mic to stream real-time captions.')}
              </div>
            </div>

            {/* Pre-Recorded File */}
            <div className="space-y-2 rounded-xl border border-[#142328]/14 bg-[#F5F1E8] p-3">
              <span className="block text-xs font-semibold text-[#142328]">
                Recorded Audio File (gemini-3.5-transcribe)
              </span>
              <input
                type="file"
                accept="audio/*"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setAudioFile(await fileToBase64(file));
                }}
                className="block w-full text-xs text-[#142328]"
              />
              <button
                type="button"
                onClick={handleTranscribeFile}
                disabled={audioBusy || !audioFile}
                className="w-full rounded-lg bg-[#142328] py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {audioBusy ? 'Transcribing…' : 'Transcribe Uploaded Audio'}
              </button>
              {audioError && <p className="text-xs text-[#8A460C]">{audioError}</p>}
              {audioTranscript && (
                <div className="rounded-lg bg-white p-2.5 text-xs text-[#142328]">
                  <p className="whitespace-pre-wrap">{audioTranscript}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Live Voice Conversation (gemini-4-live) */}
      {tab === 'voice' && (
        <div className="paper-sheet-card mx-auto max-w-3xl space-y-4 rounded-2xl border border-[#142328]/16 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-[#142328]">
                Bidirectional Live Voice Concierge (gemini-4-live)
              </h2>
              <p className="text-xs text-[#46575D]">
                16kHz PCM microphone stream & 24kHz Gemini Live audio output with automatic interruption handling.
              </p>
            </div>
            <button
              type="button"
              onClick={toggleLiveVoice}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-xs font-semibold text-white ${
                voiceActive ? 'bg-[#8A460C]' : 'bg-[#006456]'
              }`}
            >
              {voiceActive ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span>
                {voiceStatus === 'connecting'
                  ? 'Connecting…'
                  : voiceActive
                    ? 'End Voice Call'
                    : 'Start Voice Call'}
              </span>
            </button>
          </div>

          {voiceError && (
            <p className="rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] px-3 py-2 text-xs text-[#8A460C]">
              {voiceError}
            </p>
          )}

          <div className="min-h-[220px] max-h-[340px] space-y-2 overflow-y-auto rounded-xl border border-[#142328]/14 bg-[#F5F1E8] p-4">
            {voiceLog.length === 0 ? (
              <p className="text-xs text-[#46575D]">
                {voiceActive ? 'Connected! Start speaking naturally—or send a text cue below.' : 'Start a voice call to talk live with your Keep IT Simple concierge.'}
              </p>
            ) : (
              voiceLog.map((entry, idx) => (
                <div
                  key={idx}
                  className={`rounded-lg p-2.5 text-xs ${
                    entry.speaker === 'You' ? 'bg-[#E2F1EE] text-[#142328]' : 'bg-white text-[#142328]'
                  }`}
                >
                  <span className="font-semibold">{entry.speaker}: </span>
                  <span>{entry.text}</span>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (voiceWsRef.current?.readyState === WebSocket.OPEN && voiceTextTurn.trim()) {
                voiceWsRef.current.send(JSON.stringify({ type: 'text', text: voiceTextTurn.trim() }));
                setVoiceLog((prev) => [...prev, { speaker: 'You', text: voiceTextTurn.trim() }]);
                setVoiceTextTurn('');
              }
            }}
            className="flex gap-2"
          >
            <input
              value={voiceTextTurn}
              onChange={(e) => setVoiceTextTurn(e.target.value)}
              disabled={!voiceActive}
              placeholder="Optional: send a text note into the active live voice call…"
              className="min-h-[40px] flex-1 rounded-xl border border-[#142328]/18 bg-white px-3 text-xs disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!voiceActive || !voiceTextTurn.trim()}
              className="rounded-xl bg-[#142328] px-4 text-xs font-semibold text-white disabled:opacity-50"
            >
              Send Cue
            </button>
          </form>
        </div>
      )}

      {/* TAB 5: Lyria 3 Music, Omni Flash Video & Genie 4 Playable Worlds */}
      {tab === 'media' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-[#8A460C]/30 bg-[#F7ECDF] px-4 py-2.5 text-xs text-[#8A460C]">
            Lyria 3 music, Omni Flash video generation, and Genie 4 live playable worlds require a paid{' '}
            <code className="font-mono-tabular font-semibold">GEMINI_API_KEY</code>. Requests call the live server endpoints directly without simulated outputs.
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Music Studio (Lyria 3) */}
            <div className="paper-sheet-card space-y-3 rounded-2xl border border-[#142328]/16 p-4">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-1.5 font-display text-base font-bold text-[#142328]">
                  <Music className="h-4 w-4 text-[#006456]" />
                  <span>Music Studio (Lyria 3)</span>
                </h2>
                <select
                  value={musicMode}
                  onChange={(e) => setMusicMode(e.target.value as 'clip' | 'pro')}
                  className="rounded-lg border border-[#142328]/18 bg-white px-2 py-1 text-xs"
                >
                  <option value="clip">lyria-3-clip-preview (30s Clip)</option>
                  <option value="pro">lyria-3-pro-preview (Full Track)</option>
                </select>
              </div>

              <textarea
                rows={2}
                value={musicPrompt}
                onChange={(e) => setMusicPrompt(e.target.value)}
                className="w-full rounded-lg border border-[#142328]/18 bg-white p-2.5 text-xs"
              />

              <label className="block text-xs text-[#46575D]">
                <span>Optional Mood Image:</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setMusicImage(await fileToBase64(f));
                  }}
                  className="mt-1 block w-full text-xs"
                />
              </label>

              <button
                type="button"
                disabled={musicBusy || !musicPrompt.trim()}
                onClick={async () => {
                  setMusicBusy(true);
                  setMusicError(null);
                  try {
                    const res = await generateMusicApi(desk.office.slug, actorId, {
                      prompt: musicPrompt,
                      mode: musicMode,
                      imageBase64: musicImage?.base64,
                      imageMimeType: musicImage?.mimeType,
                    });
                    setMusicResult(res);
                  } catch (err) {
                    setMusicError(err instanceof Error ? err.message : 'Music generation failed');
                  } finally {
                    setMusicBusy(false);
                  }
                }}
                className="w-full rounded-xl bg-[#006456] py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {musicBusy ? 'Composing Track…' : 'Generate Music'}
              </button>

              {musicError && <p className="text-xs text-[#8A460C]">{musicError}</p>}
              {musicResult && (
                <div className="space-y-2 rounded-xl border border-[#142328]/14 bg-white p-3">
                  <audio controls src={musicResult.audioDataUrl} className="w-full" />
                  {musicResult.lyrics && <p className="whitespace-pre-wrap text-xs text-[#46575D]">{musicResult.lyrics}</p>}
                </div>
              )}
            </div>

            {/* Video Studio (gemini-omni-1.2-flash) */}
            <div className="paper-sheet-card space-y-3 rounded-2xl border border-[#142328]/16 p-4">
              <div className="flex items-center justify-between">
                <h2 className="inline-flex items-center gap-1.5 font-display text-base font-bold text-[#142328]">
                  <Film className="h-4 w-4 text-[#006456]" />
                  <span>Video & Image Animation (Omni 1.2 Flash)</span>
                </h2>
                <select
                  value={videoAspect}
                  onChange={(e) => setVideoAspect(e.target.value as '16:9' | '9:16')}
                  className="rounded-lg border border-[#142328]/18 bg-white px-2 py-1 text-xs"
                >
                  <option value="16:9">16:9 Landscape</option>
                  <option value="9:16">9:16 Vertical</option>
                </select>
              </div>

              <textarea
                rows={2}
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                className="w-full rounded-lg border border-[#142328]/18 bg-white p-2.5 text-xs"
              />

              <label className="block text-xs text-[#46575D]">
                <span>Optional Reference Image (Animate Image into Video):</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setVideoImage(await fileToBase64(f));
                  }}
                  className="mt-1 block w-full text-xs"
                />
              </label>

              <button
                type="button"
                disabled={videoBusy || !videoPrompt.trim()}
                onClick={async () => {
                  setVideoBusy(true);
                  setVideoError(null);
                  try {
                    const res = await generateVideoApi(desk.office.slug, actorId, {
                      prompt: videoPrompt,
                      aspectRatio: videoAspect,
                      imageBase64: videoImage?.base64,
                      imageMimeType: videoImage?.mimeType,
                    });
                    setVideoResult(res);
                  } catch (err) {
                    setVideoError(err instanceof Error ? err.message : 'Video generation failed');
                  } finally {
                    setVideoBusy(false);
                  }
                }}
                className="w-full rounded-xl bg-[#006456] py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {videoBusy ? 'Rendering Video…' : videoImage ? 'Animate Image into Video' : 'Generate Video from Text'}
              </button>

              {videoError && <p className="text-xs text-[#8A460C]">{videoError}</p>}
              {videoResult && (
                <video controls src={videoResult.videoDataUrl} className="w-full rounded-xl border border-[#142328]/16" />
              )}
            </div>
          </div>

          {/* Genie 4 Real-Time Playable World */}
          <div className="paper-sheet-card space-y-3 rounded-2xl border border-[#142328]/16 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="inline-flex items-center gap-1.5 font-display text-base font-bold text-[#142328]">
                  <Gamepad2 className="h-4 w-4 text-[#006456]" />
                  <span>Genie 4 Real-Time Playable World (WebRTC Live Interactions)</span>
                </h2>
                <p className="text-xs text-[#46575D]">
                  Server-minted ephemeral token (`interactions.authTokens.create`) · Live WebRTC stream · Steer with D-Pad or prompt actions.
                </p>
              </div>
              {genieStatus === 'running' ? (
                <button
                  type="button"
                  onClick={handleStopGenieWorld}
                  className="rounded-xl bg-[#8A460C] px-4 py-2 text-xs font-semibold text-white"
                >
                  Stop World (complete)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={genieStatus === 'connecting'}
                  onClick={handleStartGenieWorld}
                  className="rounded-xl bg-[#006456] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {genieStatus === 'connecting' ? 'Minting Token & Connecting…' : 'Launch Playable World'}
                </button>
              )}
            </div>

            <input
              value={genieSetup}
              onChange={(e) => setGenieSetup(e.target.value)}
              disabled={genieStatus !== 'idle'}
              placeholder="Describe the playable world…"
              className="w-full rounded-lg border border-[#142328]/18 bg-white px-3 py-2 text-xs"
            />

            {genieError && <p className="text-xs text-[#8A460C]">{genieError}</p>}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <video
                  ref={genieVideoRef}
                  autoPlay
                  playsInline
                  muted={false}
                  className="aspect-video w-full rounded-xl border border-[#142328]/18 bg-[#142328] object-cover"
                />
              </div>
              <div className="flex flex-col justify-between space-y-3 rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-3 lg:col-span-4">
                <div>
                  <p className="text-xs font-semibold text-[#142328]">World Movement Controls</p>
                  <div className="mt-2 grid grid-cols-3 gap-1.5">
                    <div />
                    <button
                      type="button"
                      disabled={genieStatus !== 'running'}
                      onClick={() => sendGenieAction('Move forward')}
                      className="flex h-10 items-center justify-center rounded-lg border border-[#142328]/18 bg-white disabled:opacity-40"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <div />
                    <button
                      type="button"
                      disabled={genieStatus !== 'running'}
                      onClick={() => sendGenieAction('Turn and walk left')}
                      className="flex h-10 items-center justify-center rounded-lg border border-[#142328]/18 bg-white disabled:opacity-40"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={genieStatus !== 'running'}
                      onClick={() => sendGenieAction('Move backward')}
                      className="flex h-10 items-center justify-center rounded-lg border border-[#142328]/18 bg-white disabled:opacity-40"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={genieStatus !== 'running'}
                      onClick={() => sendGenieAction('Turn and walk right')}
                      className="flex h-10 items-center justify-center rounded-lg border border-[#142328]/18 bg-white disabled:opacity-40"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendGenieAction(genieActionText);
                    setGenieActionText('');
                  }}
                  className="flex gap-1.5"
                >
                  <input
                    value={genieActionText}
                    onChange={(e) => setGenieActionText(e.target.value)}
                    disabled={genieStatus !== 'running'}
                    placeholder="Steer scene via text…"
                    className="min-w-0 flex-1 rounded-lg border border-[#142328]/18 bg-white px-2.5 py-1.5 text-xs disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={genieStatus !== 'running' || !genieActionText.trim()}
                    className="rounded-lg bg-[#142328] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    Act
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: Firebase Cloud Auth & Firestore Cross-Device Sync */}
      {tab === 'cloud' && (
        <div className="paper-sheet-card space-y-4 rounded-2xl border border-[#142328]/16 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#142328]/10 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#142328]">
                Cloud Persistence & Cross-Device Sync (Firestore)
              </h2>
              <p className="text-xs text-[#46575D]">
                Sign in with Google to save Keep IT Simple desk drafts and AI Studio insights privately under your verified account.
              </p>
            </div>
            {cloudUser ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-[#142328]">
                  Signed in as <strong>{cloudUser.displayName || cloudUser.email}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => signOutCloud()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#142328]/20 bg-[#F5F1E8] px-3 py-1.5 text-xs font-semibold text-[#142328]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  setCloudBusy(true);
                  setCloudError(null);
                  try {
                    await signInWithGoogleCloud();
                  } catch (err) {
                    setCloudError(err instanceof Error ? err.message : 'Sign-in failed');
                  } finally {
                    setCloudBusy(false);
                  }
                }}
                disabled={cloudBusy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#006456] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                <LogIn className="h-4 w-4" />
                <span>{cloudBusy ? 'Signing In…' : 'Sign In with Google'}</span>
              </button>
            )}
          </div>

          {cloudError && (
            <p className="rounded-lg border border-[#8A460C]/35 bg-[#F7ECDF] p-3 text-xs text-[#8A460C]">
              {cloudError}
            </p>
          )}

          {cloudUser && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="space-y-3 rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-bold text-[#142328]">Saved Cloud Desk Snapshots</h3>
                  <button
                    type="button"
                    onClick={async () => {
                      setCloudBusy(true);
                      try {
                        await saveCloudWorkspace({
                          officeSlug: desk.office.slug,
                          docTitle: desk.deskState.docTitle,
                          content: desk.deskState.content,
                        });
                        setCloudNotice(`Synced "${desk.deskState.docTitle}" (${desk.office.name}) to Firestore.`);
                        await refreshCloudData();
                      } catch (err) {
                        setCloudError(err instanceof Error ? err.message : 'Save failed');
                      } finally {
                        setCloudBusy(false);
                      }
                    }}
                    className="rounded-lg bg-[#006456] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Sync Current Desk Draft
                  </button>
                </div>

                {cloudWorkspaces.length === 0 ? (
                  <p className="text-xs text-[#46575D]">No cloud desk snapshots saved yet.</p>
                ) : (
                  cloudWorkspaces.map((ws) => (
                    <div key={ws.id} className="rounded-lg border border-[#142328]/12 bg-white p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#142328]">{ws.docTitle}</span>
                        <span className="font-mono-tabular text-[11px] text-[#46575D]">{ws.officeSlug}</span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[#46575D]">{ws.content}</p>
                      <button
                        type="button"
                        onClick={() => onRestoreCloudDraft(ws.docTitle, ws.content)}
                        className="mt-2 font-semibold text-[#006456] hover:underline"
                      >
                        Load onto Active Desk
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-3 rounded-xl border border-[#142328]/12 bg-[#F5F1E8] p-4">
                <h3 className="font-display text-sm font-bold text-[#142328]">Saved AI Studio Logs</h3>
                {cloudLogs.length === 0 ? (
                  <p className="text-xs text-[#46575D]">Save Decisions, Documents, or Grounded replies to view them here.</p>
                ) : (
                  cloudLogs.map((item) => (
                    <div key={item.id} className="rounded-lg border border-[#142328]/12 bg-white p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#142328]">{item.title}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCloudAiLog(item.id);
                            await refreshCloudData();
                          }}
                          aria-label="Delete cloud log"
                          className="text-[#46575D] hover:text-[#8A460C]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="font-mono-tabular text-[10px] text-[#006456]">
                        {item.kind} · {item.model}
                      </p>
                      <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[#46575D]">{item.summary}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
