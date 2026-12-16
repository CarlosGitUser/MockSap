import { Component, computed, input, linkedSignal } from '@angular/core';
import { avatarInitials } from './avatar-initials';

@Component({
  selector: 'app-avatar',
  host: { class: 'avatar', '[class.online]': 'online()', 'aria-hidden': 'true' },
  template: `
    @let src = imageUrl();
    @if (src && !imageFailed()) {
      <img [src]="src" alt="" (error)="imageFailed.set(true)">
    } @else {
      <ng-container>{{ initials() }}</ng-container>
    }
  `,
  styles: `
    :host {
      position: relative;
      aspect-ratio: 1;
    }

    :host(.online)::after {
      content: '';
      position: absolute;
      right: 0;
      bottom: 0;
      width: 30%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: #15803d;
      box-shadow: 0 0 0 2px var(--color-surface);
    }

    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
    }
  `,
})
export class Avatar {
  readonly label = input.required<string>();
  readonly online = input(false);
  readonly url = input<string | null>();

  protected readonly initials = computed(() => avatarInitials(this.label()));
  protected readonly imageUrl = computed(() => this.url()?.trim() || null);
  protected readonly imageFailed = linkedSignal({ source: this.imageUrl, computation: () => false });
}
