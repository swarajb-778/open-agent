import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import useBackgroundDoneTitle from './useBackgroundDoneTitle.ts';

describe('useBackgroundDoneTitle', () => {
  let visibility: DocumentVisibilityState;

  function changeVisibility(state: DocumentVisibilityState) {
    visibility = state;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }

  beforeEach(() => {
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    document.title = 'Chat App';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks the title when a reply finishes in a hidden tab', () => {
    const { result } = renderHook(() => useBackgroundDoneTitle());
    changeVisibility('hidden');

    act(() => result.current());

    expect(document.title).toBe('(1) Chat App');
  });

  it('leaves the title unchanged when the tab is visible', () => {
    const { result } = renderHook(() => useBackgroundDoneTitle());

    act(() => result.current());

    expect(document.title).toBe('Chat App');
  });

  it('restores the original title when the tab becomes visible', () => {
    const { result } = renderHook(() => useBackgroundDoneTitle());
    changeVisibility('hidden');
    act(() => result.current());

    changeVisibility('visible');

    expect(document.title).toBe('Chat App');
  });

  it('keeps the marker on a visibility change while still hidden', () => {
    const { result } = renderHook(() => useBackgroundDoneTitle());
    changeVisibility('hidden');
    act(() => result.current());

    changeVisibility('hidden');

    expect(document.title).toBe('(1) Chat App');
  });

  it('does not stack markers when several replies finish', () => {
    const { result } = renderHook(() => useBackgroundDoneTitle());
    changeVisibility('hidden');

    act(() => {
      result.current();
      result.current();
    });

    expect(document.title).toBe('(1) Chat App');
  });

  it('returns the same callback across rerenders', () => {
    const { result, rerender } = renderHook(() => useBackgroundDoneTitle());
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });

  it('restores the title and removes the listener on unmount', () => {
    const removeListener = vi.spyOn(document, 'removeEventListener');
    const { result, unmount } = renderHook(() => useBackgroundDoneTitle());
    changeVisibility('hidden');
    act(() => result.current());

    unmount();

    expect(document.title).toBe('Chat App');
    expect(removeListener).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('ignores a reply that finishes after unmount', () => {
    const { result, unmount } = renderHook(() => useBackgroundDoneTitle());
    unmount();
    changeVisibility('hidden');

    act(() => result.current());

    expect(document.title).toBe('Chat App');
  });
});
