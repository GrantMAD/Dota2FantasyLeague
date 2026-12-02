import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TransferSuggestionsPanel } from './TransferSuggestionsPanel';

describe('TransferSuggestionsPanel disclosures', () => {
  it('describes historical signals and transfer-hit limitations without claiming AI', () => {
    const markup = renderToStaticMarkup(
      createElement(TransferSuggestionsPanel, {
        suggestions: [],
        summary: null,
        loading: false,
        error: null,
        actionLoading: false,
        isOpen: true,
        onToggle: () => undefined,
        onSelect: () => undefined,
      }),
    );

    expect(markup).toContain('Historical signals');
    expect(markup).toContain('historical context, not forecasts');
    expect(markup).toContain('do not calculate the net value of a transfer hit');
    expect(markup).not.toContain('AI Assist');
  });
});
