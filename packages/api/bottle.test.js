import { expect, test } from 'bun:test';
import { bottleSections, bottleAnswers, bottleCompatibility, preserveHistoricalAnswers } from './preference-bottles';
import { validateTemplate, normalizeBottleInput } from './bottle-validation';
test('SP grouped templates and historical tag options retain label identity', () => {
  expect(bottleSections([{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }])).toEqual([{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }]);
  expect(bottleSections([{ type: 'tags', label: 'Old tools', options: ['Hand'] }])).toEqual([{ section_name: 'Old tools', labels: ['Hand'] }]);
  expect(bottleAnswers({ Hand: 125, Paddle: -5, Cane: NaN })).toEqual({ Hand: 100, Paddle: 0, Cane: 0 });
});
test('matching preserves the Web threshold and exposes exactly the overlapping preferences', () => {
  expect(bottleCompatibility({ Hand: 100, Paddle: 51, Cane: 50 }, { Hand: 60, Paddle: 0, Cane: 100 })).toEqual({ percentage: 50, overlap: ['Hand'] });
  expect(bottleCompatibility({}, { Hand: 100 })).toEqual({ percentage: null, overlap: [] });
});
test('answers validate percentages, color, unknown keys and fill untouched bottles with zero', () => {
  const schema = [{ section_name: 'Tools', labels: ['Hand', 'Paddle'] }];
  expect(normalizeBottleInput(schema, { Hand: 80 }, '#9370DB')).toEqual({ answers: { Hand: 80, Paddle: 0 }, color_hex: '#9370DB' });
  for (const answers of [{ Hand: 101 }, { Hand: Infinity }, { Hand: '80' }, { Unknown: 20 }, []]) expect(() => normalizeBottleInput(schema, answers, '#9370DB')).toThrow();
  expect(() => normalizeBottleInput(schema, {}, 'url(javascript:bad)')).toThrow();
});
test('custom schemas require bounded and distinct preference labels', () => {
  expect(validateTemplate({ title: ' Custom ', schema: [{ section_name: 'Tools', labels: ['Hand'] }] }).title).toBe('Custom');
  expect(() => validateTemplate({ title: 'Custom', schema: [{ section_name: 'Tools', labels: ['Hand', 'Hand'] }] })).toThrow();
  expect(() => validateTemplate({ title: 'Custom', schema: [] })).toThrow();
});

test('historical typed answers become readable without erasing opaque fields', () => {
  const schema = [{id:'tools',type:'tags',label:'Tools',options:['Hand','Paddle']}];
  const old = { tools:['Hand'], note:'historical text' };
  expect(bottleAnswers(old,schema)).toEqual({Hand:100,Paddle:0});
  expect(bottleAnswers({...old,Hand:70},schema)).toEqual({Hand:70,Paddle:0});
  expect(preserveHistoricalAnswers(schema,old,{Hand:70,Paddle:20})).toEqual({...old,Hand:70,Paddle:20});
  expect(old).toEqual({tools:['Hand'],note:'historical text'});
});
