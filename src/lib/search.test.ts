import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
	buildSearchEngine,
	buildWordLookupMap,
	decodeCompactSearchIndex,
	highlightMatches,
	searchDictionary,
	segmentText,
	type CompactSearchTuple,
	type SearchEngine
} from './search';

let engine: SearchEngine;

before(() => {
	const indexPath = path.join(process.cwd(), 'static', 'search_index_compact.json');
	const tuples: CompactSearchTuple[] = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));
	engine = buildSearchEngine(decodeCompactSearchIndex(tuples));
});

describe('searchDictionary — English queries', () => {
	it('ranks 旧金山 #1 for "san francisco" without unrelated pinyin false positives', () => {
		const results = searchDictionary(engine, 'san francisco');
		assert.ok(results.length >= 1, 'should return at least 旧金山');
		assert.equal(results[0].simplified, '旧金山');
		const junk = ['三', '散', '算', '撒', '看', '男', '敢', '但', '完'];
		for (const char of junk) {
			assert.ok(
				!results.some((r) => r.simplified === char),
				`should not include unrelated pinyin match ${char}`
			);
		}
	});

	it('matches definitions starting at index 0 (not just preceded by a space)', () => {
		const results = searchDictionary(engine, 'San Francisco');
		assert.equal(results[0].simplified, '旧金山');
	});

	it('ranks exact English glosses ahead of incidental mentions for "news"', () => {
		const results = searchDictionary(engine, 'news');
		assert.ok(results.length > 0);
		const topSimplified = results.slice(0, 3).map((r) => r.simplified);
		assert.ok(
			topSimplified.includes('新闻') || topSimplified.includes('消息'),
			`expected 新闻 or 消息 in top 3, got ${topSimplified.join(', ')}`
		);
	});

	it('matches English verbs with leading "to " for "walk"', () => {
		const results = searchDictionary(engine, 'walk');
		assert.ok(results.length > 0);
		const topSimplified = results.slice(0, 5).map((r) => r.simplified);
		assert.ok(
			topSimplified.includes('走') || topSimplified.includes('步行') || topSimplified.includes('行'),
			`expected 走/步行/行 in top 5, got ${topSimplified.join(', ')}`
		);
	});

	it('handles a light typo on longer English words via fallback', () => {
		const results = searchDictionary(engine, 'dictinary');
		assert.ok(
			results.some((r) => r.simplified === '词典' || r.simplified === '字典'),
			`expected 词典 or 字典 for typo "dictinary", got ${results.map((r) => r.simplified).join(', ')}`
		);
	});

	it('returns empty array for empty/whitespace queries', () => {
		assert.deepEqual(searchDictionary(engine, ''), []);
		assert.deepEqual(searchDictionary(engine, '   '), []);
	});
});

describe('searchDictionary — Pinyin queries', () => {
	it('finds 你好 for toneless joined pinyin "nihao"', () => {
		const results = searchDictionary(engine, 'nihao');
		assert.equal(results[0]?.simplified, '你好');
	});

	it('finds 你好 for spaced pinyin "ni hao"', () => {
		const results = searchDictionary(engine, 'ni hao');
		assert.equal(results[0]?.simplified, '你好');
	});

	it('finds 你好 for numbered pinyin "ni3hao3" and "ni3 hao3"', () => {
		assert.equal(searchDictionary(engine, 'ni3hao3')[0]?.simplified, '你好');
		assert.equal(searchDictionary(engine, 'ni3 hao3')[0]?.simplified, '你好');
	});

	it('finds 你好 for tone-marked pinyin "nǐhǎo"', () => {
		const results = searchDictionary(engine, 'nǐhǎo');
		assert.equal(results[0]?.simplified, '你好');
	});

	it('prefers exact tone match when user specifies tones', () => {
		const results = searchDictionary(engine, 'ma3');
		assert.ok(results.length > 0);
		assert.equal(results[0].simplified, '马');
	});
});

describe('searchDictionary — Chinese queries & homographs', () => {
	it('returns all homograph readings for "发" (fa1 and fa4)', () => {
		const results = searchDictionary(engine, '发');
		const pinyins = results
			.filter((r) => r.simplified === '发')
			.map((r) => r.pinyin.join(' '));
		assert.ok(pinyins.includes('fa1'), `expected fa1 in ${pinyins}`);
		assert.ok(pinyins.includes('fa4'), `expected fa4 in ${pinyins}`);
	});

	it('finds entries by Traditional Chinese headword "發"', () => {
		const results = searchDictionary(engine, '發');
		assert.ok(results.length > 0);
		assert.equal(results[0].traditional, '發');
	});

	it('returns exact headword matches first for "小狗"', () => {
		const results = searchDictionary(engine, '小狗');
		assert.equal(results[0]?.simplified, '小狗');
	});
});

describe('segmentText — Simplified, Traditional, and edge cases', () => {
	it('segments Simplified Chinese sentences', () => {
		assert.deepEqual(segmentText(engine, '我们正在吃饭'), ['我们', '正在', '吃饭']);
	});

	it('segments Traditional Chinese sentences', () => {
		assert.deepEqual(segmentText(engine, '我們正在吃飯'), ['我們', '正在', '吃飯']);
	});

	it('does not silently drop unknown Han characters', () => {
		// Rare/synthetic character unlikely to be in the top 27K search index.
		const segs = segmentText(engine, '我们龘吃饭');
		assert.ok(segs.includes('龘'), `expected unknown Han char to be preserved in ${JSON.stringify(segs)}`);
		assert.ok(segs.includes('我们'));
		assert.ok(segs.includes('吃饭'));
	});

	it('handles punctuation without breaking surrounding word segments', () => {
		const segs = segmentText(engine, '你好，我们吃饭！');
		assert.ok(segs.includes('你好'));
		assert.ok(segs.includes('我们'));
		assert.ok(segs.includes('吃饭'));
	});
});

describe('decodeCompactSearchIndex', () => {
	it('decodes compact tuples into SearchEntry objects and includes manual override 雪狼', () => {
		const decoded = decodeCompactSearchIndex([
			['雪狼', '雪狼', ['xue3', 'lang2'], ['snow wolf'], 0]
		]);
		assert.deepEqual(decoded, [
			{
				simplified: '雪狼',
				traditional: '雪狼',
				pinyin: ['xue3', 'lang2'],
				definitions: [{ definition: 'snow wolf' }],
				percentile: 0
			}
		]);
		assert.equal(searchDictionary(engine, '雪狼')[0]?.simplified, '雪狼');
	});
});

describe('buildWordLookupMap', () => {
	it('indexes simplified & traditional headwords sorted by percentile descending', () => {
		const entries = decodeCompactSearchIndex([
			['还', '還', ['Huan2'], ['surname Huan'], 0],
			['还', '還', ['hai2'], ['still; yet'], 99]
		]);
		const map = buildWordLookupMap(entries);
		assert.equal(map.get('还')?.[0].pinyin[0], 'hai2');
		assert.equal(map.get('還')?.[0].pinyin[0], 'hai2');
	});
});

describe('highlightMatches', () => {
	it('highlights multi-word English phrases case-insensitively', () => {
		assert.deepEqual(highlightMatches('San Francisco, California', 'san francisco'), [
			{ text: 'San Francisco', match: true },
			{ text: ', California', match: false }
		]);
	});

	it('highlights individual tokens for non-adjacent matches', () => {
		assert.deepEqual(highlightMatches('to walk on snow with a wolf', 'snow wolf'), [
			{ text: 'to walk on ', match: false },
			{ text: 'snow', match: true },
			{ text: ' with a ', match: false },
			{ text: 'wolf', match: true }
		]);
	});

	it('highlights Hanzi queries cleanly', () => {
		assert.deepEqual(highlightMatches('小狗', '狗'), [
			{ text: '小', match: false },
			{ text: '狗', match: true }
		]);
	});

	it('escapes regex metacharacters safely and handles empty query', () => {
		assert.deepEqual(highlightMatches('a (b+c) d', '(b+c)'), [
			{ text: 'a ', match: false },
			{ text: '(b+c)', match: true },
			{ text: ' d', match: false }
		]);
		assert.deepEqual(highlightMatches('hello', '  '), [{ text: 'hello', match: false }]);
	});
});
