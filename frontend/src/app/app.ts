import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <div class="flow-root min-h-screen">
      <main class="mx-auto my-8 max-w-6xl px-4 sm:my-12 sm:px-6 has-[app-chat-page]:max-w-7xl">
        <p class="brand">MockSap</p>
        <router-outlet />
      </main>
    </div>
  `,
})
export class App {}
