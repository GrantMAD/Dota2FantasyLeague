import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useClientTimeZone } from './useClientTimeZone';
import { useStoredBooleanFlag } from './useStoredBooleanFlag';

describe('SSR-safe client hooks', () => {
  it('returns UTC from useClientTimeZone during server rendering', () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    function TimeZoneProbe() {
      return React.createElement('span', null, useClientTimeZone());
    }

    expect(renderToStaticMarkup(React.createElement(TimeZoneProbe))).toBe('<span>UTC</span>');
  });

  it('keeps useStoredBooleanFlag false during server rendering even if window.localStorage is stubbed', () => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
    const originalWindowDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        localStorage: {
          getItem: () => 'true',
        },
      },
    });

    try {
      function FlagProbe() {
        const [collapsed] = useStoredBooleanFlag('sidebar-collapsed');
        return React.createElement('span', null, collapsed ? 'collapsed' : 'expanded');
      }

      expect(renderToStaticMarkup(React.createElement(FlagProbe))).toBe('<span>expanded</span>');
    } finally {
      if (originalWindowDescriptor) {
        Object.defineProperty(globalThis, 'window', originalWindowDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, 'window');
      }
    }
  });
});
