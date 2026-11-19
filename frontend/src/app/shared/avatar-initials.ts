export function avatarInitials(label: string): string {
  const words = label.trim().normalize('NFC').split(/\s+/u);
  const firstInitial = Array.from(words[0])[0] ?? '';
  const lastInitial = words.length > 1 ? Array.from(words[words.length - 1])[0] : '';
  return (firstInitial + lastInitial).toLocaleUpperCase('es') || '?';
}
