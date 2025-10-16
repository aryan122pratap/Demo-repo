import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import pino from 'pino';
import { loadEnv, loadImapAccounts } from './config';
import { createElasticClient, ensureEmailIndex, indexEmail, searchEmails, getEmail, updateClassification, listAccounts } from './elastic';
import { ImapSyncManager } from './imap';
import { classifyHeuristic } from './classifier';
import { notifyInterested } from './notify';
import { RagService } from './rag';
import type { EmailDoc } from './types';

const logger = pino({ transport: { target: 'pino-pretty' } });

async function main() {
  const cfg = loadEnv();
  const imapAccounts = loadImapAccounts();

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

  const es = createElasticClient(cfg.elasticUrl);
  await ensureEmailIndex(es);

  const rag = new RagService(cfg.qdrantUrl, cfg.openaiApiKey, cfg.defaultBookingLink);
  await rag.ensureCollection();

  // Health
  app.get('/health', async (_req, res) => {
    try {
      const info = await es.info();
      res.json({ ok: true, elastic: info.name });
    } catch (e: any) {
      res.status(500).json({ ok: false, error: e?.message });
    }
  });

  // Accounts and folders (from ES agg) and configured accounts
  app.get('/api/meta', async (_req, res) => {
    const { accounts, folders } = await listAccounts(es);
    res.json({ indexed: { accounts, folders }, configured: imapAccounts.map((a) => a.accountId) });
  });

  // Search emails
  app.get('/api/emails', async (req, res) => {
    const { q, accountId, folder, classification, page = '1', pageSize = '25' } = req.query as any;
    const result = await searchEmails(es, {
      query: q,
      accountId,
      folder,
      classification,
      page: Number(page),
      pageSize: Number(pageSize),
    });
    res.json(result);
  });

  app.get('/api/emails/:id', async (req, res) => {
    const email = await getEmail(es, req.params.id);
    if (!email) return res.status(404).json({ error: 'Not found' });
    res.json(email);
  });

  app.post('/api/emails/:id/label', async (req, res) => {
    const { classification } = req.body as { classification: string };
    await updateClassification(es, req.params.id, classification);
    res.json({ ok: true });
  });

  // RAG docs upsert
  app.post('/api/rag/docs', async (req, res) => {
    const { docs } = req.body as { docs: { id?: string; text: string; metadata?: Record<string, any> }[] };
    await rag.upsertDocs(docs);
    res.json({ ok: true, count: docs.length });
  });

  app.post('/api/suggest-reply', async (req, res) => {
    const { text } = req.body as { text: string };
    const suggestion = await rag.suggestReply(text);
    res.json({ suggestion });
  });

  const server = app.listen(cfg.port, () => {
    logger.info(`API listening on :${cfg.port}`);
  });

  // IMAP sync and pipeline
  if (imapAccounts.length === 0) {
    logger.warn('No IMAP accounts configured. Set IMAP_ACCOUNTS_JSON or config/accounts.json');
  } else {
    const imap = new ImapSyncManager(imapAccounts, async (email: EmailDoc) => {
      // classify
      const classification = classifyHeuristic(email.subject, email.text);
      email.classification = classification;
      email.updatedAt = new Date().toISOString();

      // index
      await indexEmail(es, email);

      if (classification === 'Interested') {
        await notifyInterested(email, cfg.slackWebhookUrl, cfg.externalWebhookUrl);
      }
    });

    imap.start().catch((e) => logger.error(e, 'IMAP sync failed'));
  }

  const close = async () => {
    logger.info('Shutting down...');
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
