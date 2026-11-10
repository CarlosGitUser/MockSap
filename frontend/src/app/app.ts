import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<main><p class="brand">MockSap</p><router-outlet /></main>',
})
export class App {}
