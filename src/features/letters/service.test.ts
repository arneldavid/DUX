import { describe, expect, it } from 'vitest';
import { WriteDraftSchema } from '../capture/draft';
import { generateLetter } from './service';

const claude = {
  send: async () => ({
    content: [{ type: 'text', text: 'Generated letter text.' }],
    usage: { input_tokens: 1200, output_tokens: 300 },
  }),
};

describe('letter service', () => {
  it('returns text with usage and estimated cost', async () => {
    const draft = WriteDraftSchema.parse({ jobForm: { roleTitle: 'Developer', company: 'Acme' } });
    const profile = {
      resumeText: 'Built products', aboutMeText: '', fullName: 'Jane Doe', signOff: 'Kind regards', phone: '', email: 'jane@x.com', address: '',
      targetRoles: [], dealBreakers: [], styleSamples: [], bannedPhrases: [],
    };
    const res = await generateLetter(claude as never, 'sk', profile, draft, {
      tone: 'Professional',
      length: 'Standard',
      model: 'claude-haiku-5-5',
      effort: 'low',
      emphasis: '',
    });
    expect(res.text).toContain('Generated letter text.');
    expect(res.text).toContain('jane@x.com');
    expect(res.usage.inputTokens).toBe(1200);
    expect(res.usage.estimatedCostUsd).toBeGreaterThan(0);
  });
});
