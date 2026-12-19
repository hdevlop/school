/**
 * The key of a shortcut, in lower case, whatever the keyboard writes: with the
 * Arabic layout on, Ctrl and the F key say « ب ». The key's own code still
 * names the Latin letter printed beside it, on an AZERTY keyboard as on a
 * QWERTY one, so Ctrl+F stays Ctrl+F in both of a paper's languages.
 */
export function shortcutKey(event: { key: string; keyCode: number }) {
  const key = event.key.toLowerCase();
  return /^[^\x00-\x7f]+$/u.test(key) && event.keyCode >= 65 && event.keyCode <= 90 ? String.fromCharCode(event.keyCode).toLowerCase() : key;
}
