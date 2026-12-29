// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../components/ErrorBoundary.jsx';

it('offers a reload and keeps progress unless the reset is confirmed', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.confirm = vi.fn(() => false);
  localStorage.setItem('kanjiApp:progress', 'saved');
  const Broken = () => { throw new Error('broken'); };
  render(createElement(ErrorBoundary, { language: 'en' }, createElement(Broken)));

  expect(screen.getByText('Reload')).toBeTruthy();
  fireEvent.click(screen.getByText('Reset local data'));
  expect(window.confirm).toHaveBeenCalled();
  expect(localStorage.getItem('kanjiApp:progress')).toBe('saved');
});
