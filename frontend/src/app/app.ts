import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <div class="app-shell flow-root min-h-screen">
      <main class="app-main mx-auto my-8 max-w-6xl px-4 sm:my-12 sm:px-6 has-[app-chat-page]:max-w-7xl">
        <p class="brand">MockSap</p>
        <router-outlet />
      </main>
    </div>
  `,
  styles: `
    .app-shell:has(app-chat-page) {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      min-height: 0;
    }

    .app-main:has(app-chat-page) {
      box-sizing: border-box;
      display: flex;
      flex: 1;
      flex-direction: column;
      width: 100%;
      min-height: 0;
      margin-block: clamp(0.5rem, 2dvh, 1.5rem);
    }

    .app-main:has(app-chat-page) .brand {
      flex: none;
      margin: 0 0 0.5rem;
    }
  `,
})
export class App {}
