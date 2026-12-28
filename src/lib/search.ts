export interface DictionaryDefinition {
	definition: string;
	example?: {
		example: string;
		pinyin?: string[];
		translation?: string;
	};
}

export interface SearchEntry {
	simplified: string;
	traditional: string;
	pinyin: string[];
	definitions: DictionaryDefinition[];
	percentile: number;
}

export type MatchType =
	| 'exact-headword'
	| 'prefix-headword'
	| 'exact-pinyin'
	| 'prefix-pinyin'
	| 'exact-def'
	| 'phrase-def'
	| 'all-terms-def'
	| 'fuzzy-def';

export interface SearchResult extends SearchEntry {
	score: number;
	matchType: MatchType;
}

interface IndexedEntry {
	entry: SearchEntry;
	simpLower: string;
	tradLower: string;
	pinyinToneless: string;
	pinyinNumbered: string;
	defsJoined: string;
	defClauses: string[];
	defWords: Set<string>;
	isSecondary: boolean;
}

export interface SearchEngine {
	entries: SearchEntry[];
	indexed: IndexedEntry[];
	maxWordLength: number;
	wordSet: Set<string>;
}

const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;
const LEADING_TAG_RE = /^(?:\([^)]*\)\s*)+/;
const NON_WORD_SPLIT_RE = /[^a-z0-9]+/;
const SECONDARY_DEF_RE = /^(?:used in\b|see\b|variant of\b|old variant of\b|surname\b|\(archaic\)|\(literary\) used in\b)/i;

// Maps tone-marked vowels back to [base, toneDigit]
const TONE_VOWEL_MAP: Record<string, [string, string]> = {
	ā: ['a', '1'], á: ['a', '2'], ǎ: ['a', '3'], à: ['a', '4'],
	ē: ['e', '1'], é: ['e', '2'], ě: ['e', '3'], è: ['e', '4'],
	ī: ['i', '1'], í: ['i', '2'], ǐ: ['i', '3'], ì: ['i', '4'],
	ō: ['o', '1'], ó: ['o', '2'], ǒ: ['o', '3'], ò: ['o', '4'],
	ū: ['u', '1'], ú: ['u', '2'], ǔ: ['u', '3'], ù: ['u', '4'],
	ǖ: ['v', '1'], ǘ: ['v', '2'], ǚ: ['v', '3'], ǜ: ['v', '4'],
	ü: ['v', '']
};

function escapeRegex(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeSyllableBase(s: string): string {
	return s
		.toLowerCase()
		.replace(/u:/g, 'v')
		.replace(/ü/g, 'v')
		.replace(/[āáǎà]/g, 'a')
		.replace(/[ēéěè]/g, 'e')
		.replace(/[īíǐì]/g, 'i')
		.replace(/[ōóǒò]/g, 'o')
		.replace(/[ūúǔù]/g, 'u')
		.replace(/[ǖǘǚǜ]/g, 'v')
		.replace(/[1-5]/g, '')
		.replace(/[\s'’]+/g, '');
}

/**
 * Converts numbered ("ni3hao3", "ni3 hao3") or tone-marked ("nǐhǎo") pinyin
 * into a compact numbered form ("ni3hao3") plus whether tones were specified.
 */
function parsePinyinQuery(raw: string): {
	toneless: string;
	numbered: string;
	hasTones: boolean;
	isPinyinLike: boolean;
} {
	const trimmed = raw.trim().toLowerCase().replace(/u:/g, 'v');
	const hasToneMarks = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(trimmed);
	const hasToneDigits = /[a-zvü][1-5]/.test(trimmed);
	const hasTones = hasToneMarks || hasToneDigits;

	let numbered = '';
	if (hasToneMarks) {
		// Convert each whitespace/apostrophe-separated chunk or tone-marked syllable.
		// Track the tone vowel inside each syllable so "nǐhǎo" -> "ni3hao3".
		let pendingTone = '';
		let buf = '';
		for (let i = 0; i < trimmed.length; i++) {
			const ch = trimmed[i];
			if (ch === ' ' || ch === "'" || ch === '’' || ch === '-') {
				if (buf) {
					numbered += buf + pendingTone;
					buf = '';
					pendingTone = '';
				}
				continue;
			}
			const mapped = TONE_VOWEL_MAP[ch];
			if (mapped) {
				buf += mapped[0];
				if (mapped[1]) {
					pendingTone = mapped[1];
					// If next char is consonant + vowel (new syllable like "hao" after "nǐ"),
					// close the syllable now.
					const rest = trimmed.slice(i + 1);
					const nextStartsSyllable = /^[^aeiouvü1-5\s'’-]+[aeiouvüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/.test(rest);
					if (nextStartsSyllable || !/^[aeiouvü]/.test(rest)) {
						// Handle finals like "ng", "n", "r" before next syllable.
						const finalMatch = rest.match(/^(ng|n|r)(?=[^aeiouvü]|$)/);
						if (finalMatch) {
							buf += finalMatch[1];
							i += finalMatch[1].length;
						}
						numbered += buf + pendingTone;
						buf = '';
						pendingTone = '';
					}
				}
			} else if (/[1-5]/.test(ch)) {
				buf += ch;
				numbered += buf;
				buf = '';
				pendingTone = '';
			} else {
				buf += ch;
			}
		}
		if (buf) numbered += buf + pendingTone;
	} else {
		numbered = trimmed.replace(/[\s'’-]+/g, '');
	}

	const toneless = normalizeSyllableBase(trimmed.replace(/-/g, ''));
	const isPinyinLike = /^[a-zv]+[1-5]?$/.test(toneless) && !/[^a-zvüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ1-5\s'’-]/.test(trimmed);

	return { toneless, numbered, hasTones, isPinyinLike };
}

function normalizeClause(clause: string): string {
	return clause
		.trim()
		.toLowerCase()
		.replace(LEADING_TAG_RE, '')
		.replace(/^to\s+/, '')
		.trim();
}

function withinEditDistance1(a: string, b: string): boolean {
	if (a === b) return true;
	const la = a.length;
	const lb = b.length;
	if (Math.abs(la - lb) > 1) return false;

	let i = 0;
	let j = 0;
	let edits = 0;

	while (i < la && j < lb) {
		if (a[i] === b[j]) {
			i++;
			j++;
			continue;
		}
		edits++;
		if (edits > 1) return false;

		// Transposition (e.g. "teh" -> "the")
		if (i + 1 < la && j + 1 < lb && a[i] === b[j + 1] && a[i + 1] === b[j]) {
			i += 2;
			j += 2;
			continue;
		}

		if (la > lb) {
			i++;
		} else if (lb > la) {
			j++;
		} else {
			i++;
			j++;
		}
	}

	if (i < la || j < lb) edits++;
	return edits <= 1;
}

export function buildSearchEngine(entries: SearchEntry[]): SearchEngine {
	const wordSet = new Set<string>();
	let maxWordLength = 1;
	const indexed: IndexedEntry[] = new Array(entries.length);

	for (let i = 0; i < entries.length; i++) {
		const entry = entries[i];
		const simp = entry.simplified;
		const trad = entry.traditional;

		if (simp) {
			wordSet.add(simp);
			if (simp.length > maxWordLength) maxWordLength = simp.length;
		}
		if (trad) {
			wordSet.add(trad);
			if (trad.length > maxWordLength) maxWordLength = trad.length;
		}

		const pinyinNumbered = entry.pinyin
			.map((p) => p.toLowerCase().replace(/u:/g, 'v').replace(/ü/g, 'v'))
			.join('');
		const pinyinToneless = normalizeSyllableBase(pinyinNumbered);

		const rawDefs = entry.definitions.map((d) => d.definition);
		const defsJoined = rawDefs.join('; ').toLowerCase();

		const defClauses: string[] = [];
		for (const def of rawDefs) {
			const lower = def.toLowerCase().trim();
			defClauses.push(lower);
			defClauses.push(normalizeClause(lower));
			for (const part of lower.split(/[;,]/)) {
				const trimmed = part.trim();
				if (!trimmed) continue;
				defClauses.push(trimmed);
				const norm = normalizeClause(trimmed);
				if (norm && norm !== trimmed) defClauses.push(norm);
			}
		}

		const defWords = new Set<string>();
		for (const token of defsJoined.split(NON_WORD_SPLIT_RE)) {
			if (token) defWords.add(token);
		}

		const isSecondary =
			rawDefs.length > 0 && rawDefs.every((d) => SECONDARY_DEF_RE.test(d.trim()));

		indexed[i] = {
			entry,
			simpLower: simp.toLowerCase(),
			tradLower: trad.toLowerCase(),
			pinyinToneless,
			pinyinNumbered,
			defsJoined,
			defClauses,
			defWords,
			isSecondary
		};
	}

	return { entries, indexed, maxWordLength, wordSet };
}

/**
 * Forward Maximum Matching (FMM) over the dictionary word set (both Simplified & Traditional).
 * Preserves unknown Han characters as single-character segments instead of dropping them.
 */
export function segmentText(engine: SearchEngine, text: string): string[] {
	const segments: string[] = [];
	let i = 0;

	while (i < text.length) {
		if (!HAN_CHAR_RE.test(text[i])) {
			i++;
			continue;
		}

		const maxLen = Math.min(engine.maxWordLength, text.length - i);
		let matched = '';
		for (let len = maxLen; len >= 1; len--) {
			const candidate = text.slice(i, i + len);
			if (engine.wordSet.has(candidate)) {
				matched = candidate;
				break;
			}
		}

		if (matched) {
			segments.push(matched);
			i += matched.length;
		} else {
			// Keep unknown Han character so users can still look it up in the full dictionary.
			segments.push(text[i]);
			i++;
		}
	}

	return segments;
}

export function searchDictionary(
	engine: SearchEngine,
	rawQuery: string,
	limit = 10
): SearchResult[] {
	const query = rawQuery.trim().toLowerCase();
	if (!query) return [];

	const results: SearchResult[] = [];
	const containsHan = HAN_CHAR_RE.test(query);

	if (containsHan) {
		for (const item of engine.indexed) {
			const rankBoost = (item.entry.percentile ?? 0) / 100 - (item.isSecondary ? 5 : 0);
			if (item.simpLower === query || item.tradLower === query) {
				results.push({ ...item.entry, score: 1000 + rankBoost, matchType: 'exact-headword' });
			} else if (item.simpLower.startsWith(query) || item.tradLower.startsWith(query)) {
				results.push({ ...item.entry, score: 650 + rankBoost, matchType: 'prefix-headword' });
			}
		}
		results.sort((a, b) => b.score - a.score);
		return results.slice(0, limit);
	}

	const queryTokens = query.split(NON_WORD_SPLIT_RE).filter(Boolean);
	const phraseRe = new RegExp(`\\b${escapeRegex(query)}\\b`);
	const pinyin = parsePinyinQuery(query);
	const checkPinyin = pinyin.isPinyinLike && pinyin.toneless.length >= 1;

	for (const item of engine.indexed) {
		const rankBoost = (item.entry.percentile ?? 0) / 100 - (item.isSecondary ? 5 : 0);
		let bestScore = 0;
		let bestType: MatchType | null = null;

		const consider = (score: number, type: MatchType) => {
			if (score > bestScore) {
				bestScore = score;
				bestType = type;
			}
		};

		// Pinyin matching
		if (checkPinyin) {
			if (pinyin.hasTones && item.pinyinNumbered === pinyin.numbered) {
				consider(950 + rankBoost, 'exact-pinyin');
			} else if (!pinyin.hasTones && item.pinyinToneless === pinyin.toneless) {
				consider(900 + rankBoost, 'exact-pinyin');
			} else if (pinyin.hasTones && item.pinyinNumbered.startsWith(pinyin.numbered)) {
				consider(420 + rankBoost, 'prefix-pinyin');
			} else if (
				!pinyin.hasTones &&
				pinyin.toneless.length >= 2 &&
				item.pinyinToneless.startsWith(pinyin.toneless)
			) {
				// Avoid flooding multi-word English queries or 1-letter inputs with pinyin prefix noise.
				if (queryTokens.length === 1) {
					consider(350 + rankBoost, 'prefix-pinyin');
				}
			}
		}

		// English definition matching
		if (item.defClauses.includes(query)) {
			consider(850 + rankBoost, 'exact-def');
		} else if (phraseRe.test(item.defsJoined)) {
			consider(700 + rankBoost, 'phrase-def');
		} else if (queryTokens.length > 0 && queryTokens.every((t) => item.defWords.has(t))) {
			consider(500 + rankBoost, 'all-terms-def');
		}

		if (bestType !== null) {
			results.push({ ...item.entry, score: bestScore, matchType: bestType });
		}
	}

	// Lightweight edit-distance-1 typo fallback only when exact/phrase/all-terms found nothing
	// and the user entered a single word of at least 4 characters.
	if (results.length === 0 && queryTokens.length === 1 && query.length >= 4) {
		for (const item of engine.indexed) {
			let matched = false;
			for (const word of item.defWords) {
				if (Math.abs(word.length - query.length) <= 1 && withinEditDistance1(word, query)) {
					matched = true;
					break;
				}
			}
			if (matched) {
				const pctBoost = (item.entry.percentile ?? 0) / 100;
				results.push({ ...item.entry, score: 200 + pctBoost, matchType: 'fuzzy-def' });
			}
		}
	}

	results.sort((a, b) => b.score - a.score);
	return results.slice(0, limit);
}

export interface HighlightSegment {
	text: string;
	match: boolean;
}

/**
 * Splits `text` into plain and matched segments for safe `<mark>` rendering (no `{@html}`).
 * Matches the full query phrase first, or individual query tokens (longest first).
 */
export function highlightMatches(text: string, rawQuery: string): HighlightSegment[] {
	const query = rawQuery.trim();
	if (!text || !query) return [{ text, match: false }];

	const tokens = HAN_CHAR_RE.test(query)
		? [query]
		: [...new Set([query, ...query.split(/\s+/).filter((t) => t.length >= 2)])].sort(
				(a, b) => b.length - a.length
			);

	if (tokens.length === 0) return [{ text, match: false }];

	const pattern = new RegExp(`(${tokens.map(escapeRegex).join('|')})`, 'gi');
	const parts = text.split(pattern);
	const matcher = new RegExp(`^(?:${tokens.map(escapeRegex).join('|')})$`, 'i');

	return parts
		.filter((part) => part.length > 0)
		.map((part) => ({ text: part, match: matcher.test(part) }));
}
