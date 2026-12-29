import { formatPinyin } from './pinyin';

const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

export interface ExampleCharPair {
	char: string;
	rt: string;
}

export type ExampleChunk =
	| { kind: 'punct'; text: string }
	| { kind: 'word'; token: string; chars: ExampleCharPair[] };

/**
 * Aligns `zhText` (which may include punctuation) with pre-segmented Han `tokens`
 * and per-Han-character `pinyin` syllables so every word can be rendered as a single
 * hoverable/clickable unit with accurate ruby annotations and original punctuation intact.
 */
export function buildExampleChunks(
	zhText: string,
	tokens: string[],
	pinyin: string[]
): ExampleChunk[] {
	if (!zhText) return [];

	// Fallback if tokens are missing: group contiguous Han chars vs non-Han punctuation.
	if (tokens.length === 0) {
		const chunks: ExampleChunk[] = [];
		let pinyinIdx = 0;
		let i = 0;
		while (i < zhText.length) {
			if (HAN_CHAR_RE.test(zhText[i])) {
				const ch = zhText[i];
				chunks.push({
					kind: 'word',
					token: ch,
					chars: [{ char: ch, rt: pinyin[pinyinIdx] ? formatPinyin([pinyin[pinyinIdx]]) : '' }]
				});
				pinyinIdx++;
				i++;
			} else {
				let punct = '';
				while (i < zhText.length && !HAN_CHAR_RE.test(zhText[i])) {
					punct += zhText[i];
					i++;
				}
				chunks.push({ kind: 'punct', text: punct });
			}
		}
		return chunks;
	}

	const chunks: ExampleChunk[] = [];
	let textIdx = 0;
	let pinyinIdx = 0;

	for (const token of tokens) {
		if (!token) continue;

		// Emit any punctuation or non-Han text before this token.
		const foundAt = zhText.indexOf(token, textIdx);
		if (foundAt > textIdx) {
			chunks.push({ kind: 'punct', text: zhText.slice(textIdx, foundAt) });
			textIdx = foundAt;
		} else if (foundAt === -1) {
			// If token text drifts slightly from zhText (e.g. legacy trad/simp mismatch),
			// still consume matching length of Han characters safely.
			while (textIdx < zhText.length && !HAN_CHAR_RE.test(zhText[textIdx])) {
				let punct = '';
				while (textIdx < zhText.length && !HAN_CHAR_RE.test(zhText[textIdx])) {
					punct += zhText[textIdx];
					textIdx++;
				}
				chunks.push({ kind: 'punct', text: punct });
			}
		}

		const displayToken = foundAt !== -1 ? token : zhText.slice(textIdx, textIdx + token.length);
		const chars: ExampleCharPair[] = [];
		for (const ch of displayToken) {
			if (HAN_CHAR_RE.test(ch)) {
				const raw = pinyin[pinyinIdx] ?? '';
				chars.push({ char: ch, rt: raw ? formatPinyin([raw]) : '' });
				pinyinIdx++;
			} else {
				chars.push({ char: ch, rt: '' });
			}
		}

		chunks.push({ kind: 'word', token, chars });
		textIdx += displayToken.length;
	}

	if (textIdx < zhText.length) {
		chunks.push({ kind: 'punct', text: zhText.slice(textIdx) });
	}

	return chunks;
}

export function percentileLabel(percentile: number): string {
	if (percentile >= 95) return 'Very common';
	if (percentile >= 80) return 'Common';
	if (percentile >= 50) return 'Moderate';
	if (percentile >= 20) return 'Uncommon';
	return 'Rare';
}

export function formatOrdinal(n: number): string {
	const mod100 = n % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
	switch (n % 10) {
		case 1:
			return `${n}st`;
		case 2:
			return `${n}nd`;
		case 3:
			return `${n}rd`;
		default:
			return `${n}th`;
	}
}

export type ExampleSortMode = 'default' | 'shortest' | 'easiest';

export interface SortableExample {
	zhSimplified: string;
	tokens: string[];
	source: string;
}

export function averageTokenPercentile(
	tokens: string[],
	lookupMap: Map<string, { percentile: number }[]>
): number {
	if (tokens.length === 0) return 0;
	let total = 0;
	for (const tok of tokens) {
		total += lookupMap.get(tok)?.[0]?.percentile ?? 0;
	}
	return total / tokens.length;
}

export function sortExamples<T extends SortableExample>(
	examples: T[],
	mode: ExampleSortMode,
	lookupMap: Map<string, { percentile: number }[]>
): T[] {
	if (mode === 'default' || examples.length <= 1) return examples;

	return [...examples].sort((a, b) => {
		if (mode === 'shortest') {
			return a.zhSimplified.length - b.zhSimplified.length;
		}
		const aEase = averageTokenPercentile(a.tokens, lookupMap);
		const bEase = averageTokenPercentile(b.tokens, lookupMap);
		if (bEase !== aEase) return bEase - aEase;
		return a.zhSimplified.length - b.zhSimplified.length;
	});
}
