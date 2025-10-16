import type { EmailClassification } from './types';

const KW = {
  interested: [
    'interested',
    "let's talk",
    'schedule a call',
    'book a call',
    'let us connect',
    'keen to',
    'sounds good',
    'proceed',
    'go ahead',
  ],
  meeting: ['calendar invite', 'meeting booked', 'scheduled', 'invite attached', 'booked a slot'],
  notInterested: ['not interested', 'no thanks', 'stop emailing', 'unsubscribe', 'remove me'],
  spam: ['viagra', 'crypto airdrop', 'lottery', 'winner', 'porn', 'casino'],
  ooo: ['out of office', 'auto-reply', 'autoreply', 'vacation', 'on leave', 'ooo'],
};

export function classifyHeuristic(subject: string, text: string): EmailClassification {
  const hay = `${subject}\n${text}`.toLowerCase();
  if (KW.ooo.some((k) => hay.includes(k))) return 'Out of Office';
  if (KW.meeting.some((k) => hay.includes(k))) return 'Meeting Booked';
  if (KW.notInterested.some((k) => hay.includes(k))) return 'Not Interested';
  if (KW.interested.some((k) => hay.includes(k))) return 'Interested';
  if (KW.spam.some((k) => hay.includes(k))) return 'Spam';
  return 'Uncategorized';
}
