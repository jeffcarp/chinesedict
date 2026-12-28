const TONE_MARKS: Record<string, string[]> = {
	a: ['ā', 'á', 'ǎ', 'à'],
	e: ['ē', 'é', 'ě', 'è'],
	i: ['ī', 'í', 'ǐ', 'ì'],
	o: ['ō', 'ó', 'ǒ', 'ò'],
	u: ['ū', 'ú', 'ǔ', 'ù'],
	ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
	A: ['Ā', 'Á', 'Ǎ', 'À'],
	E: ['Ē', 'É', 'Ě', 'È'],
	I: ['Ī', 'Í', 'Ǐ', 'Ì'],
	O: ['Ō', 'Ó', 'Ǒ', 'Ò'],
	U: ['Ū', 'Ú', 'Ǔ', 'Ù'],
	Ü: ['Ǖ', 'Ǘ', 'Ǚ', 'Ǜ']
};

/**
 * Converts a single numbered CC-CEDICT pinyin syllable (e.g. "zhong1", "lv3", "nu:4")
 * to tone-marked pinyin (e.g. "zhōng", "lǚ", "nǜ").
 */
export function formatPinyinSyllable(raw: string): string {
	const normalized = raw.replace(/u:/g, 'ü').replace(/U:/g, 'Ü').replace(/v/g, 'ü').replace(/V/g, 'Ü');
	const match = normalized.match(/^([a-zA-ZüÜ]+)([1-5])$/);
	if (!match) return normalized;

	const [, base, toneStr] = match;
	const tone = Number(toneStr);
	if (tone === 5) return base;

	const lower = base.toLowerCase();
	let targetIndex = -1;

	const aIdx = lower.indexOf('a');
	const eIdx = lower.indexOf('e');
	const ouIdx = lower.indexOf('ou');

	if (aIdx !== -1) {
		targetIndex = aIdx;
	} else if (eIdx !== -1) {
		targetIndex = eIdx;
	} else if (ouIdx !== -1) {
		targetIndex = ouIdx;
	} else {
		for (let i = lower.length - 1; i >= 0; i--) {
			if (lower[i] in TONE_MARKS) {
				targetIndex = i;
				break;
			}
		}
	}

	if (targetIndex === -1) return base;
	const ch = base[targetIndex];
	const marked = TONE_MARKS[ch]?.[tone - 1];
	if (!marked) return base;

	return base.slice(0, targetIndex) + marked + base.slice(targetIndex + 1);
}

export function formatPinyin(syllables: string[]): string {
	return syllables.map(formatPinyinSyllable).join(' ');
}
