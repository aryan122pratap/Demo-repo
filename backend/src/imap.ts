import { ImapFlow, FetchMessageObject } from 'imapflow';
import { simpleParser } from 'mailparser';
import { v4 as uuidv4 } from 'uuid';
import type { ImapAccountConfig, EmailDoc } from './types';

export type NewEmailHandler = (email: EmailDoc) => Promise<void>;

export class ImapSyncManager {
  private accounts: ImapAccountConfig[];
  private handler: NewEmailHandler;

  constructor(accounts: ImapAccountConfig[], handler: NewEmailHandler) {
    this.accounts = accounts;
    this.handler = handler;
  }

  async start() {
    await Promise.all(this.accounts.map((acc) => this.startAccount(acc)));
  }

  private async startAccount(account: ImapAccountConfig) {
    const client = new ImapFlow({
      host: account.host,
      port: account.port,
      secure: account.secure,
      auth: { user: account.user, pass: account.pass },
      logger: false,
    });

    await client.connect();

    const folders = account.folders && account.folders.length > 0 ? account.folders : ['INBOX'];

    for (const folder of folders) {
      await this.syncFolder(client, account, folder);
    }

    // keep connection alive
    client.on('close', () => {
      setTimeout(() => this.startAccount(account), 5000);
    });
  }

  private async syncFolder(client: ImapFlow, account: ImapAccountConfig, folder: string) {
    const lock = await client.getMailboxLock(folder);
    try {
      // Backfill last 30 days
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const seqs = await client.search({ since });

      for await (const msg of client.fetch(seqs, { source: true, envelope: true, internalDate: true, headers: true })) {
        const email = await this.parseAndBuildEmail(account.accountId, folder, msg);
        await this.handler(email);
      }

      // Real-time IDLE
      (async () => {
        for await (const { notify } of client.idle({
          // keep idling indefinitely
          timeout: false,
        }) as any) {
          if (!notify) continue;
          if (notify === 'exists') {
            const uid = client.mailbox.uidNext - 1;
            if (uid > 0) {
              for await (const msg of client.fetch({ uid }, { source: true, envelope: true, internalDate: true, headers: true })) {
                const email = await this.parseAndBuildEmail(account.accountId, folder, msg);
                await this.handler(email);
              }
            }
          }
        }
      })().catch(() => {});
    } finally {
      lock.release();
    }
  }

  private async parseAndBuildEmail(accountId: string, folder: string, msg: FetchMessageObject): Promise<EmailDoc> {
    const stream = msg.source as any;
    const parsed = await simpleParser(stream);

    const subject = parsed.subject ?? '';
    const from = parsed.from?.text ?? parsed.from?.value?.map((v) => v.address).join(', ') ?? '';
    const to = parsed.to?.value?.map((v) => v.address || v.name).filter(Boolean) as string[];
    const cc = parsed.cc?.value?.map((v) => v.address || v.name).filter(Boolean) as string[] | undefined;
    const bcc = parsed.bcc?.value?.map((v) => v.address || v.name).filter(Boolean) as string[] | undefined;

    const text = parsed.text ?? parsed.html?.replace(/<[^>]+>/g, ' ') ?? '';

    const email: EmailDoc = {
      id: uuidv4(),
      accountId,
      folder,
      subject,
      from,
      to: to ?? [],
      cc,
      bcc,
      date: (msg.internalDate ?? new Date()).toISOString(),
      text,
      html: parsed.html ?? undefined,
      messageId: parsed.messageId ?? undefined,
      inReplyTo: parsed.inReplyTo ?? undefined,
      references: Array.isArray(parsed.references) ? parsed.references : parsed.references ? [parsed.references] : undefined,
      threadId: undefined,
      labels: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      classification: undefined,
    };

    return email;
  }
}
