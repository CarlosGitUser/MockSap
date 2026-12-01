import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Avatar } from './avatar';

describe('Avatar', () => {
  let fixture: ComponentFixture<Avatar>;
  let host: HTMLElement;
  const profileUrl = 'https://example.com/profile.png';

  beforeEach(() => {
    fixture = TestBed.createComponent(Avatar);
    fixture.componentRef.setInput('label', 'Ángela María Núñez');
    host = fixture.nativeElement;
  });

  function setUrl(url: string | null | undefined) {
    fixture.componentRef.setInput('url', url);
    fixture.detectChanges();
  }

  it('renders a decorative image with the provided URL', () => {
    setUrl('  ' + profileUrl + '  ');

    const image = host.querySelector('img')!;
    expect(image.getAttribute('src')).toBe(profileUrl);
    expect(image.alt).toBe('');
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.textContent?.trim()).toBe('');
  });

  it.each([undefined, null, '', '   '])('shows initials when the URL is %j', (url) => {
    setUrl(url);

    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent?.trim()).toBe('ÁN');
  });

  it('shows initials on image error and retries rendering when the URL changes', () => {
    setUrl(profileUrl);
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent?.trim()).toBe('ÁN');

    setUrl('https://example.com/new-profile.png');

    expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.com/new-profile.png');
    expect(host.textContent?.trim()).toBe('');
  });
});
