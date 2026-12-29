import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	buildExampleChunks,
	formatOrdinal,
	percentileLabel,
	sortExamples
} from './example';

describe('buildExampleChunks', () => {
	it('preserves punctuation and aligns per-character ruby pinyin with word tokens', () => {
		const chunks = buildExampleChunks(
			'奶奶生病了，我来看护她。',
			['奶奶', '生病', '了', '我', '来', '看护', '她'],
			['nai3', 'nai5', 'sheng1', 'bing4', 'le5', 'wo3', 'lai2', 'kan1', 'hu4', 'ta1']
		);

		assert.equal(chunks.length, 9);
		assert.deepEqual(chunks[0], {
			kind: 'word',
			token: '奶奶',
			chars: [
				{ char: '奶', rt: 'nǎi' },
				{ char: '奶', rt: 'nai' }
			]
		});
		assert.deepEqual(chunks[3], { kind: 'punct', text: '，' });
		assert.deepEqual(chunks[6], {
			kind: 'word',
			token: '看护',
			chars: [
				{ char: '看', rt: 'kān' },
				{ char: '护', rt: 'hù' }
			]
		});
		assert.deepEqual(chunks[8], { kind: 'punct', text: '。' });
	});

	it('falls back to character chunks when tokens are empty', () => {
		const chunks = buildExampleChunks('你好！', [], ['ni3', 'hao3']);
		assert.deepEqual(chunks, [
			{ kind: 'word', token: '你', chars: [{ char: '你', rt: 'nǐ' }] },
			{ kind: 'word', token: '好', chars: [{ char: '好', rt: 'hǎo' }] },
			{ kind: 'punct', text: '！' }
		]);
	});

	it('handles empty text gracefully', () => {
		assert.deepEqual(buildExampleChunks('', ['看'], ['kan1']), []);
	});
});

describe('percentileLabel & formatOrdinal', () => {
	it('maps frequency percentiles to readable learner labels', () => {
		assert.equal(percentileLabel(99), 'Very common');
		assert.equal(percentileLabel(85), 'Common');
		assert.equal(percentileLabel(60), 'Moderate');
		assert.equal(percentileLabel(30), 'Uncommon');
		assert.equal(percentileLabel(5), 'Rare');
	});

	it('formats English ordinals accurately', () => {
		assert.equal(formatOrdinal(1), '1st');
		assert.equal(formatOrdinal(2), '2nd');
		assert.equal(formatOrdinal(3), '3rd');
		assert.equal(formatOrdinal(11), '11th');
		assert.equal(formatOrdinal(12), '12th');
		assert.equal(formatOrdinal(13), '13th');
		assert.equal(formatOrdinal(21), '21st');
		assert.equal(formatOrdinal(32), '32nd');
		assert.equal(formatOrdinal(99), '99th');
	});
});

describe('sortExamples', () => {
	const lookup = new Map<string, { percentile: number }[]>([
		['我', [{ percentile: 99 }]],
		['好', [{ percentile: 99 }]],
		['看', [{ percentile: 99 }]],
		['书', [{ percentile: 97 }]],
		['龘', [{ percentile: 0 }]]
	]);
	const samples = [
		{ zhSimplified: '我看龘。', tokens: ['我', '看', '龘'], source: 'tatoeba' },
		{ zhSimplified: '我好看书。', tokens: ['我', '好', '看', '书'], source: 'tatoeba' },
		{ zhSimplified: '好。', tokens: ['好'], source: 'tatoeba' }
	];

	it('sorts shortest first', () => {
		assert.deepEqual(
			sortExamples(samples, 'shortest', lookup).map((s) => s.zhSimplified),
			['好。', '我看龘。', '我好看书。']
		);
	});

	it('sorts easiest (highest average word percentile) first', () => {
		assert.deepEqual(
			sortExamples(samples, 'easiest', lookup).map((s) => s.zhSimplified),
			['好。', '我好看书。', '我看龘。']
		);
	});
});
