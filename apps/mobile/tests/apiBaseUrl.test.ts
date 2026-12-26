import { expect, test } from '@jest/globals';
import { resolveApiBaseUrl } from '../src/transport/apiBaseUrl';

test('prefers configured env value', () => {
  expect(
    resolveApiBaseUrl('https://api.example.com/', 'web', 'https://demo.mytimemateapp.com', 'demo.mytimemateapp.com'),
  ).toBe('https://api.example.com');
});

test('falls back to same origin on demo web host without env', () => {
  expect(
    resolveApiBaseUrl(undefined, 'web', 'https://demo.mytimemateapp.com', 'demo.mytimemateapp.com'),
  ).toBe('https://demo.mytimemateapp.com');
  expect(resolveApiBaseUrl('  ', 'web', undefined, 'demo.mytimemateapp.com')).toBe(
    'https://demo.mytimemateapp.com',
  );
});

test('stays unconfigured on native and other web hosts', () => {
  expect(resolveApiBaseUrl(undefined, 'android', undefined, undefined)).toBeUndefined();
  expect(resolveApiBaseUrl(undefined, 'web', 'http://localhost:8081', 'localhost')).toBeUndefined();
});
