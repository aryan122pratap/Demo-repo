import { QdrantClient } from '@qdrant/js-client-rest';
import { v4 as uuidv4 } from 'uuid';
import OpenAI from 'openai';

const COLLECTION = 'onebox_docs';
const EMBEDDING_MODEL = 'text-embedding-3-small';
const CHAT_MODEL = 'gpt-4o-mini';

export interface RagDoc {
  id?: string;
  text: string;
  metadata?: Record<string, any>;
}

export class RagService {
  private client: QdrantClient;
  private openai?: OpenAI;
  private defaultBookingLink?: string;

  constructor(qdrantUrl: string, openaiApiKey?: string, defaultBookingLink?: string) {
    this.client = new QdrantClient({ url: qdrantUrl });
    this.defaultBookingLink = defaultBookingLink;
    if (openaiApiKey) this.openai = new OpenAI({ apiKey: openaiApiKey });
  }

  async ensureCollection() {
    const collections = await this.client.getCollections();
    const exists = collections.collections?.some((c) => c.name === COLLECTION);
    if (!exists) {
      await this.client.createCollection(COLLECTION, {
        vectors: { size: 1536, distance: 'Cosine' },
      } as any);
    }
  }

  private async embed(texts: string[]): Promise<number[][]> {
    if (!this.openai) {
      // Cheap local embedding fallback: hash-based (very rough!)
      return texts.map((t) => {
        const vec = new Array(64).fill(0);
        for (let i = 0; i < t.length; i++) vec[i % 64] += t.charCodeAt(i) / 255;
        return vec;
      });
    }
    const res = await this.openai.embeddings.create({ model: EMBEDDING_MODEL, input: texts });
    return res.data.map((d) => d.embedding as number[]);
  }

  async upsertDocs(docs: RagDoc[]) {
    await this.ensureCollection();
    const embeddings = await this.embed(docs.map((d) => d.text));
    const points = docs.map((d, i) => ({
      id: d.id ?? uuidv4(),
      vector: embeddings[i],
      payload: { text: d.text, ...(d.metadata ?? {}) },
    }));
    await this.client.upsert(COLLECTION, { points });
  }

  async suggestReply(contextEmail: string): Promise<string> {
    await this.ensureCollection();
    const [queryVec] = await this.embed([contextEmail]);
    const search = await this.client.search(COLLECTION, {
      vector: queryVec,
      limit: 3,
    } as any);
    const context = search.map((p: any) => p.payload?.text).filter(Boolean).join('\n---\n');

    const system = `You are a helpful SDR assistant drafting short, polite replies. If the lead is interested, include the booking link if provided.`;
    const user = `Email:
${contextEmail}

Relevant notes:
${context || '(none)'}
${this.defaultBookingLink ? `Booking link: ${this.defaultBookingLink}` : ''}

Write a concise, friendly reply in 2-5 sentences.`;

    if (!this.openai) {
      // Simple template fallback
      const link = this.defaultBookingLink ? ` You can book a slot here: ${this.defaultBookingLink}.` : '';
      return `Thank you for your email! I appreciate your interest. I'd be glad to move this forward.${link}`.trim();
    }

    const res = await this.openai.chat.completions.create({
      model: CHAT_MODEL,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0.3,
    });
    return res.choices[0]?.message?.content ?? 'Thank you! Looking forward to connecting.';
  }
}
