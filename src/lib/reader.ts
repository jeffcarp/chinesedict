import { formatPinyin } from './pinyin';
import type { SearchEngine, SearchEntry } from './search';

const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

export interface ReaderCharPair {
	char: string;
	rt: string;
}

export type ReaderToken =
	| { kind: 'text'; text: string }
	| { kind: 'word'; token: string; chars: ReaderCharPair[] };

/**
 * Splits multi-line Chinese text into paragraphs of alternating plain text
 * (punctuation, spaces, Latin words) and FMM-segmented dictionary word tokens
 * with aligned tone-marked ruby pinyin from the loaded search index.
 */
export function annotateText(
	input: string,
	engine: SearchEngine,
	lookupMap: Map<string, SearchEntry[]>
): ReaderToken[][] {
	if (!input.trim()) return [];

	const lines = input.replace(/\r\n/g, '\n').split('\n');
	const paragraphs: ReaderToken[][] = [];

	for (const line of lines) {
		if (!line.trim()) {
			paragraphs.push([]);
			continue;
		}

		const tokens: ReaderToken[] = [];
		let i = 0;

		while (i < line.length) {
			if (!HAN_CHAR_RE.test(line[i])) {
				let plain = '';
				while (i < line.length && !HAN_CHAR_RE.test(line[i])) {
					plain += line[i];
					i++;
				}
				tokens.push({ kind: 'text', text: plain });
				continue;
			}

			const maxLen = Math.min(engine.maxWordLength, line.length - i);
			let matched = '';
			for (let len = maxLen; len >= 1; len--) {
				const candidate = line.slice(i, i + len);
				if (engine.wordSet.has(candidate)) {
					matched = candidate;
					break;
				}
			}

			const word = matched || line[i];
			const preferred = lookupMap.get(word)?.[0];
			const hasAlignedPinyin = preferred && preferred.pinyin.length === word.length;

			const chars: ReaderCharPair[] = [];
			for (let j = 0; j < word.length; j++) {
				const ch = word[j];
				let rt = '';
				if (hasAlignedPinyin) {
					rt = formatPinyin([preferred.pinyin[j]]);
				} else {
					const single = lookupMap.get(ch)?.[0];
					if (single && single.pinyin[0]) {
						rt = formatPinyin([single.pinyin[0]]);
					}
				}
				chars.push({ char: ch, rt });
			}

			tokens.push({ kind: 'word', token: word, chars });
			i += word.length;
		}

		paragraphs.push(tokens);
	}

	return paragraphs;
}
