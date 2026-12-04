import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FantasyPlayer } from '@/types/fantasy';
import { TransferSquadPanel } from './TransferSquadPanel';

const outgoingPlayer: FantasyPlayer = {
  id: 1,
  name: 'Outgoing Carry',
  primary_role: 'Carry',
  current_price: 10,
};
const incomingPlayer: FantasyPlayer = {
  id: 2,
  name: 'Incoming Carry',
  primary_role: 'Carry',
  current_price: 11,
};

function renderTransferReview(options: {
  freeTransfers: number;
  selectedTransferBudgetAfter: number;
}) {
  return renderToStaticMarkup(createElement(TransferSquadPanel, {
    isBuilding: false,
    ownedPlayerIds: [outgoingPlayer.id],
    ownedPlayersMap: new Map([[outgoingPlayer.id, outgoingPlayer]]),
    players: [outgoingPlayer, incomingPlayer],
    selectedPlayerOut: outgoingPlayer.id,
    actionLoading: false,
    onSelectPlayerOut: () => undefined,
    build: {
      totalSelected: 0,
      spotsRemaining: 0,
      selectedRolesFilled: new Map(),
      buildingSelections: new Map(),
      benchSlotsTotal: 3,
      benchSelections: [],
      selectionCost: 0,
      neededStarterRoles: [],
      onRemoveSelection: () => undefined,
      onSubmit: () => undefined,
    },
    review: {
      selectedPlayerIn: incomingPlayer.id,
      selectedPlayerInDetails: incomingPlayer,
      selectedPlayerOutDetails: outgoingPlayer,
      rolesMatch: true,
      outgoingPlayerCost: 10,
      incomingPlayerPrice: 11,
      outgoingRecentForm: null,
      incomingRecentForm: null,
      freeTransfers: options.freeTransfers,
      selectedTransferBudgetAfter: options.selectedTransferBudgetAfter,
      selectedRecentFormDelta: null,
      onSubmit: () => undefined,
    },
  }));
}

describe('TransferSquadPanel transfer review', () => {
  beforeAll(() => {
    (globalThis as typeof globalThis & { React: typeof React }).React = React;
  });

  it('shows the 4-point hit and blocks confirmation when estimated bank is negative', () => {
    const markup = renderTransferReview({
      freeTransfers: 0,
      selectedTransferBudgetAfter: -0.5,
    });

    expect(markup).toContain('4-point hit');
    expect(markup).toContain('Insufficient bank');
    const confirmButton = markup.match(/<button[^>]*data-tour="transfers-action"[^>]*>/)?.[0];
    expect(confirmButton).toContain('disabled=""');
  });

  it('shows remaining free transfers and no hit when one is available', () => {
    const markup = renderTransferReview({
      freeTransfers: 1,
      selectedTransferBudgetAfter: 2,
    });

    expect(markup).toContain('No points hit');
    expect(markup).toContain('1 free transfer available; 0 after this swap.');
    expect(markup).not.toContain('Insufficient bank');
    const confirmButton = markup.match(/<button[^>]*data-tour="transfers-action"[^>]*>/)?.[0];
    expect(confirmButton).not.toContain('disabled=""');
  });
});
