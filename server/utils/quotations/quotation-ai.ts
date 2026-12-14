import { getProvider } from '../ai-chat/providers';
import { isValidModelId } from '../ai-chat/providers/base';
import {
  createDynamicTableNode,
  createParagraphNode,
  sanitizeQuotationDoc,
  type ProseMirrorNode,
} from '../../../shared/utils/quotation-doc';

interface AiBlockSpec {
  type: 'heading' | 'paragraph' | 'bullets' | 'numbered' | 'table';
  text?: string;
  level?: number;
  items?: string[];
  headers?: string[];
  rows?: string[][];
  tableMode?: 'plain' | 'boq';
  sectionRows?: number[];
}

export async function structureNotesToQuotationDoc(params: {
  provider: string;
  model: string;
  apiKey: string;
  rawNotes: string;
  docKind?: string;
}): Promise<ProseMirrorNode> {
  const provider = getProvider(params.provider);
  if (!isValidModelId(params.model)) {
    throw new Error(`Invalid AI model identifier: "${params.model}"`);
  }

  const systemPrompt = [
    'You convert rough commercial quotation notes, BOQs, or rate lists into a clean structured JSON layout.',
    'Support ANY table structure: itemized Qty/Rate/Amount BOQs, hierarchical panel descriptions with blank-number section rows, or multi-column rate matrices (e.g. Motor HP vs RPM prices without Qty/Amount).',
    'Never invent prices or quantities that are not in the user notes.',
    'Respond with STRICT JSON ONLY (no markdown fences) matching:',
    '{"blocks":[{"type":"heading","level":2,"text":"..."},{"type":"paragraph","text":"..."},{"type":"bullets","items":["..."]},{"type":"numbered","items":["..."]},{"type":"table","tableMode":"plain|boq","headers":["Col1","Col2"],"rows":[["...","..."]],"sectionRows":[0]}]}',
  ].join(' ');

  let rawResponse = '';
  for await (const chunk of provider.chat({
    apiKey: params.apiKey,
    model: params.model,
    messages: [
      { role: 'system', content: systemPrompt },
      {
        role: 'user',
        content: `Document kind: ${params.docKind || 'QUOTATION'}\n\nSource notes:\n${params.rawNotes.slice(0, 14000)}`,
      },
    ],
    temperature: 0.2,
    maxTokens: 3000,
  })) {
    if (chunk.error) {
      throw new Error(chunk.error);
    }
    if (chunk.content) {
      rawResponse += chunk.content;
    }
  }

  const cleaned = rawResponse
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  let parsed: { blocks?: AiBlockSpec[] };
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AI response could not be parsed as structured JSON. Please retry.');
  }

  if (!parsed || !Array.isArray(parsed.blocks) || parsed.blocks.length === 0) {
    throw new Error('AI returned an empty layout.');
  }

  const content: ProseMirrorNode[] = [];
  for (const block of parsed.blocks) {
    if (block.type === 'heading' && block.text) {
      content.push({
        type: 'heading',
        attrs: { level: block.level && block.level >= 1 && block.level <= 3 ? block.level : 2 },
        content: [{ type: 'text', text: String(block.text) }],
      });
    } else if (block.type === 'paragraph' && block.text) {
      content.push(createParagraphNode(String(block.text)));
    } else if ((block.type === 'bullets' || block.type === 'numbered') && Array.isArray(block.items)) {
      const items = block.items
        .map(s => String(s || '').trim())
        .filter(Boolean)
        .map(text => ({ type: 'listItem', content: [createParagraphNode(text)] }));
      if (items.length > 0) {
        content.push({
          type: block.type === 'numbered' ? 'orderedList' : 'bulletList',
          content: items,
        });
      }
    } else if (block.type === 'table' && Array.isArray(block.headers) && block.headers.length > 0) {
      const headers = block.headers.map(h => String(h || ''));
      const rows = Array.isArray(block.rows)
        ? block.rows.map(r => headers.map((_, idx) => String(r?.[idx] ?? '')))
        : [headers.map(() => '')];
      const tableNode = createDynamicTableNode({
        headers,
        rows,
        tableMode: block.tableMode === 'boq' ? 'boq' : 'plain',
      });
      if (Array.isArray(block.sectionRows) && Array.isArray(tableNode.content)) {
        for (const rowIdx of block.sectionRows) {
          const target = tableNode.content[rowIdx + 1];
          if (target) {
            target.attrs = { ...(target.attrs || {}), rowRole: 'section_header' };
          }
        }
      }
      content.push(tableNode);
    }
  }

  return sanitizeQuotationDoc({
    type: 'doc',
    content: content.length > 0 ? content : [createParagraphNode('')],
  });
}
