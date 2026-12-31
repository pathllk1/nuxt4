import { createError } from 'h3';
import { WS_ENTITIES, type WsEntity } from './ws-pg-schema';

const ENTITY_SET = new Set<string>(WS_ENTITIES);
const KEY_REGEX = /^[\w:.|-]{1,200}$/;
const HASH_REGEX = /^[a-fA-F0-9]{16,128}$/;
const GUID_REGEX = /^[a-zA-Z0-9._:-]{4,128}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const BATCH_ID_REGEX = /^WS-[A-Za-z0-9_-]{8,64}$/;

export interface ManifestItem {
  key: string;
  hash: string;
}

export interface PlanEntityManifest {
  entity: WsEntity;
  items: ManifestItem[];
}

export interface PlanRequest {
  firmId: string;
  companyGuid: string;
  companyName: string;
  manifests: PlanEntityManifest[];
}

export interface UploadChunkRequest {
  firmId: string;
  entity: WsEntity;
  records: Record<string, unknown>[];
}

export const badRequest = (message: string) =>
  createError({ statusCode: 400, statusMessage: 'Bad Request', message });

export const assertEntity = (raw: unknown): WsEntity => {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!ENTITY_SET.has(s)) throw badRequest(`Invalid entity '${s}'.`);
  return s as WsEntity;
};

export const assertBatchId = (raw: unknown): string => {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!BATCH_ID_REGEX.test(s)) throw badRequest('Invalid batchId format.');
  return s;
};

export const cleanStr = (v: unknown, maxLen: number): string | null => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (s.length === 0) return null;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
};

export const cleanNum = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return n;
};

export const cleanInt = (v: unknown): number | null => {
  const n = cleanNum(v);
  if (n === null) return null;
  return Math.trunc(n);
};

export const cleanBool = (v: unknown): boolean => {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v === '1' || v.toLowerCase() === 'true';
  return false;
};

export const cleanDate = (v: unknown): string | null => {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim().slice(0, 10);
  return DATE_REGEX.test(s) ? s : null;
};

export const assertKey = (v: unknown, label = 'record_key'): string => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || s.length > 200 || !KEY_REGEX.test(s)) {
    throw badRequest(`Invalid ${label}: '${s.slice(0, 40)}'.`);
  }
  return s;
};

export const assertHash = (v: unknown): string => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!HASH_REGEX.test(s)) {
    throw badRequest(`Invalid row_hash format.`);
  }
  return s;
};

export const validatePlanRequest = (body: unknown): PlanRequest => {
  if (!body || typeof body !== 'object') throw badRequest('Request body is required.');
  const obj = body as Record<string, unknown>;

  const firmId = typeof obj.firmId === 'string' ? obj.firmId.trim() : '';
  const companyGuid = typeof obj.companyGuid === 'string' ? obj.companyGuid.trim() : '';
  const companyName = typeof obj.companyName === 'string' ? obj.companyName.trim() : '';

  if (!GUID_REGEX.test(companyGuid)) throw badRequest('Invalid companyGuid.');
  if (!companyName || companyName.length > 200) throw badRequest('Valid companyName is required.');

  if (!Array.isArray(obj.manifests) || obj.manifests.length === 0) {
    throw badRequest('At least one entity manifest is required.');
  }

  const manifests: PlanEntityManifest[] = [];
  const seenEntities = new Set<string>();

  for (const rawEntry of obj.manifests) {
    if (!rawEntry || typeof rawEntry !== 'object') throw badRequest('Malformed manifest entry.');
    const e = rawEntry as Record<string, unknown>;
    const entity = assertEntity(e.entity);
    if (seenEntities.has(entity)) throw badRequest(`Duplicate manifest for '${entity}'.`);
    seenEntities.add(entity);

    if (!Array.isArray(e.items)) throw badRequest(`Manifest items for '${entity}' must be an array.`);
    if (e.items.length > 50000) throw badRequest(`Manifest for '${entity}' exceeds 50,000 items.`);

    const items: ManifestItem[] = [];
    for (const rawItem of e.items) {
      if (!rawItem || typeof rawItem !== 'object') throw badRequest(`Malformed item in '${entity}'.`);
      const it = rawItem as Record<string, unknown>;
      items.push({
        key: assertKey(it.key, `${entity}.key`),
        hash: assertHash(it.hash),
      });
    }

    manifests.push({ entity, items });
  }

  return { firmId, companyGuid, companyName, manifests };
};

export const validateUploadChunkRequest = (body: unknown): UploadChunkRequest => {
  if (!body || typeof body !== 'object') throw badRequest('Request body is required.');
  const obj = body as Record<string, unknown>;
  const firmId = typeof obj.firmId === 'string' ? obj.firmId.trim() : '';
  const entity = assertEntity(obj.entity);

  if (!Array.isArray(obj.records) || obj.records.length === 0) {
    throw badRequest('records must be a non-empty array.');
  }
  if (obj.records.length > 500) {
    throw badRequest('Maximum 500 records per upload chunk (Vercel payload limit guard).');
  }

  const records: Record<string, unknown>[] = [];
  for (const rec of obj.records) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
      throw badRequest('Each record must be a JSON object.');
    }
    records.push(rec as Record<string, unknown>);
  }

  return { firmId, entity, records };
};
