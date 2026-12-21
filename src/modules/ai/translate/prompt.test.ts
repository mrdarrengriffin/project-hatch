import { describe, expect, it } from 'vitest';
import { answerText, parseSuggestions, translateInput, translateMessages } from './prompt';

describe('menu translation suggestions', () => {
  const asked = ['Fries', 'No onion', 'Margherita'];

  it('reads a JSON answer, even in a code fence', () => {
    expect(parseSuggestions('Here you go:\n```json\n{"Fries": "Frytki", "No onion": "Bez cebuli"}\n```', asked)).toEqual({ Fries: 'Frytki', 'No onion': 'Bez cebuli' });
    expect(parseSuggestions({ Margherita: 'Margherita' }, asked)).toEqual({ Margherita: 'Margherita' });
  });

  it('keeps only wordings that were asked, with text', () => {
    expect(parseSuggestions({ Fries: '  ', Burger: 'Burger', 'No onion': 3, Margherita: 'Margherita' }, asked)).toEqual({ Margherita: 'Margherita' });
  });

  it('gives nothing for an answer it can’t read', () => {
    expect(parseSuggestions('Sorry, I can’t help with that.', asked)).toEqual({});
    expect(parseSuggestions('{not json', asked)).toEqual({});
    expect(parseSuggestions(['Frytki'], asked)).toEqual({});
  });

  it('turns away a runaway answer', () => {
    expect(parseSuggestions({ Fries: 'x'.repeat(300) }, asked)).toEqual({});
  });

  it('asks in the language named, with the wordings as JSON', () => {
    const [system, user] = translateMessages('Polish', asked);
    expect(system!.content).toContain('into Polish');
    expect(JSON.parse(user!.content)).toEqual(asked);
  });

  it('finds the text in either reply shape', () => {
    expect(answerText({ response: '{}' })).toBe('{}');
    expect(answerText({ choices: [{ message: { content: 'x' } }] })).toBe('x');
  });
});

describe('translation requests by maker', () => {
  it('sends Anthropic models the Messages format, others a chat', () => {
    const a = translateInput('anthropic/claude-haiku-5.5', 'French', ['Fries']);
    expect(a.system).toContain('into French');
    expect(a.messages).toEqual([{ role: 'user', content: '["Fries"]' }]);
    expect(a).not.toHaveProperty('temperature');
    const c = translateInput('@cf/meta/llama-3.3-70b-instruct-fp8-fast', 'French', ['Fries']);
    expect((c.messages as { role: string }[]).map((m) => m.role)).toEqual(['system', 'user']);
  });

  it('reads an Anthropic reply', () => {
    expect(answerText({ content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '{"Fries":"Frites"}' }] })).toBe('{"Fries":"Frites"}');
  });
});
