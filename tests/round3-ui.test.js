import { afterEach, expect, test } from 'bun:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { capturedNodes, resetCapturedNodes, textValues } from './helpers/render-rn.js';

const { default: AgeGate } = await import('../mobile/components/AgeGate.tsx');
const { translate } = await import('@otkr/i18n');

afterEach(resetCapturedNodes);

test('AgeGate blocks entry until the adult confirmation and shows the community rules', () => {
  renderToStaticMarkup(React.createElement(AgeGate, { onConfirmed: () => {} }));
  expect(capturedNodes.some(node => node.type === 'View' && node.props.testID === 'age-gate')).toBe(true);
  const texts = textValues();
  expect(texts).toContain(translate('zh', 'Safety.ageGateTitle'));
  expect(texts).toContain(translate('zh', 'Safety.ageGateConfirm'));
  expect(texts).toContain(translate('zh', 'Safety.ageGateExit'));
  expect(texts).toContain(translate('zh', 'Safety.ruleConsentTitle'));
  expect(texts).toContain(translate('zh', 'Safety.ruleMinorsBody'));
  expect(texts).toContain(translate('zh', 'Safety.ruleReportBody'));
  expect(texts).toContain(translate('zh', 'Safety.footnote'));
});
