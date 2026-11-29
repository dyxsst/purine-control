import { describe, expect, it } from 'vitest';
import { TRANSIENT_AI_ERRORS, classifyError, thinkingFor } from './provider';

// Shape of the errors the Firebase AI SDK throws for HTTP failures.
const firebaseError = (status: number, text: string) =>
  Object.assign(new Error(`AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/models/x:generateContent: [${status} ] ${text} (AI/fetch-error)`), {
    code: 'fetch-error',
    customErrorData: { status, statusText: '' },
  });

describe('classifyError', () => {
  it('reads the HTTP status instead of calling every Firebase fetch-error "no connection"', () => {
    expect(classifyError(firebaseError(503, 'The model is overloaded.')).kind).toBe('busy');
    expect(classifyError(firebaseError(429, 'Resource has been exhausted.')).kind).toBe('quota');
    expect(classifyError(firebaseError(403, 'App Check token is invalid.')).kind).toBe('auth');
    expect(classifyError(firebaseError(404, 'models/x is not found.')).kind).toBe('model');
    expect(classifyError(firebaseError(400, 'Invalid argument.')).kind).toBe('invalid');
    expect(classifyError(firebaseError(503, 'x')).status).toBe(503);
  });

  it('recognizes timeouts and real network failures', () => {
    expect(classifyError(new DOMException('Timeout has expired.', 'AbortError')).kind).toBe('timeout');
    expect(classifyError(new Error('AI: Error fetching from https://x: Failed to fetch (AI/error)')).kind).toBe('offline');
  });

  it('reads the status of own-key errors', () => {
    expect(classifyError(Object.assign(new Error('429 {"error":{}}'), { status: 429 })).kind).toBe('quota');
    expect(classifyError(new Error('500 {"error":{}}')).kind).toBe('busy');
  });

  it('keeps meals as pending only for problems that pass', () => {
    expect([...TRANSIENT_AI_ERRORS].sort()).toEqual(['busy', 'offline', 'quota', 'timeout']);
  });
});

describe('thinkingFor', () => {
  it('asks Gemini 3 and later for low thinking, and leaves 2.x alone', () => {
    expect(thinkingFor('gemini-3.8-flash')).toEqual({ thinkingLevel: 'LOW' });
    expect(thinkingFor('gemini-3.5-flash-lite')).toEqual({ thinkingLevel: 'LOW' });
    expect(thinkingFor('gemini-4-argon')).toEqual({ thinkingLevel: 'LOW' });
    expect(thinkingFor('gemini-2.5-flash')).toBeUndefined();
  });
});
