import { describe, expect, it } from 'vitest';
import { calculateTavilyCredits, classifyTavilyError } from './tavily-utils';

describe('calculateTavilyCredits', () => {
  it('charges two credits for advanced search', () => {
    expect(calculateTavilyCredits(
      'search',
      { search_depth: 'advanced' },
      { results: [] }
    )).toBe(2);
  });

  it('prorates extract credits by successful URLs only', () => {
    expect(calculateTavilyCredits(
      'extract',
      { extract_depth: 'basic' },
      { results: [{}, {}], failed_results: [{}] }
    )).toBe(0.4);
  });

  it('does not charge for failed extracts', () => {
    expect(calculateTavilyCredits(
      'extract',
      { extract_depth: 'basic' },
      { results: [], failed_results: [{}, {}] }
    )).toBe(0);
  });

  it('charges map credits without instructions by successful pages', () => {
    expect(calculateTavilyCredits(
      'map',
      {},
      { results: Array.from({ length: 10 }, () => 'https://example.com') }
    )).toBe(1);
  });

  it('charges map credits by successful pages and instructions', () => {
    expect(calculateTavilyCredits(
      'map',
      { instructions: 'find pages' },
      { results: Array.from({ length: 12 }, () => 'https://example.com') }
    )).toBeCloseTo(2.4);
  });
});

describe('classifyTavilyError', () => {
  it.each([
    [429, 'TAVILY_RATE_LIMITED', true],
    [432, 'TAVILY_QUOTA_EXCEEDED', false],
    [433, 'TAVILY_QUOTA_EXCEEDED', false],
    [401, 'TAVILY_ACCESS_DENIED', false],
    [403, 'TAVILY_ACCESS_DENIED', false],
    [400, 'TAVILY_REQUEST_FAILED', false],
    [500, 'TAVILY_REQUEST_FAILED', true],
    [503, 'TAVILY_REQUEST_FAILED', true],
  ])('maps status %i to %s (retryable: %s)', (status, code, retryable) => {
    const error = classifyTavilyError(status);
    expect(error.source).toBe('TAVILY');
    expect(error.code).toBe(code);
    expect(error.retryable).toBe(retryable);
  });
});
