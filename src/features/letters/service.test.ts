import { describe, expect, it } from 'vitest';
import { WriteDraftSchema } from '../capture/draft';
import { generateLetter } from './service';

const claude = {
  send: async () => ({
    content: [{ type: 'text', text: 'Dear Hiring Manager, I am excited about this role at Acme because your platform work matches my experience leading frontend and API projects. I recently shipped customer-facing improvements, collaborated across teams, and improved reliability with tests and monitoring. I would welcome the chance to contribute that same practical approach to your team. Thank you for your time and consideration.' }],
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
    expect(res.text).toContain('Dear Hiring Manager');
    expect(res.text).toContain('jane@x.com');
    expect(res.usage.inputTokens).toBe(1200);
    expect(res.usage.estimatedCostUsd).toBeGreaterThan(0);
  });

  it('retries when first output is signoff-only', async () => {
    let calls = 0;
    const retryClaude = {
      send: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            content: [{ type: 'text', text: 'Kind regards,\nJane' }],
            usage: { input_tokens: 100, output_tokens: 8 },
          };
        }
        return {
          content: [{ type: 'text', text: 'Dear Hiring Team, I am excited to apply for the Developer role at Acme. I have delivered customer-facing features, worked closely with design and QA, and improved reliability with tests and observability. I would welcome the chance to contribute the same practical execution and ownership to your team. Thank you for your time and consideration.' }],
          usage: { input_tokens: 110, output_tokens: 120 },
        };
      },
    };

    const draft = WriteDraftSchema.parse({ jobForm: { roleTitle: 'Developer', company: 'Acme' } });
    const profile = {
      resumeText: 'Built products', aboutMeText: '', fullName: 'Jane Doe', signOff: 'Kind regards', phone: '', email: 'jane@x.com', address: '',
      targetRoles: [], dealBreakers: [], styleSamples: [], bannedPhrases: [],
    };

    const res = await generateLetter(retryClaude as never, 'sk', profile, draft, {
      tone: 'Professional',
      length: 'Standard',
      model: 'claude-haiku-5-5',
      effort: 'low',
      emphasis: '',
    });
    expect(calls).toBe(2);
    expect(res.text).toContain('Dear Hiring Team');
  });
});
