import { useState } from 'react';
import { api, errorText } from '@/lib/api';
import type { User } from '@/lib/types';
import { Sheet, type SheetAction } from './ui';

export const REASONS = [
  ['spam', 'Spam or a scam'], ['harassment', 'Harassment or hate'], ['sexual', 'Sexual content'],
  ['child', 'Harm to a child'], ['danger', 'Someone is in danger'], ['other', 'Something else'],
] as const;

/** Chat, report and block for one person, and for one message when it was opened from it. */
export function PersonMenu({ user, messageId, onChat, onBlocked, onClose }: {
  user: User | null; messageId?: string; onChat?(user: User): void; onBlocked(): void; onClose(): void;
}) {
  const [step, setStep] = useState<'menu' | 'report' | 'sent'>('menu');
  const [error, setError] = useState('');
  const close = () => { setStep('menu'); setError(''); onClose(); };
  if (!user) return null;
  const run = async (work: () => Promise<unknown>, then: () => void) => {
    try { await work(); then(); } catch (e) { setError(errorText(e)); }
  };
  const block: SheetAction = {
    label: `Block ${user.name}`, icon: 'ban-outline', danger: true,
    onPress: () => run(() => api('PUT', `/blocks/${user.id}`), () => { close(); onBlocked(); }),
  };
  if (step === 'report') {
    return (
      <Sheet open title={`Report ${user.name}`} text={error || 'What is wrong? They will not know that you reported them.'} onClose={close}
        actions={REASONS.map(([reason, label]) => ({
          label, onPress: () => run(() => api('POST', '/reports', { userId: user.id, reason, ...(messageId ? { messageId } : {}) }), () => setStep('sent')),
        }))} />
    );
  }
  if (step === 'sent') {
    return <Sheet open title="Report sent" text={error || 'Thank you. You can also block this person, so you no longer see each other.'} actions={[block]} onClose={close} />;
  }
  return (
    <Sheet open title={user.name} text={error || undefined} onClose={close}
      actions={[
        ...(onChat ? [{ label: 'Chat privately', icon: 'chatbubble-outline', onPress: () => { close(); onChat(user); } } as SheetAction] : []),
        { label: messageId ? 'Report this message' : 'Report', icon: 'flag-outline', onPress: () => setStep('report') },
        block,
      ]} />
  );
}
