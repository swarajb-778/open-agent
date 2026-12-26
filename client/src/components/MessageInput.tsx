import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent, type Ref } from 'react';
import type { SpeechRecognitionStatus } from '../hooks/useSpeechRecognition.ts';
import { Icon } from './Icon.tsx';

type VoiceControl = {
  supported: boolean;
  status: SpeechRecognitionStatus;
  start: () => void;
  stop: () => void;
  abortedByCallerRef?: { readonly current: boolean };
};

type Props = {
  value: string;
  busy: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  voice?: VoiceControl;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

const MESSAGE_LIMIT = 4_000;

const LISTENING_BARS = [
  { height: 'h-3', delay: '0ms' },
  { height: 'h-5', delay: '150ms' },
  { height: 'h-4', delay: '300ms' },
  { height: 'h-5', delay: '450ms' },
  { height: 'h-2.5', delay: '600ms' },
] as const;

export function MessageInput({ value, busy, inputRef, voice, onChange, onSubmit }: Props) {
  const counterId = useId();
  const length = Array.from(value.trim()).length;
  const showCounter = length >= 3_500;
  const excess = length - MESSAGE_LIMIT;
  const overLimit = excess > 0;
  const announcement = useRef<HTMLSpanElement>(null);
  const wasOverLimit = useRef(overLimit);

  // Keep the live region quiet while the visible count changes within the same range.
  useEffect(() => {
    if (wasOverLimit.current === overLimit || !announcement.current) return;
    wasOverLimit.current = overLimit;
    announcement.current.textContent = overLimit
      ? 'Message exceeds the character limit.'
      : 'Message is back within the character limit.';
  }, [overLimit]);

  const voiceStatus = voice?.status ?? 'idle';
  const isListening = voiceStatus === 'listening';
  const isProcessing = voiceStatus === 'processing';
  const isVoiceActive = voiceStatus !== 'idle';
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const micButtonRef = useRef<HTMLButtonElement | null>(null);
  const prevStatusRef = useRef<SpeechRecognitionStatus>(voiceStatus);

  function setTextareaRef(node: HTMLTextAreaElement | null) {
    textareaRef.current = node;
    if (typeof inputRef === 'function') {
      inputRef(node);
    } else if (inputRef) {
      inputRef.current = node;
    }
  }

  useEffect(() => {
    const prevStatus = prevStatusRef.current;
    prevStatusRef.current = voiceStatus;

    if (prevStatus === 'idle' || voiceStatus !== 'idle') return;
    if (voice?.abortedByCallerRef?.current) return;

    const active = document.activeElement;
    const textarea = textareaRef.current;
    const canRestoreFocus =
      active === null || active === document.body || active === micButtonRef.current || active === textarea;
    if (!canRestoreFocus || !textarea) return;

    const len = textarea.value.length;
    textarea.focus();
    textarea.setSelectionRange(len, len);
  }, [voiceStatus, voice]);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Some browsers report the composition key as 229 at the IME boundary.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (voiceStatus === 'listening') {
        voice?.stop();
      } else if (isProcessing || overLimit) {
        return;
      } else {
        event.currentTarget.form?.requestSubmit();
      }
    }
  }

  function handleMicClick() {
    if (isListening) {
      voice?.stop();
    } else {
      voice?.start();
      textareaRef.current?.focus();
    }
  }

  return (
    <>
      {isVoiceActive && (
        <p role="status" aria-live="polite" className="mx-auto mb-2 max-w-3xl px-2 text-sm text-muted">
          {isListening ? 'Listening…' : 'Processing…'}
        </p>
      )}
      <span ref={announcement} className="sr-only" aria-live="polite" />
      {showCounter && (
        <p id={counterId} className={`mx-auto mb-2 max-w-3xl px-2 text-right text-sm ${overLimit ? 'text-danger' : 'text-muted'}`}>
          {length.toLocaleString('en-US')} / {MESSAGE_LIMIT.toLocaleString('en-US')}
          {overLimit && ` · Remove ${excess.toLocaleString('en-US')} ${excess === 1 ? 'character' : 'characters'}.`}
        </p>
      )}
      <form onSubmit={overLimit ? (event) => event.preventDefault() : onSubmit}
        className="mx-auto flex max-w-3xl items-end gap-3 rounded-panel bg-surface py-2.5 pl-6 pr-2.5 -outline-offset-2 has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-accent">
        <textarea ref={setTextareaRef} aria-label="Message" value={value} readOnly={isVoiceActive}
          aria-describedby={showCounter ? counterId : undefined}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown} rows={1} placeholder="Message QuietChat…"
          className="field-sizing-content max-h-48 min-h-11 flex-1 resize-none border-0 bg-transparent py-2.5 leading-6 text-text outline-none placeholder:text-muted focus-visible:outline-none" />
        <div className="flex shrink-0 items-center gap-2">
          {voice?.supported && isListening && (
            <div aria-hidden="true" data-testid="listening-bars"
              className="flex h-6 w-6 shrink-0 items-center justify-center gap-0.5">
              {LISTENING_BARS.map((bar, index) => (
                <span key={index} style={{ animationDelay: bar.delay }}
                  className={`listening-bar w-0.5 rounded-full bg-danger motion-reduce:animate-none ${bar.height}`} />
              ))}
            </div>
          )}
          {voice?.supported && (
            <button
              ref={micButtonRef}
              type="button"
              aria-label={isListening ? 'Stop voice input' : isProcessing ? 'Processing voice input' : 'Start voice input'}
              aria-pressed={isListening}
              aria-busy={isProcessing}
              disabled={isProcessing}
              onClick={handleMicClick}
              className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60 ${
                isListening
                  ? 'bg-danger text-surface hover:opacity-90'
                  : isProcessing
                    ? 'bg-accent-soft text-accent'
                    : 'bg-field text-muted hover:bg-hover hover:text-text'
              }`}
            >
              {isProcessing ? (
                <span aria-hidden="true"
                  className="size-4 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />
              ) : (
                <Icon name={isListening ? 'square' : 'mic'} />
              )}
            </button>
          )}
          <button type="submit" aria-label="Send message" disabled={busy || isVoiceActive || !length || overLimit}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-accent-text transition-colors hover:bg-accent-hover disabled:opacity-40">
            <Icon name="arrow-up" />
          </button>
        </div>
      </form>
    </>
  );
}
