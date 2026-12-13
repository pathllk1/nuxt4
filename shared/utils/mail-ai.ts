import type { ChatMessage } from '../../server/utils/ai-chat/providers/base';

export type MailAiAction = 'draft' | 'polish' | 'shorten' | 'formal' | 'reminder' | 'reply';

export const ALLOWED_MAIL_AI_ACTIONS: readonly MailAiAction[] = [
  'draft',
  'polish',
  'shorten',
  'formal',
  'reminder',
  'reply',
] as const;

export interface BuildMailAiPromptInput {
  action: MailAiAction;
  instruction?: string;
  subject?: string;
  draftBody?: string;
  to?: string[];
  senderName?: string;
  includeSubject?: boolean;
}

export interface ParsedMailAiResult {
  subject: string | null;
  body: string;
}

const QUOTE_SEPARATOR_REGEX = /\n(?:-{2,}\s*(?:Original Message|Forwarded message)\s*-{2,}|On\s+[^\n]{6,140}\s+wrote:\s*(?:\n|$))/i;

/**
 * Splits active reply draft text from any quoted reply/forward thread below it
 * so AI rewrites preserve the quoted email history untouched.
 */
export function splitDraftAndQuotedThread(rawBody: string): { activeDraft: string; quotedSuffix: string } {
  const normalized = String(rawBody || '').replace(/\r\n/g, '\n');
  const match = QUOTE_SEPARATOR_REGEX.exec(normalized);
  if (!match || match.index === undefined) {
    return { activeDraft: normalized.trim(), quotedSuffix: '' };
  }
  const activeDraft = normalized.slice(0, match.index).trim();
  const quotedSuffix = normalized.slice(match.index);
  return { activeDraft, quotedSuffix };
}

/**
 * Cleans CR/LF/NUL characters out of generated email subject lines.
 */
export function cleanGeneratedSubject(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[\r\n\0]+/g, ' ').replace(/^Subject:\s*/i, '').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 180) : null;
}

/**
 * Constructs safe, concise chat messages instructing the AI provider
 * to return strict JSON with { subject, body }.
 */
export function buildMailAiMessages(input: BuildMailAiPromptInput): ChatMessage[] {
  const action = ALLOWED_MAIL_AI_ACTIONS.includes(input.action) ? input.action : 'draft';
  const includeSubject = input.includeSubject !== false;
  const { activeDraft, quotedSuffix } = splitDraftAndQuotedThread(input.draftBody || '');

  const systemPrompt = [
    'You are a concise, professional business email writing assistant inside an enterprise ERP.',
    'Always respond with valid JSON ONLY (no markdown fences, no commentary outside JSON):',
    '{"subject":"<concise email subject>","body":"<plain text email body>"}',
    'Rules:',
    '- Use plain text only in "body" (clear paragraphs separated by \\n\\n, no HTML tags, no markdown **bold**).',
    '- Never invent fake invoice numbers, amounts, GSTINs, dates, or commitments not present in the user context.',
    '- Keep names and recipient context natural.',
    includeSubject
      ? '- Always generate or refine a clear, concise "subject" line.'
      : '- Keep "subject" as an empty string "" because the thread subject should stay unchanged.',
  ].join('\n');

  const actionDirectives: Record<MailAiAction, string> = {
    draft: 'Write a complete, polite, clear email based on the user instruction and context.',
    polish: 'Fix grammar, spelling, clarity, and professionalism while keeping the exact intent and facts intact.',
    shorten: 'Rewrite to be concise, direct, and easy to scan while preserving every key fact.',
    formal: 'Rewrite in a polished, formal business tone.',
    reminder: 'Rewrite or compose as a polite, professional follow-up / payment reminder without sounding aggressive.',
    reply: 'Write a direct, helpful reply to the quoted email thread based on the user instruction and draft notes.',
  };

  const contextParts: string[] = [
    `Task: ${actionDirectives[action]}`,
    input.senderName ? `Sender: ${input.senderName}` : '',
    input.to && input.to.length > 0 ? `Recipients: ${input.to.slice(0, 5).join(', ')}` : '',
    input.subject ? `Current Subject: ${input.subject}` : '',
    input.instruction ? `User Instruction: ${String(input.instruction).trim().slice(0, 1000)}` : '',
    activeDraft ? `Current Draft:\n${activeDraft.slice(0, 3500)}` : '',
    quotedSuffix ? `Quoted Email Thread (for context only, do NOT repeat it in your output):\n${quotedSuffix.slice(0, 2500)}` : '',
  ].filter(Boolean);

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: contextParts.join('\n\n') },
  ];
}

/**
 * Extracts { subject, body } from AI model output, handling JSON, fenced code blocks,
 * or plain text fallbacks safely.
 */
export function parseMailAiResponse(rawText: string, includeSubject = true): ParsedMailAiResult {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { subject: null, body: '' };
  }

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const jsonStart = unfenced.indexOf('{');
  const jsonEnd = unfenced.lastIndexOf('}');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    const candidate = unfenced.slice(jsonStart, jsonEnd + 1);
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object') {
        const body = typeof parsed.body === 'string' ? parsed.body.trim() : '';
        const subject = includeSubject ? cleanGeneratedSubject(parsed.subject) : null;
        if (body || subject) {
          return { subject, body };
        }
      }
    } catch {
      // Fall through to plain-text parsing
    }
  }

  const subjectLineMatch = unfenced.match(/^Subject:\s*(.+?)\r?\n+([\s\S]*)$/i);
  if (subjectLineMatch) {
    return {
      subject: includeSubject ? cleanGeneratedSubject(subjectLineMatch[1]) : null,
      body: String(subjectLineMatch[2] || '').trim(),
    };
  }

  return { subject: null, body: unfenced };
}
