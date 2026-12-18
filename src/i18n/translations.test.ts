import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLanguageOption,
  getStatusLabel,
  LANGUAGE_OPTIONS,
  normalizeAppLanguage,
  t,
  TRANSLATIONS,
} from './translations';

test('TRANSLATIONS contains identical complete keys across all supported languages', () => {
  const baseKeys = Object.keys(TRANSLATIONS.tr).sort();
  assert.ok(baseKeys.length >= 60, 'Expected substantial translation key coverage');

  for (const opt of LANGUAGE_OPTIONS) {
    const dict = TRANSLATIONS[opt.code];
    assert.ok(dict, `Missing translation dictionary for ${opt.code}`);
    const keys = Object.keys(dict).sort();
    assert.deepEqual(keys, baseKeys, `Key mismatch for language ${opt.code}`);
    for (const k of keys) {
      const value = dict[k as keyof typeof dict];
      assert.equal(typeof value, 'string');
      assert.ok(value.trim().length > 0, `Empty translation for ${opt.code}.${k}`);
    }
  }
});

test('t() interpolates variables and falls back safely for unknown languages', () => {
  assert.equal(normalizeAppLanguage('en'), 'en');
  assert.equal(normalizeAppLanguage('ja'), 'ja');
  assert.equal(normalizeAppLanguage('xx'), 'tr');

  assert.equal(t('en', 'composerServerPlaceholder', { name: 'general' }), 'Message, GIF, or drop files in #general...');
  assert.equal(t('tr', 'emptyRoomTitle', { name: 'duyuru' }), 'duyuru odasına hoş geldiniz');
  assert.equal(getLanguageOption('ja').nativeName, '日本語');
  assert.equal(getStatusLabel('de', 'busy'), 'Beschäftigt');
  assert.equal(getStatusLabel('fr', 'dnd'), 'Ne pas déranger');
});
