import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import type { ImapAccountConfig } from './types';

const AccountsSchema = z.array(
  z.object({
    accountId: z.string(),
    host: z.string(),
    port: z.number().int().positive(),
    secure: z.boolean().default(false),
    user: z.string(),
    pass: z.string(),
    folders: z.array(z.string()).optional(),
  })
);

export const AppConfig = z
  .object({
    port: z.coerce.number().int().default(4000),
    elasticUrl: z.string().default('http://localhost:9200'),
    slackWebhookUrl: z.string().optional(),
    externalWebhookUrl: z.string().optional(),
    openaiApiKey: z.string().optional(),
    qdrantUrl: z.string().default('http://localhost:6333'),
    defaultBookingLink: z.string().optional(),
    imapAccountsJson: z.string().optional(),
  })
  .transform((cfg) => cfg);

export function loadEnv() {
  // dotenv is imported lazily in index.ts before calling this; here we just read process.env
  const parsed = AppConfig.parse({
    port: process.env.PORT,
    elasticUrl: process.env.ELASTICSEARCH_URL ?? process.env.ELASTIC_URL,
    slackWebhookUrl: process.env.SLACK_WEBHOOK_URL,
    externalWebhookUrl: process.env.EXTERNAL_WEBHOOK_URL,
    openaiApiKey: process.env.OPENAI_API_KEY,
    qdrantUrl: process.env.QDRANT_URL,
    defaultBookingLink: process.env.DEFAULT_BOOKING_LINK,
    imapAccountsJson: process.env.IMAP_ACCOUNTS_JSON,
  });
  return parsed;
}

export function loadImapAccounts(): ImapAccountConfig[] {
  if (process.env.IMAP_ACCOUNTS_JSON) {
    const data = JSON.parse(process.env.IMAP_ACCOUNTS_JSON);
    return AccountsSchema.parse(data);
  }
  const fallbackPath = path.join(process.cwd(), 'config', 'accounts.json');
  if (fs.existsSync(fallbackPath)) {
    const raw = fs.readFileSync(fallbackPath, 'utf8');
    return AccountsSchema.parse(JSON.parse(raw));
  }
  return [];
}
