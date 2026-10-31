import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class Toast {
  readonly msg = signal<{
    text: string;
    kind: 'ok' | 'err';
  } | null>(null);

  private t?: ReturnType<typeof setTimeout>;

  show(text: string, kind: 'ok' | 'err' = 'ok'): void {
    this.msg.set({ text, kind });

    clearTimeout(this.t);

    this.t = setTimeout(() => {
      this.msg.set(null);
    }, 3500);
  }

  error(
    error: unknown,
    fallback = 'Something went wrong. Please try again.',
  ): void {
    // Keep technical details available for developers, not end users.
    console.error('[Finetake API Error]', error);

    const status =
      typeof error === 'object' && error !== null && 'status' in error
        ? Number((error as { status: unknown }).status)
        : 0;

    let message = fallback;

    switch (status) {
      case 0:
        message = 'Unable to connect. Check your internet connection and try again.';
        break;

      case 400:
        message = 'Some of the information provided is invalid. Please review and try again.';
        break;

      case 401:
        message = 'Your session has expired. Please sign in again.';
        break;

      case 403:
        message = 'You do not have permission to perform this action.';
        break;

      case 404:
        message = 'This post could not be found. It may have been removed.';
        break;

      case 413:
        message = 'Your uploaded file is too large. Please choose a smaller file.';
        break;

      case 429:
        message = 'You are doing that too frequently. Please wait a moment and try again.';
        break;

      default:
        if (status >= 500) {
          message = 'Our server encountered a problem. Please try again shortly.';
        }
        break;
    }

    this.show(message, 'err');
  }
}