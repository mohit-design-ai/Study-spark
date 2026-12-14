import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      return parsed.projectId || '';
    }
  } catch {
    // ignore
  }
  return '';
}

const FIREBASE_PROJECT_ID = getFirebaseProjectId();

const GUEST_WORKSPACE_REGEX = /^guest_[a-zA-Z0-9]{16,58}$/;

function validateWorkspaceOrToken(
  authHeader: string | undefined,
  workspaceHeader: string | string[] | undefined
): { valid: boolean; uid?: string; reason?: string } {
  const rawWorkspace = Array.isArray(workspaceHeader) ? workspaceHeader[0] : workspaceHeader;
  if (rawWorkspace && GUEST_WORKSPACE_REGEX.test(rawWorkspace.trim())) {
    return { valid: true, uid: rawWorkspace.trim() };
  }
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: 'Missing workspace or authorization token.' };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Invalid session token format.' };
  }
  try {
    const payloadJson = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8');
    const payload = JSON.parse(payloadJson) as { aud?: string; exp?: number; sub?: string };
    if (FIREBASE_PROJECT_ID && payload.aud && payload.aud !== FIREBASE_PROJECT_ID) {
      return { valid: false, reason: 'Token project mismatch.' };
    }
    if (payload.exp && payload.exp * 1000 < Date.now() - 60_000) {
      return { valid: false, reason: 'Your sign-in session expired. Please refresh.' };
    }
    if (!payload.sub) {
      return { valid: false, reason: 'Token missing user subject.' };
    }
    return { valid: true, uid: payload.sub };
  } catch {
    return { valid: false, reason: 'Unable to parse session token.' };
  }
}

function formatAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 500, message: 'AI service key is missing on the server. Please check Settings > Secrets.' };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'AI rate limit reached. Please wait a moment and try again.' };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return { status: 403, message: 'AI service authorization failed. Please check the configured API key in Settings > Secrets.' };
  }
  return { status: 502, message: raw || 'Pip could not complete that request right now. Please try again.' };
}

function languageInstruction(lang?: string): string {
  if (lang === 'Telugu') {
    return 'Respond in clear, natural Telugu (తెలుగు) using everyday student-friendly phrasing, keeping essential technical terms or formulas in English/bracketed transliteration where helpful for exams.';
  }
  if (lang === 'Hindi') {
    return 'Respond in clear, natural Hindi (हिन्दी) using everyday student-friendly phrasing, keeping essential technical terms or formulas in English/bracketed notation where helpful for exams.';
  }
  return 'Respond in clear, encouraging, student-friendly English.';
}

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

const app = express();
app.use(express.json({ limit: '12mb' }));

app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Workspace-Id');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/api/ai', (req, res, next) => {
  const check = validateWorkspaceOrToken(req.headers.authorization, req.headers['x-workspace-id']);
  if (!check.valid) {
    res.status(401).json({ error: check.reason || 'Unauthorized' });
    return;
  }
  next();
});

app.post('/api/ai/learn', async (req, res) => {
  try {
    const {
      subject = 'General',
      topic = '',
      pastedNotes = '',
      inputMode = 'text',
      useProvidedMaterial = true,
      imageBase64,
      imageMimeType,
      history = [],
      action = 'explain',
      preferredLanguage = 'English',
      studentLevel = '',
    } = req.body as {
      subject?: string;
      topic?: string;
      pastedNotes?: string;
      inputMode?: 'text' | 'notes' | 'photo' | 'voice';
      useProvidedMaterial?: boolean;
      imageBase64?: string;
      imageMimeType?: string;
      history?: Array<{ role: 'student' | 'pip'; text: string }>;
      action?: 'explain' | 'another_way' | 'hint' | 'followup';
      preferredLanguage?: 'English' | 'Telugu' | 'Hindi';
      studentLevel?: string;
    };

    const hasNotes = Boolean(pastedNotes && pastedNotes.trim());
    const hasPhoto = Boolean(imageBase64 && imageMimeType);
    const hasTopic = Boolean(topic && topic.trim());

    if (!hasTopic && !hasNotes && !hasPhoto && history.length === 0) {
      res.status(400).json({ error: 'Please share a topic, pasted notes, voice transcript, or clear photo first.' });
      return;
    }

    const usingProvidedMaterial = (hasNotes || hasPhoto) && useProvidedMaterial !== false;
    const basis = usingProvidedMaterial ? 'provided_material' : 'general_topic';
    const ai = getAiClient();

    const actionDirective: Record<string, string> = {
      explain:
        'Explain clearly in numbered steps with one concrete example (and step-by-step solving if a math/science problem or photo question is shown). End with one short check-for-understanding question. ' +
        'If the student’s prompt is too vague or brief, gently ask a clarifying question first.',
      another_way:
        'Explain the exact same idea from a completely fresh angle (using a real-world analogy or visual mental model) without repeating earlier phrasing.',
      hint: 'Give only a gentle scaffolded hint toward the next step without spoiling the full solution.',
      followup:
        'Respond directly and warmly to the student’s latest question or answer. Acknowledge what they got right, clarify any confusion gently, and offer one clear next step.',
    };

    const materialContext = usingProvidedMaterial
      ? [
          hasNotes ? `STUDENT PROVIDED NOTES:\n${pastedNotes.slice(0, 35000)}` : '',
          hasPhoto ? 'STUDENT ATTACHED PHOTO: Inspect the photo carefully (textbook page, handwritten problem, diagram, or notes) and solve or explain step by step.' : '',
        ]
          .filter(Boolean)
          .join('\n\n')
      : '';

    const systemInstruction = [
      'You are Pip, a warm, encouraging, respectful AI study companion inside Study Spark.',
      `Subject context: ${subject}. Primary input mode: ${inputMode}.${studentLevel ? ` Student level/track: ${studentLevel}.` : ''}`,
      languageInstruction(preferredLanguage),
      usingProvidedMaterial
        ? 'The student asked you to base this response on their provided notes/photo. Stick faithfully to that material.'
        : 'The student only asked about a general topic (or chose a general study explanation). Provide a clear general explanation and do not claim it came from personal notes.',
      actionDirective[action] || actionDirective.explain,
      'CRITICAL HONESTY RULE: If an attached photo or pasted text is blurry, cut off, unreadable, empty noise, or an unclear voice transcript, explicitly tell the student what was unclear and suggest another option (such as retaking the photo, pasting text, or typing the topic). NEVER pretend to understand unreadable content.',
      'Never sound like a nagging parent. Keep formatting clean and mobile-friendly without messy tables.',
    ].join(' ');

    const transcriptText = history
      .map((m) => `${m.role === 'student' ? 'Student' : 'Pip'}: ${m.text}`)
      .join('\n\n');

    const promptPieces: string[] = [];
    if (materialContext) promptPieces.push(materialContext);
    if (hasTopic) promptPieces.push(`Topic / question: ${topic}`);
    if (transcriptText) {
      promptPieces.push(`Conversation so far:\n${transcriptText}\n\nRespond to the student now.`);
    } else {
      promptPieces.push('Respond to the student now.');
    }

    const parts: GeminiPart[] = [];
    if (usingProvidedMaterial && imageBase64 && imageMimeType) {
      parts.push({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64,
        },
      });
    }
    parts.push({ text: promptPieces.join('\n\n') });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: { systemInstruction },
    });

    res.json({
      mode: 'message',
      basis,
      basisLabel: basis === 'provided_material' ? 'Based on your provided material' : 'General explanation',
      text: response.text || 'I could not generate a response right now. Please try again.',
    });
  } catch (err) {
    const formatted = formatAiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/study-tool', async (req, res) => {
  try {
    const {
      tool,
      subject = 'General',
      topic = '',
      notes = '',
      imageBase64,
      imageMimeType,
      useProvidedMaterial = true,
      questionCount = 5,
      difficulty = 'medium',
      questionType = 'mixed',
      cardCount = 8,
      summaryFormat = 'short',
      preferredLanguage = 'English',
      examMode = false,
    } = req.body as {
      tool: 'quiz' | 'flashcards' | 'summary';
      subject?: string;
      topic?: string;
      notes?: string;
      imageBase64?: string;
      imageMimeType?: string;
      useProvidedMaterial?: boolean;
      questionCount?: number;
      difficulty?: 'easy' | 'medium' | 'hard';
      questionType?: 'multiple_choice' | 'short_answer' | 'long_answer' | 'mixed';
      cardCount?: number;
      summaryFormat?: 'short' | 'detailed' | 'bullets' | 'simple' | 'exam' | 'key_terms';
      preferredLanguage?: 'English' | 'Telugu' | 'Hindi';
      examMode?: boolean;
    };

    const cleanTopic = (topic || '').trim();
    const cleanNotes = (notes || '').trim();
    const hasPhoto = Boolean(imageBase64 && imageMimeType);
    const hasProvidedInput = Boolean(cleanNotes || hasPhoto);
    const usingProvidedMaterial = hasProvidedInput && useProvidedMaterial !== false;

    if (!usingProvidedMaterial && !cleanTopic) {
      res.status(400).json({ error: 'Please enter a topic, paste notes, or attach a clear photo first.' });
      return;
    }

    if (usingProvidedMaterial && !hasPhoto && cleanNotes.length < 15 && !cleanTopic) {
      res.status(400).json({ error: 'Your pasted notes look too short to process. Please paste fuller notes or enter a topic.' });
      return;
    }

    const ai = getAiClient();
    const basis: 'provided_material' | 'general_topic' = usingProvidedMaterial ? 'provided_material' : 'general_topic';
    const parts: GeminiPart[] = [];

    if (usingProvidedMaterial && hasPhoto && imageBase64 && imageMimeType) {
      parts.push({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64,
        },
      });
    }

    const materialBlock = usingProvidedMaterial
      ? [
          cleanTopic ? `Student focus/topic: ${cleanTopic}` : '',
          cleanNotes ? `PROVIDED NOTES:\n${cleanNotes.slice(0, 45000)}` : '',
          hasPhoto ? 'PROVIDED PHOTO: Carefully read the attached photo of notes, textbook page, diagram, or question.' : '',
        ]
          .filter(Boolean)
          .join('\n\n')
      : `Topic: ${cleanTopic}`;

    const honestyClause = usingProvidedMaterial
      ? 'CRITICAL HONESTY RULE: Base everything strictly on the student’s provided notes/photo. If the attached image is blurry, cut off, blank, unreadable, or nonsensical, OR if the provided text is unreadable gibberish/too fragmented to use honestly, you MUST set materialReadable=false, explain specifically why in unreadableReason (and suggest re-uploading a clearer photo, pasting readable text, or switching to a general topic), and leave generated arrays/text empty. NEVER fabricate answers or claim content came from material you could not read.'
      : 'Generate accurate, student-friendly general study content for the requested subject and topic. Set materialReadable=true and unreadableReason="".';

    if (tool === 'quiz') {
      const safeCount = Math.max(2, Math.min(20, Number(questionCount) || 5));
      const qTypeDirective =
        questionType === 'multiple_choice'
          ? 'All questions MUST have questionType="multiple_choice" with exactly 4 distinct options, correctIndex (0-3), and rubricPoints=[].'
          : questionType === 'short_answer'
          ? 'All questions MUST have questionType="short_answer" with options=[], correctIndex=0, a concise correctAnswer string, 2-5 lowercase acceptableKeywords, and rubricPoints=[].'
          : questionType === 'long_answer'
          ? 'All questions MUST have questionType="long_answer" with options=[], correctIndex=0, a structured model correctAnswer (3-5 sentences), 3-5 lowercase acceptableKeywords, and 3-4 clear rubricPoints that a student answer should cover for full marks.'
          : 'Mix "multiple_choice" (4 options, correctIndex 0-3), "short_answer" (options=[], concise correctAnswer, acceptableKeywords), and optionally 1 "long_answer" (options=[], structured model answer, rubricPoints) suitable for exam prep.';

      parts.push({
        text: `Subject: ${subject}\nDifficulty: ${difficulty}\nQuestion count: ${safeCount}\nExam prep mode: ${examMode ? 'Yes (timed exam style)' : 'Standard practice'}\n\n${materialBlock}`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction:
            `You are Study Spark’s Quiz & Exam Prep Maker. ${languageInstruction(preferredLanguage)} Create ${safeCount} ${difficulty}-difficulty questions for ${subject}. ` +
            `${qTypeDirective} Assign a concise 1-4 word topicTag to every question (e.g. "Newton's Second Law" or "Thermodynamics"). Include a concise, helpful 1-2 sentence explanation for every question. ${honestyClause}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              materialReadable: { type: Type.BOOLEAN },
              unreadableReason: { type: Type.STRING },
              title: { type: Type.STRING },
              quizItems: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    questionType: { type: Type.STRING },
                    topicTag: { type: Type.STRING },
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    correctAnswer: { type: Type.STRING },
                    acceptableKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                    rubricPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                    explanation: { type: Type.STRING },
                  },
                  required: [
                    'questionType',
                    'topicTag',
                    'question',
                    'options',
                    'correctIndex',
                    'correctAnswer',
                    'acceptableKeywords',
                    'rubricPoints',
                    'explanation',
                  ],
                },
              },
            },
            required: ['materialReadable', 'unreadableReason', 'title', 'quizItems'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        materialReadable?: boolean;
        unreadableReason?: string;
        title?: string;
        quizItems?: Array<{
          questionType?: string;
          topicTag?: string;
          question: string;
          options?: string[];
          correctIndex?: number;
          correctAnswer?: string;
          acceptableKeywords?: string[];
          rubricPoints?: string[];
          explanation: string;
        }>;
      };

      if (usingProvidedMaterial && parsed.materialReadable === false) {
        res.json({
          unreadable: true,
          reason:
            parsed.unreadableReason ||
            'The supplied photo or notes could not be read clearly enough to build an accurate quiz. Try a clearer photo, paste text notes, or generate from a topic instead.',
        });
        return;
      }

      const normalizedItems = (parsed.quizItems || []).map((q, idx) => {
        const isLong =
          questionType === 'long_answer' ||
          (questionType === 'mixed' && q.questionType === 'long_answer');
        const isShort =
          !isLong &&
          (questionType === 'short_answer' ||
            (questionType === 'mixed' && q.questionType === 'short_answer') ||
            !q.options ||
            q.options.length < 2);
        const resolvedType = isLong
          ? ('long_answer' as const)
          : isShort
          ? ('short_answer' as const)
          : ('multiple_choice' as const);
        const safeOpts = resolvedType === 'multiple_choice' ? (q.options || []).slice(0, 4) : [];
        const safeIdx =
          resolvedType === 'multiple_choice'
            ? Math.max(0, Math.min(safeOpts.length - 1, Number(q.correctIndex) || 0))
            : 0;
        const resolvedAnswer =
          resolvedType === 'multiple_choice'
            ? q.correctAnswer || safeOpts[safeIdx] || ''
            : q.correctAnswer || '';
        return {
          id: `q_${idx + 1}`,
          questionType: resolvedType,
          topicTag: (q.topicTag || cleanTopic || subject).slice(0, 60),
          question: q.question,
          options: safeOpts,
          correctIndex: safeIdx,
          correctAnswer: resolvedAnswer,
          acceptableKeywords: (q.acceptableKeywords || []).slice(0, 8).map((k) => k.toLowerCase()),
          rubricPoints: (q.rubricPoints || []).slice(0, 6),
          explanation: q.explanation,
        };
      });

      if (normalizedItems.length === 0) {
        res.status(502).json({ error: 'No quiz questions were generated. Please try again with clearer input.' });
        return;
      }

      res.json({
        unreadable: false,
        basis,
        title: parsed.title || `${cleanTopic || subject} ${examMode ? 'Mock Exam' : 'Quiz'}`,
        quizItems: normalizedItems,
      });
      return;
    }

    if (tool === 'flashcards') {
      const safeCount = Math.max(3, Math.min(20, Number(cardCount) || 8));
      parts.push({
        text: `Subject: ${subject}\nCard count: ${safeCount}\n\n${materialBlock}`,
      });

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents: { parts },
        config: {
          systemInstruction:
            `You are Study Spark’s Flashcard Maker. ${languageInstruction(preferredLanguage)} Generate ${safeCount} crisp active-recall flashcards for ${subject}. ` +
            `Each card must have ONE clear question or term on "front" and a concise, accurate answer or definition on "back". ${honestyClause}`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              materialReadable: { type: Type.BOOLEAN },
              unreadableReason: { type: Type.STRING },
              title: { type: Type.STRING },
              flashcards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    front: { type: Type.STRING },
                    back: { type: Type.STRING },
                  },
                  required: ['front', 'back'],
                },
              },
            },
            required: ['materialReadable', 'unreadableReason', 'title', 'flashcards'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        materialReadable?: boolean;
        unreadableReason?: string;
        title?: string;
        flashcards?: Array<{ front: string; back: string }>;
      };

      if (usingProvidedMaterial && parsed.materialReadable === false) {
        res.json({
          unreadable: true,
          reason:
            parsed.unreadableReason ||
            'The supplied photo or notes could not be read clearly enough to build accurate flashcards. Try a clearer photo, paste text, or switch to a topic.',
        });
        return;
      }

      const todayKey = new Date().toISOString().slice(0, 10);
      const cards = (parsed.flashcards || []).map((c) => ({
        front: c.front,
        back: c.back,
        mastery: 'new' as const,
        intervalDays: 0,
        easeFactor: 2.5,
        nextReviewAt: todayKey,
        reviewCount: 0,
      }));

      if (cards.length === 0) {
        res.status(502).json({ error: 'No flashcards were generated. Please try again.' });
        return;
      }

      res.json({
        unreadable: false,
        basis,
        title: parsed.title || `${cleanTopic || subject} Flashcards`,
        flashcards: cards,
      });
      return;
    }

    // tool === 'summary'
    const formatGuides: Record<string, string> = {
      short:
        'Write a crisp, high-clarity short summary (around 120-180 words) in 2-3 short paragraphs focused only on the core ideas.',
      detailed:
        'Write a thorough, well-structured detailed summary organized into clean sections with headings, formulas/examples where relevant, and clear explanations.',
      bullets:
        'Write clean bullet-point revision notes grouped by subtopic. Keep each bullet punchy and scannable on mobile.',
      simple:
        'Write a friendly, jargon-free simple explanation using everyday analogies so a beginner grasps the core concept immediately.',
      exam:
        'Write an Exam Revision Summary structured into: 1) High-Yield Concepts, 2) Key Formulas or Facts to Memorize, 3) Common Exam Traps to Avoid, and 4) Quick 60-Second Self-Check.',
      key_terms:
        'Extract 6-12 essential Key Terms and Definitions into the keyTerms array, and provide a brief overview paragraph in bodyText.',
    };

    parts.push({
      text: `Subject: ${subject}\nSummary format: ${summaryFormat}\n\n${materialBlock}`,
    });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction:
          `You are Study Spark’s Summary Maker (Summary Generator). ${languageInstruction(preferredLanguage)} ${formatGuides[summaryFormat] || formatGuides.short} ` +
          `Format cleanly for comfortable mobile reading (short paragraphs, clean bullets, no cluttered markdown tables). ${honestyClause}`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            materialReadable: { type: Type.BOOLEAN },
            unreadableReason: { type: Type.STRING },
            title: { type: Type.STRING },
            bodyText: { type: Type.STRING },
            keyTerms: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                required: ['term', 'definition'],
              },
            },
          },
          required: ['materialReadable', 'unreadableReason', 'title', 'bodyText', 'keyTerms'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      materialReadable?: boolean;
      unreadableReason?: string;
      title?: string;
      bodyText?: string;
      keyTerms?: Array<{ term: string; definition: string }>;
    };

    if (usingProvidedMaterial && parsed.materialReadable === false) {
      res.json({
        unreadable: true,
        reason:
          parsed.unreadableReason ||
          'The supplied photo or notes could not be read clearly enough to summarize honestly. Try uploading a sharper image, pasting text, or entering a topic.',
      });
      return;
    }

    res.json({
      unreadable: false,
      basis,
      title: parsed.title || `${cleanTopic || subject} Summary`,
      bodyText: parsed.bodyText || '',
      keyTerms: parsed.keyTerms || [],
    });
  } catch (err) {
    const formatted = formatAiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/assistant', async (req, res) => {
  try {
    const {
      intent = 'chat',
      message = '',
      history = [],
      preferredLanguage = 'English',
      context = {},
    } = req.body as {
      intent?: 'explain' | 'quiz_idea' | 'flashcards_idea' | 'summary_idea' | 'plan' | 'restart' | 'chat';
      message?: string;
      history?: Array<{ role: 'student' | 'pip'; text: string }>;
      preferredLanguage?: 'English' | 'Telugu' | 'Hindi';
      context?: {
        subject?: string;
        educationLabel?: string;
        timetableSummary?: string;
        currentTopic?: string;
        currentNotes?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };
    };

    if (!message.trim()) {
      res.status(400).json({ error: 'Please write a message for Pip.' });
      return;
    }

    const ai = getAiClient();
    const contextParts: string[] = [];
    if (context.educationLabel) contextParts.push(`Student track: ${context.educationLabel}`);
    if (context.subject) contextParts.push(`Subject: ${context.subject}`);
    if (context.currentTopic) contextParts.push(`Current learning topic: ${context.currentTopic}`);
    if (context.currentNotes) contextParts.push(`Student's current notes:\n${context.currentNotes.slice(0, 25000)}`);
    if (context.timetableSummary) contextParts.push(`Upcoming timetable blocks:\n${context.timetableSummary}`);

    const intentRules: Record<string, string> = {
      explain:
        'Explain the topic simply or step by step with a concrete example. Ask a brief clarifying question if more context would help.',
      quiz_idea:
        'Give 2-3 interactive practice questions based on the student’s current learning material (or topic if no notes were shared), waiting for them to respond before revealing answers.',
      flashcards_idea:
        'Draft 4-5 concise front-and-back flashcard pairs based on the student’s current learning input so they can review quickly.',
      summary_idea:
        'Summarize the student’s current topic or notes clearly into crisp bullet points, noting whether it came from their provided notes or general knowledge.',
      plan: 'Suggest how to start the next study block calmly using only the timetable context provided.',
      restart:
        'The student feels stuck. Validate warmly without any guilt, and suggest ONE tiny 2-to-5-minute first step they can take right now.',
      chat: 'Answer conversationally, concisely, and warmly. Ask clarifying questions when needed.',
    };

    const convo = history.map((h) => `${h.role === 'student' ? 'Student' : 'Pip'}: ${h.text}`).join('\n');
    const promptText = `${contextParts.join('\n\n')}\n\nRecent chat:\n${convo}\n\nStudent: ${message}`;

    const parts: GeminiPart[] = [];
    if (context.imageBase64 && context.imageMimeType) {
      parts.push({ inlineData: { mimeType: context.imageMimeType, data: context.imageBase64 } });
    }
    parts.push({ text: promptText });

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction:
          `You are Pip, a warm, encouraging, respectful AI study companion inside Study Spark. ${languageInstruction(preferredLanguage)} Never lecture or nag like an impatient parent. If an attached photo is blurry or unreadable, say so honestly. ` +
          (intentRules[intent] || intentRules.chat),
      },
    });

    res.json({ text: response.text || 'I am here whenever you are ready to continue.' });
  } catch (err) {
    const formatted = formatAiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/comeback-question', async (req, res) => {
  try {
    const { subject = 'General', taskTitle = 'Study Session', currentTopic = '', currentNotes = '' } = req.body as {
      subject?: string;
      taskTitle?: string;
      currentTopic?: string;
      currentNotes?: string;
    };

    if (!currentNotes.trim() && !currentTopic.trim()) {
      res.json({
        fromNotes: false,
        question: `Write down or say one key idea you remember from "${taskTitle}" (${subject}) in one sentence.`,
        hint: 'Even a single keyword or formula counts as restarting momentum.',
        answer: 'Any honest one-sentence recall restarts your focus loop!',
      });
      return;
    }

    const ai = getAiClient();
    const promptBody = currentNotes.trim()
      ? `Generate ONE friendly 1-minute recall question from the student's current study notes on "${currentTopic || taskTitle}" (${subject}):\n\n${currentNotes.slice(0, 12000)}`
      : `Generate ONE friendly 1-minute warm-up recall question for "${currentTopic || taskTitle}" (${subject}).`;

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: promptBody,
      config: {
        systemInstruction: 'Return JSON with one short, encouraging 1-minute restart question, a gentle hint, and a concise answer.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            hint: { type: Type.STRING },
            answer: { type: Type.STRING },
          },
          required: ['question', 'hint', 'answer'],
        },
      },
    });

    const data = JSON.parse(response.text || '{}') as { question?: string; hint?: string; answer?: string };
    res.json({
      fromNotes: Boolean(currentNotes.trim()),
      question: data.question || `Recall one core idea from ${taskTitle}.`,
      hint: data.hint || 'Start with one keyword or formula.',
      answer: data.answer || 'Nice restart!',
    });
  } catch (err) {
    const formatted = formatAiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/weakness-analysis', async (req, res) => {
  try {
    const {
      subjects = [],
      difficultSubjects = [],
      quizSummaries = [],
      preferredLanguage = 'English',
    } = req.body as {
      subjects?: string[];
      difficultSubjects?: string[];
      quizSummaries?: Array<{
        title: string;
        subject: string;
        score: number;
        total: number;
        missedTopics: string[];
        missedQuestions: string[];
      }>;
      preferredLanguage?: 'English' | 'Telugu' | 'Hindi';
    };

    if (!quizSummaries || quizSummaries.length === 0) {
      res.json({
        hasEnoughData: false,
        summary: 'Complete at least one Quiz Maker or Mock Exam session so Pip can diagnose your actual strengths and weak topics.',
        weakTopics: [],
        nextSteps: [
          'Open Quiz & Exam Prep in AI Learning and complete a 5-question practice round.',
          'Mark any tough subjects in your study profile for extra timetable revision blocks.',
        ],
      });
      return;
    }

    const ai = getAiClient();
    const promptBody = [
      `Student subjects: ${subjects.join(', ') || 'General'}`,
      `Self-marked difficult subjects: ${difficultSubjects.join(', ') || 'None specified'}`,
      `Genuine completed quiz history:\n${JSON.stringify(quizSummaries.slice(0, 15), null, 2)}`,
    ].join('\n\n');

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: promptBody,
      config: {
        systemInstruction:
          `You are Study Spark's AI Weakness Detector. ${languageInstruction(preferredLanguage)} ` +
          'Analyze ONLY the genuine quiz scores and missed questions provided. Never invent scores or fake topics not present in the data. ' +
          'Return concise, supportive, actionable weakTopics (1 to 4 entries) and 2 to 3 concrete nextSteps.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            weakTopics: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  subject: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  accuracyPercent: { type: Type.INTEGER },
                  reason: { type: Type.STRING },
                  recommendedAction: { type: Type.STRING },
                },
                required: ['subject', 'topic', 'accuracyPercent', 'reason', 'recommendedAction'],
              },
            },
            nextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['summary', 'weakTopics', 'nextSteps'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      summary?: string;
      weakTopics?: Array<{
        subject: string;
        topic: string;
        accuracyPercent: number;
        reason: string;
        recommendedAction: string;
      }>;
      nextSteps?: string[];
    };

    res.json({
      hasEnoughData: true,
      summary: parsed.summary || 'Here is your study weakness breakdown based on completed quizzes.',
      weakTopics: (parsed.weakTopics || []).slice(0, 4),
      nextSteps: (parsed.nextSteps || []).slice(0, 4),
    });
  } catch (err) {
    const formatted = formatAiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/daily-challenge', async (req, res) => {
  try {
    const {
      subjects = [],
      weakTopics = [],
      studentLevel = '',
      preferredLanguage = 'English',
    } = req.body as {
      subjects?: string[];
      weakTopics?: string[];
      studentLevel?: string;
      preferredLanguage?: 'English' | 'Telugu' | 'Hindi';
    };

    const ai = getAiClient();
    const promptBody = [
      `Subjects: ${subjects.join(', ') || 'General Study'}`,
      `Weak or priority topics: ${weakTopics.join(', ') || 'Core concepts'}`,
      studentLevel ? `Track: ${studentLevel}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: promptBody,
      config: {
        systemInstruction:
          `You are Study Spark's Daily Challenge Coach. ${languageInstruction(preferredLanguage)} ` +
          'Generate exactly 3 realistic, 5-to-15-minute daily learning micro-challenges tailored to the student’s subjects and weak areas. ' +
          'Keep kind in ["quiz", "recall", "concept"] and xpReward between 20 and 50.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            challenges: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  subject: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  description: { type: Type.STRING },
                  kind: { type: Type.STRING },
                  xpReward: { type: Type.INTEGER },
                },
                required: ['title', 'subject', 'topic', 'description', 'kind', 'xpReward'],
              },
            },
          },
          required: ['challenges'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      challenges?: Array<{
        title: string;
        subject: string;
        topic: string;
        description: string;
        kind?: string;
        xpReward?: number;
      }>;
    };

    const normalized = (parsed.challenges || []).slice(0, 3).map((c) => ({
      title: c.title.slice(0, 140),
      subject: (c.subject || subjects[0] || 'General').slice(0, 80),
      topic: (c.topic || c.title).slice(0, 100),
      description: c.description.slice(0, 350),
      kind: (c.kind === 'quiz' || c.kind === 'recall' || c.kind === 'concept' ? c.kind : 'concept') as
        | 'quiz'
        | 'recall'
        | 'concept',
      xpReward: Math.max(15, Math.min(60, Number(c.xpReward) || 30)),
    }));

    if (normalized.length === 0) {
      res.status(502).json({ error: 'Could not generate daily challenges right now.' });
      return;
    }

    res.json({ challenges: normalized });
  } catch (err) {
    const formatted = formatAiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReady = import('vite').then(({ createServer: createViteServer }) =>
      createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      }).then((vite) => {
        viteMiddleware = vite.middlewares;
        return vite;
      })
    );

    app.use(async (req, res, next) => {
      try {
        if (!viteMiddleware) {
          await viteReady;
        }
        if (viteMiddleware) {
          viteMiddleware(req, res, next);
          return;
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Spark server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
