import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { RichResponse } from '../src/components/RichResponse';
it('renders unsafe markup and link protocols without executing or embedding them', () => {
  const html = renderToStaticMarkup(
    <RichResponse
      onApproval={() => {}}
      content={
        '<script>alert(1)</script>\n\n[unsafe](javascript:alert(1))\n\n![remote](https://example.com/tracker.png)'
      }
    />,
  );
  expect(html).not.toContain('<script');
  expect(html).not.toContain('href="javascript:');
  expect(html).not.toContain('<img');
  expect(html).toContain('[Image: remote]');
});
it('renders new reusable blocks through validated fixtures with copy and review controls', () => {
  const fixture = {
    version: 1,
    blocks: [
      { type: 'code', title: 'Example', language: 'text', code: 'literal <script>' },
      {
        type: 'file-change',
        path: 'fixture.txt',
        before: 'before',
        after: 'after',
        reason: 'Preview only',
      },
      {
        type: 'handoff',
        title: 'Handoff',
        summary: 'Fixture',
        completed: ['one'],
        pending: ['two'],
        blockers: [],
      },
      {
        type: 'timeline',
        title: 'Timeline',
        events: [
          {
            timestamp: new Date().toISOString(),
            agent: 'fixture',
            event: 'step',
            detail: 'fixture evidence',
            source: 'test fixture',
          },
        ],
      },
      { type: 'diagnostic', title: 'Offline', severity: 'error', message: 'No endpoint' },
      { type: 'checklist', title: 'Tasks', items: [{ label: 'task', checked: false }] },
    ],
  };
  const html = renderToStaticMarkup(
    <RichResponse
      content={JSON.stringify(fixture)}
      onApproval={() => {}}
      values={{ '5:0': true }}
      onChecklist={() => {}}
    />,
  );
  expect(html).toContain('Copy');
  expect(html).toContain('&lt;script&gt;');
  expect(html).toContain('preview only');
  expect(html).toContain('Model-supplied timeline');
  expect(html).toContain('checked=""');
});
it('falls back safely to Markdown when structured output is invalid', () => {
  const html = renderToStaticMarkup(
    <RichResponse
      content={'{"version":1,"blocks":[{"type":"execute","code":"malicious()"}]}'}
      onApproval={() => {}}
    />,
  );
  expect(html).toContain('malicious()');
  expect(html).not.toContain('<script');
});
