import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <div class="flow-root min-h-screen">
      <main>
        <p class="brand">MockSap</p>
        <router-outlet />
      </main>
    </div>
  `,
})
export class App {}
