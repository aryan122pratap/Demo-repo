import axios from 'axios';
import type { EmailDoc } from './types';

export async function notifyInterested(email: EmailDoc, slackWebhookUrl?: string, externalWebhookUrl?: string) {
  const text = `Interested email from ${email.from} — ${email.subject}`;
  if (slackWebhookUrl) {
    try {
      await axios.post(slackWebhookUrl, { text });
    } catch (e) {
      // ignore
    }
  }
  if (externalWebhookUrl) {
    try {
      await axios.post(externalWebhookUrl, {
        event: 'email.interested',
        email,
      });
    } catch (e) {
      // ignore
    }
  }
}
