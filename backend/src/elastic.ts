import { Client } from '@elastic/elasticsearch';
import { EmailDoc } from './types';

const EMAIL_INDEX = 'emails';

export function createElasticClient(node: string) {
  return new Client({ node });
}

export async function ensureEmailIndex(client: Client) {
  const exists = await client.indices.exists({ index: EMAIL_INDEX });
  if (!exists) {
    await client.indices.create({
      index: EMAIL_INDEX,
      settings: {
        number_of_shards: 1,
        number_of_replicas: 0,
      },
      mappings: {
        dynamic: 'strict',
        properties: {
          accountId: { type: 'keyword' },
          folder: { type: 'keyword' },
          subject: { type: 'text' },
          from: { type: 'keyword' },
          to: { type: 'keyword' },
          cc: { type: 'keyword' },
          bcc: { type: 'keyword' },
          date: { type: 'date' },
          text: { type: 'text' },
          html: { type: 'text', index: false },
          messageId: { type: 'keyword' },
          threadId: { type: 'keyword' },
          inReplyTo: { type: 'keyword' },
          references: { type: 'keyword' },
          labels: { type: 'keyword' },
          classification: { type: 'keyword' },
          createdAt: { type: 'date' },
          updatedAt: { type: 'date' },
        },
      },
    });
  }
}

export async function indexEmail(client: Client, email: EmailDoc) {
  const { id, ...body } = email;
  await client.index({ index: EMAIL_INDEX, id, document: body });
}

export async function getEmail(client: Client, id: string): Promise<EmailDoc | null> {
  try {
    const res = await client.get({ index: EMAIL_INDEX, id });
    return { id, ...(res._source as any) } as EmailDoc;
  } catch (err: any) {
    if (err?.statusCode === 404) return null;
    throw err;
  }
}

export async function searchEmails(
  client: Client,
  params: { query?: string; accountId?: string; folder?: string; classification?: string; page?: number; pageSize?: number }
) {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 25;
  const must: any[] = [];
  if (params.query) {
    must.push({
      multi_match: {
        query: params.query,
        fields: ['subject^2', 'text', 'from'],
      },
    });
  }
  if (params.accountId) must.push({ term: { accountId: params.accountId } });
  if (params.folder) must.push({ term: { folder: params.folder } });
  if (params.classification) must.push({ term: { classification: params.classification } });

  const res = await client.search({
    index: EMAIL_INDEX,
    from: (page - 1) * pageSize,
    size: pageSize,
    sort: [{ date: 'desc' }],
    query: { bool: { must } },
  });
  const hits = (res.hits.hits as any[]).map((h) => ({ id: h._id, ...(h._source as any) }));
  return { total: res.hits.total as any, items: hits };
}

export async function updateClassification(client: Client, id: string, classification: string) {
  await client.update({
    index: EMAIL_INDEX,
    id,
    doc: { classification, updatedAt: new Date().toISOString() },
  });
}

export async function listAccounts(client: Client) {
  // Query distinct account ids from index using terms aggregation
  const res = await client.search({
    index: EMAIL_INDEX,
    size: 0,
    aggs: { accounts: { terms: { field: 'accountId', size: 100 } }, folders: { terms: { field: 'folder', size: 100 } } },
  });
  const accountBuckets = (res.aggregations as any)?.accounts?.buckets ?? [];
  const folderBuckets = (res.aggregations as any)?.folders?.buckets ?? [];
  return {
    accounts: accountBuckets.map((b: any) => b.key),
    folders: folderBuckets.map((b: any) => b.key),
  };
}
