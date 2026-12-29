import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {
	alignSentencePinyin,
	extractDefinitionPhrases,
	findUniqueHeuristicDefinition,
	loadOverrides,
	matchDefinitionIndex,
	parseCedictLine,
	scoreTatoebaSentence,
	segmentSentence
} from './ingest';

describe('parseCedictLine', () => {
	it('parses standard CC-CEDICT entries and auto-tags loanwords/classifiers', () => {
		const entry = parseCedictLine('咖啡 咖啡 [ka1 fei1] /coffee (loanword)/CL:杯[bei1]/');
		assert.ok(entry);
		assert.equal(entry.traditional, '咖啡');
		assert.equal(entry.simplified, '咖啡');
		assert.equal(entry.pinyin, 'ka1 fei1');
		assert.deepEqual(entry.definitions, ['coffee (loanword)', 'CL:杯[bei1]']);
		assert.ok(entry.tags.includes('loanword'));
		assert.equal(entry.isSecondary, false);
	});

	it('marks surname-only and used-in entries as secondary', () => {
		const surname = parseCedictLine('還 还 [Huan2] /surname Huan/');
		assert.equal(surname?.isSecondary, true);
		const usedIn = parseCedictLine('行 行 [heng2] /used in 道行[dao4 heng2]/');
		assert.equal(usedIn?.isSecondary, true);
	});

	it('auto-tags slang markers without false-positiving on the word "slang" itself', () => {
		const internet = parseCedictLine('親 亲 [qin1] /(Internet slang) dear/');
		assert.ok(internet?.tags.includes('slang'));
		const regional = parseCedictLine('母雞 母鸡 [mu3 ji1] /don\'t know (humorous slang mimicking Cantonese)/');
		assert.ok(regional?.tags.includes('slang'));
		const metaWord = parseCedictLine('俚語 俚语 [li3 yu3] /slang/');
		assert.ok(!metaWord?.tags.includes('slang'));
	});

	it('skips comments and blank lines', () => {
		assert.equal(parseCedictLine('# CC-CEDICT comment'), null);
		assert.equal(parseCedictLine('   '), null);
	});
});

describe('segmentSentence & alignSentencePinyin', () => {
	const wordSet = new Set(['我们', '正在', '吃饭', '雪狼', '看']);
	const wordPinyin = new Map<string, string[]>([
		['我们', ['wo3', 'men5']],
		['正在', ['zheng4', 'zai4']],
		['吃饭', ['chi1', 'fan4']]
	]);
	const charPinyin = new Map<string, string>([
		['我', 'wo3'],
		['们', 'men5'],
		['龘', 'da2']
	]);

	it('segments Han words and preserves unknown characters while skipping punctuation', () => {
		assert.deepEqual(segmentSentence('我们正在吃饭！', wordSet, 4), ['我们', '正在', '吃饭']);
		assert.deepEqual(segmentSentence('我们龘吃饭', wordSet, 4), ['我们', '龘', '吃饭']);
	});

	it('aligns lowercase pinyin per Han character across multi-char and single-char tokens', () => {
		const mixedWordPinyin = new Map<string, string[]>([
			...wordPinyin,
			['书', ['Shu1']]
		]);
		const tokens = ['我们', '正在', '吃饭', '书', '龘'];
		assert.deepEqual(alignSentencePinyin(tokens, mixedWordPinyin, charPinyin), [
			'wo3',
			'men5',
			'zheng4',
			'zai4',
			'chi1',
			'fan4',
			'shu1',
			'da2'
		]);
	});

	it('scores everyday high-frequency sentences ahead of violent or rare sentences', () => {
		const pct = new Map<string, number>([
			['这', 99],
			['是', 99],
			['她', 99],
			['的', 99],
			['书', 97],
			['贝蒂', 0],
			['杀', 50],
			['了', 99]
		]);
		const friendly = scoreTatoebaSentence('这是她的书。', 'This is her book.', ['这', '是', '她', '的', '书'], pct);
		const violent = scoreTatoebaSentence('贝蒂杀了她。', 'Betty killed her.', ['贝蒂', '杀', '了', '她'], pct);
		assert.ok(friendly > violent, `expected ${friendly} > ${violent}`);
	});
});

describe('loadOverrides', () => {
	it('loads data/overrides.jsonl with manual provenance', () => {
		const overrides = loadOverrides(path.join(process.cwd(), 'data', 'overrides.jsonl'));
		assert.ok(overrides.length >= 2);
		const xuelang = overrides.find((o) => o.simplified === '雪狼');
		assert.ok(xuelang);
		assert.equal(xuelang.source, 'manual');
		assert.equal(xuelang.examples?.[0]?.source, 'manual');
	});
});

describe('matchDefinitionIndex', () => {
	const defs = [
		'to look at; to see',
		'to watch (a movie, game etc); to read (a book, newspaper etc)',
		'to look after; to take care of'
	];

	it('matches exact semicolon-separated clauses before prefix or substring matches', () => {
		assert.equal(matchDefinitionIndex('to look after', defs), 2);
		assert.equal(matchDefinitionIndex('to take care of', defs), 2);
		assert.equal(matchDefinitionIndex('to see', defs), 0);
	});

	it('matches clause prefixes with parenthetical qualifiers', () => {
		assert.equal(matchDefinitionIndex('to watch', defs), 1);
		assert.equal(matchDefinitionIndex('to read', defs), 1);
	});

	it('returns null when missing or unmatched', () => {
		assert.equal(matchDefinitionIndex(undefined, defs), null);
		assert.equal(matchDefinitionIndex('nonexistent sense', defs), null);
	});
});

describe('extractDefinitionPhrases & findUniqueHeuristicDefinition', () => {
	it('extracts multi-word chunks and ignores parentheticals and single words', () => {
		assert.deepEqual(
			extractDefinitionPhrases('Jackie Chan (1954-), kungfu film and Cantopop star'),
			['jackie chan', 'kungfu film and cantopop star']
		);
		assert.deepEqual(
			extractDefinitionPhrases('to look after; to take care of; watch'),
			['look after', 'take care of']
		);
	});

	it('promotes only unambiguous matches across all readings', () => {
		const defs = [
			{ defId: 1, entryId: 10, phrases: ['succeed in life', 'become somebody'] },
			{ defId: 2, entryId: 11, phrases: ['jackie chan'] }
		];
		assert.deepEqual(findUniqueHeuristicDefinition("He's Jackie Chan.", defs), {
			defId: 2,
			entryId: 11
		});
		assert.equal(findUniqueHeuristicDefinition('No match here.', defs), null);
		const ambiguous = [
			{ defId: 1, entryId: 10, phrases: ['look after'] },
			{ defId: 2, entryId: 11, phrases: ['look after'] }
		];
		assert.equal(findUniqueHeuristicDefinition('Please look after him.', ambiguous), null);
	});
});
