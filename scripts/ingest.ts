import fs from 'node:fs';
import readline from 'node:readline';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { formatPinyin } from '../src/lib/pinyin';

export const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const CEDICT_LINE_RE = /^(\S+)\s+(\S+)\s+\[(.+)\]\s*$/;
const SECONDARY_DEF_RE =
	/^(?:used in\b|see\b|variant of\b|old variant of\b|surname\b|\(archaic\)|\(literary\) used in\b)/i;
const SLANG_TAG_RE = /\([^)]*\bslang\b[^)]*\)/i;
const SENSITIVE_EN_RE =
	/\b(?:kill(?:ed|s|ing)?|murder(?:ed|s|ing)?|suicide|rape[ds]?|corpse|shoot(?:s|ing)?|stab(?:bed|s|bing)?|fuck\w*|bitch\w*)\b/i;

export interface ParsedEntry {
	traditional: string;
	simplified: string;
	pinyin: string; // space-separated numbered pinyin
	definitions: string[];
	tags: string[];
	percentile: number;
	isSecondary: boolean;
}

export interface OverrideExample {
	zh: string;
	english: string;
	pinyin?: string;
	source: string;
	source_id?: string;
	source_url?: string;
	for_definition?: string;
}

export interface OverrideRecord {
	traditional: string;
	simplified: string;
	pinyin: string;
	definitions?: string[];
	tags?: string[];
	examples?: OverrideExample[];
	source: string;
	source_id?: string;
	source_url?: string;
}

export interface CharacterRecord {
	char: string;
	radical: string | null;
	strokeCount: number | null;
	decomposition: string | null;
	etymologyType: string | null;
	etymologyHint: string | null;
	semantic: string | null;
	phonetic: string | null;
	definition: string | null;
}

export function entryKey(traditional: string, simplified: string, pinyin: string): string {
	return `${traditional}\t${simplified}\t${pinyin}`;
}

/**
 * Finds the 0-based index of the definition best matching an override's `for_definition` hint.
 * Checks exact clause match first, then prefix/word-boundary match (skipping parentheticals),
 * then case-insensitive substring fallback.
 */
export function matchDefinitionIndex(
	forDefinition: string | undefined,
	definitions: string[]
): number | null {
	if (!forDefinition || definitions.length === 0) return null;
	const target = forDefinition.trim().toLowerCase();
	if (!target) return null;

	// 1) Exact match against full definition or any semicolon-separated clause.
	for (let i = 0; i < definitions.length; i++) {
		const lower = definitions[i].trim().toLowerCase();
		if (lower === target) return i;
		const clauses = lower.split(';').map((c) => c.trim());
		if (clauses.includes(target)) return i;
	}

	// 2) Prefix match against any clause (e.g. "to watch" -> "to watch (a movie, game etc)").
	const prefixRe = new RegExp(`^${target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\b|\\s*\\()`, 'i');
	for (let i = 0; i < definitions.length; i++) {
		const clauses = definitions[i].split(';').map((c) => c.trim());
		if (clauses.some((c) => prefixRe.test(c))) return i;
	}

	// 3) Substring fallback.
	for (let i = 0; i < definitions.length; i++) {
		if (definitions[i].toLowerCase().includes(target)) return i;
	}

	return null;
}

/**
 * Extracts multi-word English chunks from a CC-CEDICT definition line
 * (e.g. "to look after; to take care of" -> ["look after", "take care of"]).
 * Single-word chunks are excluded to avoid ambiguous false positives.
 */
export function extractDefinitionPhrases(definition: string): string[] {
	const chunks = definition
		.toLowerCase()
		.replace(/\([^)]*\)/g, ' ')
		.replace(/\[[^\]]*\]/g, ' ')
		.split(/[;,]/)
		.map((s) => s.trim().replace(/^to\s+/, '').trim())
		.filter((s) => s.includes(' ') && s.length >= 6 && s.length <= 32 && /^[a-z0-9' -]+$/.test(s));
	return [...new Set(chunks)];
}

/**
 * Returns the unique matching definition ID if an example's English translation
 * matches a multi-word phrase from exactly one definition across all readings of a word.
 */
export function findUniqueHeuristicDefinition(
	english: string,
	definitions: { defId: number; entryId: number; phrases: string[]; regexes?: RegExp[] }[]
): { defId: number; entryId: number } | null {
	if (!english || definitions.length === 0) return null;
	const enLower = english.toLowerCase();
	let matched: { defId: number; entryId: number } | null = null;

	for (const def of definitions) {
		const hit = def.regexes
			? def.regexes.some((re) => re.test(enLower))
			: def.phrases.some((phrase) => {
					const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
					return new RegExp(`\\b${escaped}\\b`, 'i').test(enLower);
				});
		if (hit) {
			if (matched !== null) return null; // ambiguous across 2+ definitions
			matched = { defId: def.defId, entryId: def.entryId };
		}
	}

	return matched;
}

export function parseCedictLine(rawLine: string): ParsedEntry | null {
	const line = rawLine.trim();
	if (!line || line.startsWith('#')) return null;

	const parts = line.replace(/\/+$/, '').split('/');
	const head = parts[0];
	const definitions = parts.slice(1).filter(Boolean);
	const match = CEDICT_LINE_RE.exec(head);
	if (!match || definitions.length === 0) return null;

	const [, traditional, simplified, pinyin] = match;
	const firstPinyin = pinyin.split(' ')[0] ?? '';
	const startsUpper = /^[A-Z]/.test(firstPinyin);
	const allSurname = definitions.every((d) => /^surname\b/i.test(d.trim()));
	const isSecondary =
		(startsUpper && allSurname) ||
		definitions.every((d) => SECONDARY_DEF_RE.test(d.trim()));

	const tags: string[] = [];
	if (definitions.some((d) => /\(loanword\)/i.test(d))) tags.push('loanword');
	if (definitions.some((d) => /^classifier for\b/i.test(d.trim()))) tags.push('classifier');
	if (definitions.some((d) => SLANG_TAG_RE.test(d))) tags.push('slang');

	return { traditional, simplified, pinyin, definitions, tags, percentile: 0, isSecondary };
}

export function loadOverrides(filePath: string): OverrideRecord[] {
	if (!fs.existsSync(filePath)) return [];
	const records: OverrideRecord[] = [];
	for (const rawLine of fs.readFileSync(filePath, 'utf-8').split('\n')) {
		const line = rawLine.trim();
		if (!line || line.startsWith('#')) continue;
		records.push(JSON.parse(line) as OverrideRecord);
	}
	return records;
}

export function segmentSentence(
	text: string,
	wordSet: Set<string>,
	maxWordLength: number
): string[] {
	const tokens: string[] = [];
	let i = 0;
	while (i < text.length) {
		if (!HAN_CHAR_RE.test(text[i])) {
			i++;
			continue;
		}
		const maxLen = Math.min(maxWordLength, text.length - i);
		let matched = '';
		for (let len = maxLen; len >= 1; len--) {
			const candidate = text.slice(i, i + len);
			if (wordSet.has(candidate)) {
				matched = candidate;
				break;
			}
		}
		if (matched) {
			tokens.push(matched);
			i += matched.length;
		} else {
			tokens.push(text[i]);
			i++;
		}
	}
	return tokens;
}

export function alignSentencePinyin(
	tokens: string[],
	wordPinyin: Map<string, string[]>,
	charPinyin: Map<string, string>
): string[] {
	const result: string[] = [];
	for (const token of tokens) {
		const py = wordPinyin.get(token);
		if (py && py.length === token.length) {
			result.push(...py.map((s) => s.toLowerCase()));
		} else {
			for (const ch of token) {
				result.push((charPinyin.get(ch) ?? '').toLowerCase());
			}
		}
	}
	return result;
}

/**
 * Scores a Tatoeba candidate for learner-friendliness (higher is better):
 * favors concise everyday sentences with common vocabulary and avoids harsh/violent defaults.
 */
export function scoreTatoebaSentence(
	zh: string,
	en: string,
	tokens: string[],
	wordPercentile: Map<string, number>
): number {
	let score = 0;
	if (zh.length >= 6 && zh.length <= 16) score += 30;
	else if (zh.length >= 4 && zh.length <= 24) score += 15;
	else if (zh.length > 32) score -= 20;

	if (tokens.length > 0) {
		let totalPct = 0;
		for (const tok of tokens) {
			totalPct += wordPercentile.get(tok) ?? 0;
		}
		score += totalPct / tokens.length;
	}

	if (SENSITIVE_EN_RE.test(en)) score -= 60;
	return score;
}

export function loadCharacterData(
	dictPath: string,
	graphicsPath: string
): Map<string, CharacterRecord> {
	const strokeCounts = new Map<string, number>();
	if (fs.existsSync(graphicsPath)) {
		for (const rawLine of fs.readFileSync(graphicsPath, 'utf-8').split('\n')) {
			const line = rawLine.trim();
			if (!line) continue;
			const row = JSON.parse(line) as { character: string; strokes?: string[] };
			if (row.character && Array.isArray(row.strokes)) {
				strokeCounts.set(row.character, row.strokes.length);
			}
		}
	}

	const characters = new Map<string, CharacterRecord>();
	if (fs.existsSync(dictPath)) {
		for (const rawLine of fs.readFileSync(dictPath, 'utf-8').split('\n')) {
			const line = rawLine.trim();
			if (!line) continue;
			const row = JSON.parse(line) as {
				character: string;
				radical?: string;
				decomposition?: string;
				definition?: string;
				etymology?: {
					type?: string;
					hint?: string;
					semantic?: string;
					phonetic?: string;
				};
			};
			if (!row.character) continue;
			characters.set(row.character, {
				char: row.character,
				radical: row.radical ?? null,
				strokeCount: strokeCounts.get(row.character) ?? null,
				decomposition: row.decomposition && row.decomposition !== '？' ? row.decomposition : null,
				etymologyType: row.etymology?.type ?? null,
				etymologyHint: row.etymology?.hint ?? null,
				semantic: row.etymology?.semantic ?? null,
				phonetic: row.etymology?.phonetic ?? null,
				definition: row.definition ?? null
			});
		}
	}
	return characters;
}

function writeStrokeFiles(graphicsPath: string, outDir: string): number {
	fs.rmSync(outDir, { recursive: true, force: true });
	fs.mkdirSync(outDir, { recursive: true });
	let count = 0;
	for (const rawLine of fs.readFileSync(graphicsPath, 'utf-8').split('\n')) {
		const line = rawLine.trim();
		if (!line) continue;
		const row = JSON.parse(line) as { character: string; strokes?: string[]; medians?: number[][][] };
		if (!row.character || !row.strokes || !HAN_CHAR_RE.test(row.character)) continue;
		const codepoint = row.character.codePointAt(0);
		if (codepoint === undefined) continue;
		// Filename by hex codepoint avoids case/unicode filesystem quirks across CDNs.
		fs.writeFileSync(
			path.join(outDir, `${codepoint.toString(16)}.json`),
			JSON.stringify({ strokes: row.strokes, medians: row.medians ?? [] })
		);
		count++;
	}
	return count;
}

async function run() {
	const root = process.cwd();
	const cedictPath = path.join(root, 'data', 'cedict_1_0_ts_utf-8_mdbg.txt');
	const overridesPath = path.join(root, 'data', 'overrides.jsonl');
	const hskPath = path.join(root, 'data', 'hsk.tsv');
	const chengyuPath = path.join(root, 'data', 'chengyu.txt');
	const freqPath = path.join(root, 'data', 'most_common_chinese_words_v7.csv');
	const tatoebaPairsPath = path.join(root, 'data', 'upstream', 'tatoeba_cmn_eng.tsv');
	const mmahDictPath = path.join(root, 'data', 'upstream', 'mmah_dictionary.txt');
	const mmahGraphicsPath = path.join(root, 'data', 'upstream', 'mmah_graphics.txt');
	const sqlitePath = path.join(root, 'data', 'chinesedict.sqlite');
	const strokesDir = path.join(root, 'static', 'strokes');
	const compactSearchPath = path.join(root, 'static', 'search_index_compact.json');

	console.log('1) Parsing CC-CEDICT...');
	const entriesByKey = new Map<string, ParsedEntry>();
	const tagSetByKey = new Map<string, Set<string>>();
	const byWord = new Map<string, ParsedEntry[]>();

	const registerEntry = (entry: ParsedEntry) => {
		const key = entryKey(entry.traditional, entry.simplified, entry.pinyin);
		entriesByKey.set(key, entry);
		tagSetByKey.set(key, new Set(entry.tags));
		const simpList = byWord.get(entry.simplified) ?? [];
		simpList.push(entry);
		byWord.set(entry.simplified, simpList);
		if (entry.traditional !== entry.simplified) {
			const tradList = byWord.get(entry.traditional) ?? [];
			tradList.push(entry);
			byWord.set(entry.traditional, tradList);
		}
	};

	for (const line of fs.readFileSync(cedictPath, 'utf-8').split('\n')) {
		const parsed = parseCedictLine(line);
		if (!parsed) continue;
		const key = entryKey(parsed.traditional, parsed.simplified, parsed.pinyin);
		if (!entriesByKey.has(key)) registerEntry(parsed);
	}
	console.log(`   CC-CEDICT entries: ${entriesByKey.size}`);

	console.log('2) Applying HSK, chengyu, and frequency data...');
	const chengyuSet = new Set(
		fs
			.readFileSync(chengyuPath, 'utf-8')
			.split('\n')
			.map((l) => l.trim())
			.filter(Boolean)
	);
	for (const [key, entry] of entriesByKey) {
		if (chengyuSet.has(entry.traditional) || chengyuSet.has(entry.simplified)) {
			tagSetByKey.get(key)!.add('chengyu');
		}
	}

	const hskByWord = new Map<string, string>();
	for (const line of fs.readFileSync(hskPath, 'utf-8').split('\n')) {
		const [trad, simp, level] = line.trim().split('\t');
		if (!level) continue;
		if (trad) hskByWord.set(trad, `hsk${level}`);
		if (simp) hskByWord.set(simp, `hsk${level}`);
	}
	for (const [key, entry] of entriesByKey) {
		const tag = hskByWord.get(entry.traditional) ?? hskByWord.get(entry.simplified);
		if (tag) tagSetByKey.get(key)!.add(tag);
	}

	const freqLines = fs.readFileSync(freqPath, 'utf-8').split('\n').slice(1);
	for (const line of freqLines) {
		const parts = line.trim().split(',');
		if (parts.length < 4) continue;
		const word = parts[1];
		const pct = Math.trunc(Number(parts[3]) * 100);
		if (!Number.isFinite(pct) || pct <= 0) continue;
		const matches = byWord.get(word);
		if (!matches) continue;
		for (const entry of matches) {
			if (!entry.isSecondary && pct > entry.percentile) {
				entry.percentile = pct;
			}
		}
	}

	console.log('3) Applying data/overrides.jsonl...');
	const overrides = loadOverrides(overridesPath);
	const overrideKeys = new Set<string>();
	const manualExamplesByKey = new Map<string, OverrideExample[]>();
	for (const ov of overrides) {
		const key = entryKey(ov.traditional, ov.simplified, ov.pinyin);
		overrideKeys.add(key);
		let entry = entriesByKey.get(key);
		if (!entry) {
			entry = {
				traditional: ov.traditional,
				simplified: ov.simplified,
				pinyin: ov.pinyin,
				definitions: ov.definitions ?? [],
				tags: ov.tags ?? [],
				percentile: 0,
				isSecondary: false
			};
			registerEntry(entry);
		} else if (ov.definitions && ov.definitions.length > 0) {
			for (const def of ov.definitions) {
				if (!entry.definitions.includes(def)) entry.definitions.push(def);
			}
		}
		if (ov.tags) {
			for (const tag of ov.tags) tagSetByKey.get(key)!.add(tag.toLowerCase());
		}
		if (ov.examples && ov.examples.length > 0) {
			const list = manualExamplesByKey.get(key) ?? [];
			list.push(...ov.examples);
			manualExamplesByKey.set(key, list);
		}
	}
	console.log(`   Applied ${overrides.length} override records.`);

	// Build word set & preferred pinyin lookup for Tatoeba segmentation + alignment.
	const wordSet = new Set<string>();
	const wordPinyin = new Map<string, string[]>();
	const charPinyin = new Map<string, string>();
	const tradToSimpChar = new Map<string, string>();
	let maxWordLength = 1;

	const sortedEntries = [...entriesByKey.values()].sort((a, b) => {
		if (a.isSecondary !== b.isSecondary) return a.isSecondary ? 1 : -1;
		if (a.percentile !== b.percentile) return b.percentile - a.percentile;
		// Prefer lowercase common readings over capitalized surnames / proper nouns (e.g. shu1 over Shu1, bi3 over Bi3).
		const aCap = /^[A-Z]/.test(a.pinyin) ? 1 : 0;
		const bCap = /^[A-Z]/.test(b.pinyin) ? 1 : 0;
		if (aCap !== bCap) return aCap - bCap;
		// Tie-break by fuller definition list (e.g. kan4 over kan1).
		return b.definitions.length - a.definitions.length;
	});

	const wordPercentile = new Map<string, number>();
	for (const entry of sortedEntries) {
		if (entry.simplified) {
			const prev = wordPercentile.get(entry.simplified) ?? 0;
			if (entry.percentile > prev) wordPercentile.set(entry.simplified, entry.percentile);
		}
		if (entry.traditional) {
			const prev = wordPercentile.get(entry.traditional) ?? 0;
			if (entry.percentile > prev) wordPercentile.set(entry.traditional, entry.percentile);
		}
	}

	for (const entry of sortedEntries) {
		const syllables = entry.pinyin.split(' ').filter(Boolean);
		if (entry.simplified) {
			wordSet.add(entry.simplified);
			if (entry.simplified.length <= 6 && entry.simplified.length > maxWordLength) {
				maxWordLength = entry.simplified.length;
			}
			if (!wordPinyin.has(entry.simplified) && syllables.length === entry.simplified.length) {
				wordPinyin.set(entry.simplified, syllables);
			}
		}
		if (entry.traditional) {
			wordSet.add(entry.traditional);
			if (entry.traditional.length <= 6 && entry.traditional.length > maxWordLength) {
				maxWordLength = entry.traditional.length;
			}
			if (!wordPinyin.has(entry.traditional) && syllables.length === entry.traditional.length) {
				wordPinyin.set(entry.traditional, syllables);
			}
		}
		if (entry.simplified.length === 1 && entry.traditional.length === 1) {
			if (!charPinyin.has(entry.simplified) && syllables[0]) {
				charPinyin.set(entry.simplified, syllables[0]);
			}
			if (!charPinyin.has(entry.traditional) && syllables[0]) {
				charPinyin.set(entry.traditional, syllables[0]);
			}
			if (entry.traditional !== entry.simplified && !tradToSimpChar.has(entry.traditional)) {
				tradToSimpChar.set(entry.traditional, entry.simplified);
			}
		}
	}

	const toSimplified = (text: string) =>
		text
			.split('')
			.map((ch) => tradToSimpChar.get(ch) ?? ch)
			.join('');

	console.log('4) Loading Make Me a Hanzi characters...');
	const characters = loadCharacterData(mmahDictPath, mmahGraphicsPath);
	console.log(`   Characters loaded: ${characters.size}`);

	console.log('5) Writing per-character stroke JSON files...');
	const strokeFilesWritten = fs.existsSync(mmahGraphicsPath)
		? writeStrokeFiles(mmahGraphicsPath, strokesDir)
		: 0;
	console.log(`   Stroke files written to static/strokes/: ${strokeFilesWritten}`);

	console.log('6) Building SQLite database...');
	fs.rmSync(sqlitePath, { force: true });
	const db = new DatabaseSync(sqlitePath);

	db.exec(`
		PRAGMA journal_mode = OFF;
		PRAGMA synchronous = OFF;

		CREATE TABLE entries (
			id INTEGER PRIMARY KEY,
			traditional TEXT NOT NULL,
			simplified TEXT NOT NULL,
			pinyin TEXT NOT NULL,
			pinyin_marked TEXT NOT NULL,
			percentile INTEGER NOT NULL DEFAULT 0,
			is_secondary INTEGER NOT NULL DEFAULT 0
		);
		CREATE TABLE definitions (
			id INTEGER PRIMARY KEY,
			entry_id INTEGER NOT NULL,
			position INTEGER NOT NULL,
			definition TEXT NOT NULL
		);
		CREATE TABLE characters (
			char TEXT PRIMARY KEY,
			radical TEXT,
			stroke_count INTEGER,
			decomposition TEXT,
			etymology_type TEXT,
			etymology_hint TEXT,
			semantic TEXT,
			phonetic TEXT,
			definition TEXT
		);
		CREATE TABLE examples (
			id INTEGER PRIMARY KEY,
			zh_simplified TEXT NOT NULL,
			zh_original TEXT NOT NULL,
			pinyin TEXT NOT NULL,
			english TEXT NOT NULL,
			tokens_json TEXT NOT NULL,
			source TEXT NOT NULL,
			source_id TEXT,
			source_url TEXT
		);
		CREATE TABLE entry_examples (
			entry_id INTEGER NOT NULL,
			example_id INTEGER NOT NULL,
			definition_id INTEGER,
			match_method TEXT,
			PRIMARY KEY (entry_id, example_id)
		);
		CREATE TABLE entry_tags (
			entry_id INTEGER NOT NULL,
			tag TEXT NOT NULL,
			PRIMARY KEY (entry_id, tag)
		);
	`);

	const insertEntry = db.prepare(
		'INSERT INTO entries (id, traditional, simplified, pinyin, pinyin_marked, percentile, is_secondary) VALUES (?, ?, ?, ?, ?, ?, ?)'
	);
	const insertDef = db.prepare(
		'INSERT INTO definitions (entry_id, position, definition) VALUES (?, ?, ?)'
	);
	const insertTag = db.prepare('INSERT OR IGNORE INTO entry_tags (entry_id, tag) VALUES (?, ?)');
	const insertChar = db.prepare(
		'INSERT INTO characters (char, radical, stroke_count, decomposition, etymology_type, etymology_hint, semantic, phonetic, definition) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
	);
	const insertExample = db.prepare(
		'INSERT INTO examples (id, zh_simplified, zh_original, pinyin, english, tokens_json, source, source_id, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
	);
	const insertEntryExample = db.prepare(
		'INSERT OR IGNORE INTO entry_examples (entry_id, example_id, definition_id, match_method) VALUES (?, ?, ?, ?)'
	);

	db.exec('BEGIN');

	const entryIdByKey = new Map<string, number>();
	const entryIdsByWord = new Map<string, number[]>();
	const defsByEntryId = new Map<number, { id: number; text: string }[]>();
	let nextEntryId = 1;
	let nextDefId = 1;
	const compactSearch: [string, string, string[], string[], number][] = [];

	const allEntriesSorted = [...entriesByKey.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	for (const [key, entry] of allEntriesSorted) {
		const id = nextEntryId++;
		entryIdByKey.set(key, id);
		const pinyinMarked = formatPinyin(entry.pinyin.split(' ').filter(Boolean));
		insertEntry.run(
			id,
			entry.traditional,
			entry.simplified,
			entry.pinyin,
			pinyinMarked,
			entry.percentile,
			entry.isSecondary ? 1 : 0
		);

		const defList: { id: number; text: string }[] = [];
		entry.definitions.forEach((def, idx) => {
			const defId = nextDefId++;
			insertDef.run(id, idx, def);
			defList.push({ id: defId, text: def });
		});
		defsByEntryId.set(id, defList);
		for (const tag of tagSetByKey.get(key) ?? []) {
			insertTag.run(id, tag.toLowerCase());
		}

		const sList = entryIdsByWord.get(entry.simplified) ?? [];
		sList.push(id);
		entryIdsByWord.set(entry.simplified, sList);
		if (entry.traditional !== entry.simplified) {
			const tList = entryIdsByWord.get(entry.traditional) ?? [];
			tList.push(id);
			entryIdsByWord.set(entry.traditional, tList);
		}

		const tags = tagSetByKey.get(key) ?? new Set<string>();
		const hasImportantTag = [...tags].some(
			(t) => t.startsWith('hsk') || t === 'chengyu'
		);
		if (entry.percentile > 1 || hasImportantTag || overrideKeys.has(key)) {
			compactSearch.push([
				entry.simplified,
				entry.traditional,
				entry.pinyin.split(' ').filter(Boolean),
				entry.definitions,
				entry.percentile
			]);
		}
	}

	for (const ch of characters.values()) {
		insertChar.run(
			ch.char,
			ch.radical,
			ch.strokeCount,
			ch.decomposition,
			ch.etymologyType,
			ch.etymologyHint,
			ch.semantic,
			ch.phonetic,
			ch.definition
		);
	}

	let nextExampleId = 1;
	const exampleCountByEntry = new Map<number, number>();
	const MAX_EXAMPLES_PER_ENTRY = 5;

	// Insert manual override examples first (highest priority, linked to definition when specified!)
	for (const [key, examples] of manualExamplesByKey) {
		const entryId = entryIdByKey.get(key);
		if (!entryId) continue;
		const entryDefs = defsByEntryId.get(entryId) ?? [];
		for (const ex of examples) {
			const tokens = segmentSentence(ex.zh, wordSet, maxWordLength);
			const pinyin = ex.pinyin
				? ex.pinyin
				: alignSentencePinyin(tokens, wordPinyin, charPinyin).join(' ');
			const exId = nextExampleId++;
			insertExample.run(
				exId,
				toSimplified(ex.zh),
				ex.zh,
				pinyin,
				ex.english,
				JSON.stringify(tokens.map(toSimplified)),
				ex.source,
				ex.source_id ?? null,
				ex.source_url ?? null
			);
			const defIdx = matchDefinitionIndex(
				ex.for_definition,
				entryDefs.map((d) => d.text)
			);
			const matchedDefId = defIdx !== null ? entryDefs[defIdx].id : null;
			const matchMethod = matchedDefId !== null ? 'manual' : null;
			insertEntryExample.run(entryId, exId, matchedDefId, matchMethod);
			exampleCountByEntry.set(entryId, (exampleCountByEntry.get(entryId) ?? 0) + 1);
		}
	}

	// Stream Tatoeba cmn-eng pairs, shortest/cleanest first for better learner examples.
	let tatoebaInserted = 0;
	if (fs.existsSync(tatoebaPairsPath)) {
		console.log('7) Loading & linking Tatoeba cmn-eng examples...');
		const pairs: { id: string; zh: string; en: string; tokens: string[]; score: number }[] = [];
		for await (const line of readline.createInterface({
			input: fs.createReadStream(tatoebaPairsPath, 'utf-8'),
			crlfDelay: Infinity
		})) {
			const [id, zh, en] = line.split('\t');
			if (!id || !zh || !en) continue;
			const tokens = segmentSentence(zh, wordSet, maxWordLength);
			if (tokens.length === 0) continue;
			pairs.push({
				id,
				zh,
				en,
				tokens,
				score: scoreTatoebaSentence(zh, en, tokens, wordPercentile)
			});
		}
		// Prefer concise everyday sentences with common vocabulary first.
		pairs.sort((a, b) => {
			if (b.score !== a.score) return b.score - a.score;
			return a.zh.length - b.zh.length;
		});

		for (const pair of pairs) {
			const tokens = pair.tokens;

			// Find entries that still need examples.
			const uniqueTokens = [...new Set(tokens)];
			const targetEntryIds: number[] = [];
			for (const tok of uniqueTokens) {
				const simpTok = toSimplified(tok);
				const ids = entryIdsByWord.get(tok) ?? entryIdsByWord.get(simpTok);
				if (!ids) continue;
				for (const eid of ids) {
					if ((exampleCountByEntry.get(eid) ?? 0) < MAX_EXAMPLES_PER_ENTRY) {
						targetEntryIds.push(eid);
					}
				}
			}
			if (targetEntryIds.length === 0) continue;

			const pinyin = alignSentencePinyin(tokens, wordPinyin, charPinyin).join(' ');
			const exId = nextExampleId++;
			insertExample.run(
				exId,
				toSimplified(pair.zh),
				pair.zh,
				pinyin,
				pair.en,
				JSON.stringify(tokens.map(toSimplified)),
				'tatoeba',
				pair.id,
				`https://tatoeba.org/en/sentences/show/${pair.id}`
			);
			tatoebaInserted++;

			for (const eid of targetEntryIds) {
				insertEntryExample.run(eid, exId, null, null);
				exampleCountByEntry.set(eid, (exampleCountByEntry.get(eid) ?? 0) + 1);
			}
		}
	}

	// Stage B: promote unambiguous Tatoeba examples matching a unique multi-word phrase
	// to their specific definition (max 1 auto-promoted sentence per definition; manual always wins).
	const filledDefIds = new Set<number>();
	for (const row of db
		.prepare('SELECT definition_id FROM entry_examples WHERE definition_id IS NOT NULL')
		.all() as { definition_id: number }[]) {
		filledDefIds.add(row.definition_id);
	}

	const linkRows = db
		.prepare(
			`SELECT e.simplified, e.id AS entry_id, ee.example_id, ex.english
			 FROM entry_examples ee
			 JOIN entries e ON e.id = ee.entry_id
			 JOIN examples ex ON ex.id = ee.example_id
			 WHERE ex.source = 'tatoeba' AND ee.definition_id IS NULL
			 ORDER BY ex.id ASC`
		)
		.all() as { simplified: string; entry_id: number; example_id: number; english: string }[];

	const wordsWithTatoeba = new Map<
		string,
		{ entryIds: Set<number>; examples: Map<number, string> }
	>();
	for (const r of linkRows) {
		let w = wordsWithTatoeba.get(r.simplified);
		if (!w) {
			w = { entryIds: new Set(), examples: new Map() };
			wordsWithTatoeba.set(r.simplified, w);
		}
		w.entryIds.add(r.entry_id);
		if (!w.examples.has(r.example_id)) w.examples.set(r.example_id, r.english);
	}

	const defQuery = db.prepare(
		'SELECT id, entry_id, definition FROM definitions WHERE entry_id = ? ORDER BY position ASC'
	);
	const promoteStmt = db.prepare(
		`INSERT OR REPLACE INTO entry_examples (entry_id, example_id, definition_id, match_method)
		 VALUES (?, ?, ?, 'heuristic')`
	);
	const deleteSiblingStmt = db.prepare(
		`DELETE FROM entry_examples
		 WHERE entry_id = ? AND example_id = ? AND definition_id IS NULL`
	);

	let heuristicPromoted = 0;
	for (const w of wordsWithTatoeba.values()) {
		const wordDefs: { defId: number; entryId: number; phrases: string[]; regexes: RegExp[] }[] = [];
		for (const eid of w.entryIds) {
			const defs = defQuery.all(eid) as { id: number; entry_id: number; definition: string }[];
			for (const d of defs) {
				const phrases = extractDefinitionPhrases(d.definition);
				if (phrases.length === 0) continue;
				wordDefs.push({
					defId: d.id,
					entryId: d.entry_id,
					phrases,
					regexes: phrases.map(
						(p) => new RegExp(`\\b${p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
					)
				});
			}
		}
		if (wordDefs.length === 0) continue;

		for (const [exId, english] of w.examples) {
			const match = findUniqueHeuristicDefinition(english, wordDefs);
			if (!match || filledDefIds.has(match.defId)) continue;

			promoteStmt.run(match.entryId, exId, match.defId);
			for (const siblingEntryId of w.entryIds) {
				if (siblingEntryId !== match.entryId) {
					deleteSiblingStmt.run(siblingEntryId, exId);
				}
			}
			filledDefIds.add(match.defId);
			heuristicPromoted++;
		}
	}
	console.log(`   Stage B promoted ${heuristicPromoted} unambiguous Tatoeba examples to definitions.`);

	db.exec(`
		CREATE INDEX idx_entries_simplified ON entries(simplified);
		CREATE INDEX idx_entries_traditional ON entries(traditional);
		CREATE INDEX idx_definitions_entry ON definitions(entry_id);
		CREATE INDEX idx_entry_tags_tag ON entry_tags(tag);
		COMMIT;
	`);

	// Write compact search index tuple preview (used in Phase 2).
	fs.writeFileSync(compactSearchPath, JSON.stringify(compactSearch));

	const stats = {
		entries: (db.prepare('SELECT COUNT(*) AS c FROM entries').get() as { c: number }).c,
		definitions: (db.prepare('SELECT COUNT(*) AS c FROM definitions').get() as { c: number }).c,
		characters: (db.prepare('SELECT COUNT(*) AS c FROM characters').get() as { c: number }).c,
		examples: (db.prepare('SELECT COUNT(*) AS c FROM examples').get() as { c: number }).c,
		entriesWithExamples: (
			db.prepare('SELECT COUNT(DISTINCT entry_id) AS c FROM entry_examples').get() as { c: number }
		).c,
		tags: (db.prepare('SELECT COUNT(*) AS c FROM entry_tags').get() as { c: number }).c,
		strokeFiles: strokeFilesWritten,
		tatoebaLinked: tatoebaInserted,
		heuristicPromoted,
		compactSearchEntries: compactSearch.length,
		sqliteSizeMB: (fs.statSync(sqlitePath).size / 1e6).toFixed(2),
		compactSearchSizeMB: (fs.statSync(compactSearchPath).size / 1e6).toFixed(2)
	};
	console.log('\n=== Ingest Complete ===');
	console.log(JSON.stringify(stats, null, 2));

	// Spot-checks
	for (const w of ['雪狼', '看', '旧金山', '行', '发']) {
		const row = db
			.prepare(
				`SELECT e.simplified, e.pinyin_marked, e.percentile,
				  (SELECT COUNT(*) FROM entry_examples ee WHERE ee.entry_id = e.id) AS ex_count
				 FROM entries e WHERE e.simplified = ? ORDER BY e.is_secondary ASC, e.percentile DESC LIMIT 3`
			)
			.all(w);
		console.log(`spot-check ${w}:`, row);
	}
	db.close();
}

// Run only when executed directly (not when imported by unit tests).
if (process.argv[1] && path.resolve(process.argv[1]).endsWith('ingest.ts')) {
	run().catch((err) => {
		console.error(err);
		process.exit(1);
	});
}
