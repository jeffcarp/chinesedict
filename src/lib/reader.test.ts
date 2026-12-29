import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildSearchEngine,
	buildWordLookupMap,
	decodeCompactSearchIndex
} from './search';
import { annotateText } from './reader';

describe('annotateText', () => {
	const entries = decodeCompactSearchIndex([
		['我们', '我們', ['wo3', 'men5'], ['we; us'], 99],
		['正在', '正在', ['zheng4', 'zai4'], ['in the process of'], 95],
		['吃饭', '吃飯', ['chi1', 'fan4'], ['to have a meal'], 90],
		['我', '我', ['wo3'], ['I; me'], 99],
		['好', '好', ['hao3'], ['good'], 99]
	]);
	const engine = buildSearchEngine(entries);
	const lookupMap = buildWordLookupMap(entries);

	it('segments Han words with ruby pinyin while preserving punctuation, spaces, and paragraphs', () => {
		const result = annotateText('我们正在吃饭！\n\nHi 好', engine, lookupMap);
		assert.equal(result.length, 3);
		assert.deepEqual(result[0], [
			{
				kind: 'word',
				token: '我们',
				chars: [
					{ char: '我', rt: 'wǒ' },
					{ char: '们', rt: 'men' }
				]
			},
			{
				kind: 'word',
				token: '正在',
				chars: [
					{ char: '正', rt: 'zhèng' },
					{ char: '在', rt: 'zài' }
				]
			},
			{
				kind: 'word',
				token: '吃饭',
				chars: [
					{ char: '吃', rt: 'chī' },
					{ char: '饭', rt: 'fàn' }
				]
			},
			{ kind: 'text', text: '！' }
		]);
		assert.deepEqual(result[1], []);
		assert.deepEqual(result[2], [
			{ kind: 'text', text: 'Hi ' },
			{ kind: 'word', token: '好', chars: [{ char: '好', rt: 'hǎo' }] }
		]);
	});

	it('preserves unknown Han characters without dropping them', () => {
		const result = annotateText('我们龘吃饭', engine, lookupMap);
		assert.equal(result[0].length, 3);
		assert.deepEqual(result[0][1], {
			kind: 'word',
			token: '龘',
			chars: [{ char: '龘', rt: '' }]
		});
	});

	it('returns empty array for blank input', () => {
		assert.deepEqual(annotateText('   \n  ', engine, lookupMap), []);
	});
});
