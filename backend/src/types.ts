export type EmailClassification =
  | "Interested"
  | "Meeting Booked"
  | "Not Interested"
  | "Spam"
  | "Out of Office"
  | "Uncategorized";

export interface EmailDoc {
  id: string; // elastic _id
  accountId: string;
  folder: string; // e.g., INBOX
  subject: string;
  from: string; // single address string
  to: string[];
  cc?: string[];
  bcc?: string[];
  date: string; // ISO string
  text: string;
  html?: string;
  messageId?: string;
  threadId?: string;
  inReplyTo?: string;
  references?: string[];
  labels: string[]; // arbitrary tags
  classification?: EmailClassification;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

export interface ImapAccountConfig {
  accountId: string; // unique id you choose for the account
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  folders?: string[]; // default ["INBOX"]
}
