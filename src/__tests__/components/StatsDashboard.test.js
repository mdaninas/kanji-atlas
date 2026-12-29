// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StatsDashboard } from '../../components/StatsDashboard.jsx';
import { normalizeStats } from '../../hooks/useStudyStats.js';

function importFile(content) {
  const onImport = vi.fn();
  const { container } = render(createElement(StatsDashboard, {
    t: (key) => key, stats: normalizeStats({}), onImport, onReset: vi.fn(), onClose: vi.fn(),
  }));
  const file = new File([JSON.stringify(content)], 'progress.json', { type: 'application/json' });
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [file] } });
  return onImport;
}

describe('StatsDashboard import', () => {
  afterEach(cleanup);

  it('imports a valid export after confirmation', async () => {
    const content = { schemaVersion: 1, progress: { 日: { level: 1, correct: 2, incorrect: 0 } }, stats: {} };
    const onImport = importFile(content);
    fireEvent.click(await screen.findByText('statsConfirmProceed'));
    expect(onImport).toHaveBeenCalledWith(content);
  });

  it.each([
    ['missing progress', { schemaVersion: 1, progress: null, stats: {} }],
    ['a progress list', { schemaVersion: 1, progress: [], stats: {} }],
    ['damaged entries', { schemaVersion: 1, progress: { 日: 5 }, stats: {} }],
  ])('rejects a file with %s', async (_name, content) => {
    importFile(content);
    expect(await screen.findByText('statsImportError')).toBeTruthy();
    expect(screen.queryByText('statsConfirmProceed')).toBeNull();
  });
});
