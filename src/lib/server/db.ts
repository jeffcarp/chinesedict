import type { D1Database } from '@cloudflare/workers-types';

export interface WordExample {
	id: number;
	zhSimplified: string;
	zhOriginal: string;
	pinyin: string[];
	english: string;
	tokens: string[];
	source: string;
	sourceId: string | null;
	sourceUrl: string | null;
	definitionId: number | null;
	matchMethod: string | null;
}

export interface WordDefinition {
	id: number;
	text: string;
	examples: WordExample[];
}

export interface WordEntry {
	id: number;
	traditional: string;
	simplified: string;
	pinyin: string[];
	pinyinMarked: string;
	percentile: number;
	isSecondary: boolean;
	definitions: WordDefinition[];
	tags: string[];
	examples: WordExample[];
}

export interface CharacterInfo {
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

export interface TagEntry {
	id: number;
	simplified: string;
	traditional: string;
	pinyin: string[];
	pinyinMarked: string;
	percentile: number;
	firstDefinition: string;
}

interface RawEntryRow {
	id: number;
	traditional: string;
	simplified: string;
	pinyin: string;
	pinyin_marked: string;
	percentile: number;
	is_secondary: number;
}

interface RawDefinitionRow {
	id: number;
	entry_id: number;
	position: number;
	definition: string;
}

interface RawTagRow {
	entry_id: number;
	tag: string;
}

interface RawExampleRow {
	entry_id: number;
	definition_id: number | null;
	match_method: string | null;
	id: number;
	zh_simplified: string;
	zh_original: string;
	pinyin: string;
	english: string;
	tokens_json: string;
	source: string;
	source_id: string | null;
	source_url: string | null;
}

interface RawCharacterRow {
	char: string;
	radical: string | null;
	stroke_count: number | null;
	decomposition: string | null;
	etymology_type: string | null;
	etymology_hint: string | null;
	semantic: string | null;
	phonetic: string | null;
	definition: string | null;
}

interface RawTagEntryRow {
	id: number;
	simplified: string;
	traditional: string;
	pinyin: string;
	pinyin_marked: string;
	percentile: number;
	first_definition: string | null;
}

const HAN_CHAR_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/;

export async function getWordPageData(
	db: D1Database,
	word: string
): Promise<{ entries: WordEntry[]; characters: Record<string, CharacterInfo> } | null> {
	const entryResult = await db
		.prepare(
			`SELECT id, traditional, simplified, pinyin, pinyin_marked, percentile, is_secondary
			 FROM entries
			 WHERE simplified = ?1 OR traditional = ?1`
		)
		.bind(word)
		.all<RawEntryRow>();

	const rawEntries = entryResult.results;
	if (!rawEntries || rawEntries.length === 0) return null;

	const ids = rawEntries.map((r) => r.id);
	const placeholders = ids.map((_, idx) => `?${idx + 1}`).join(', ');

	const chars = new Set<string>();
	for (const r of rawEntries) {
		for (const ch of r.simplified) if (HAN_CHAR_RE.test(ch)) chars.add(ch);
		for (const ch of r.traditional) if (HAN_CHAR_RE.test(ch)) chars.add(ch);
	}
	const charList = [...chars];
	const charPlaceholders = charList.map((_, idx) => `?${idx + 1}`).join(', ');

	const batchQueries = [
		db
			.prepare(
				`SELECT id, entry_id, position, definition
				 FROM definitions
				 WHERE entry_id IN (${placeholders})
				 ORDER BY entry_id ASC, position ASC`
			)
			.bind(...ids),
		db
			.prepare(
				`SELECT entry_id, tag
				 FROM entry_tags
				 WHERE entry_id IN (${placeholders})
				 ORDER BY tag ASC`
			)
			.bind(...ids),
		db
			.prepare(
				`SELECT ee.entry_id, ee.definition_id, ee.match_method, ex.id, ex.zh_simplified,
				        ex.zh_original, ex.pinyin, ex.english, ex.tokens_json, ex.source,
				        ex.source_id, ex.source_url
				 FROM entry_examples ee
				 JOIN examples ex ON ex.id = ee.example_id
				 WHERE ee.entry_id IN (${placeholders})
				 ORDER BY CASE WHEN ex.source = 'manual' THEN 0 ELSE 1 END, ex.id ASC`
			)
			.bind(...ids)
	];

	if (charList.length > 0) {
		batchQueries.push(
			db
				.prepare(
					`SELECT char, radical, stroke_count, decomposition, etymology_type,
					        etymology_hint, semantic, phonetic, definition
					 FROM characters
					 WHERE char IN (${charPlaceholders})`
				)
				.bind(...charList)
		);
	}

	const batchResults = await db.batch(batchQueries);
	const defRows = (batchResults[0]?.results ?? []) as unknown as RawDefinitionRow[];
	const tagRows = (batchResults[1]?.results ?? []) as unknown as RawTagRow[];
	const exRows = (batchResults[2]?.results ?? []) as unknown as RawExampleRow[];
	const charRows = (batchResults[3]?.results ?? []) as unknown as RawCharacterRow[];

	const defsByEntry = new Map<number, WordDefinition[]>();
	const defById = new Map<number, WordDefinition>();
	for (const d of defRows) {
		const defObj: WordDefinition = { id: d.id, text: d.definition, examples: [] };
		defById.set(d.id, defObj);
		const list = defsByEntry.get(d.entry_id) ?? [];
		list.push(defObj);
		defsByEntry.set(d.entry_id, list);
	}

	const tagsByEntry = new Map<number, string[]>();
	for (const t of tagRows) {
		const list = tagsByEntry.get(t.entry_id) ?? [];
		list.push(t.tag);
		tagsByEntry.set(t.entry_id, list);
	}

	const examplesByEntry = new Map<number, WordExample[]>();
	for (const ex of exRows) {
		let tokens: string[] = [];
		try {
			tokens = JSON.parse(ex.tokens_json) as string[];
		} catch {
			tokens = [];
		}
		const exampleObj: WordExample = {
			id: ex.id,
			zhSimplified: ex.zh_simplified,
			zhOriginal: ex.zh_original,
			pinyin: ex.pinyin ? ex.pinyin.split(' ').filter(Boolean) : [],
			english: ex.english,
			tokens,
			source: ex.source,
			sourceId: ex.source_id,
			sourceUrl: ex.source_url,
			definitionId: ex.definition_id,
			matchMethod: ex.match_method
		};
		if (ex.definition_id !== null && defById.has(ex.definition_id)) {
			defById.get(ex.definition_id)!.examples.push(exampleObj);
		} else {
			const list = examplesByEntry.get(ex.entry_id) ?? [];
			list.push(exampleObj);
			examplesByEntry.set(ex.entry_id, list);
		}
	}

	const entries: WordEntry[] = rawEntries
		.map((r) => ({
			id: r.id,
			traditional: r.traditional,
			simplified: r.simplified,
			pinyin: r.pinyin.split(' ').filter(Boolean),
			pinyinMarked: r.pinyin_marked,
			percentile: r.percentile,
			isSecondary: r.is_secondary === 1,
			definitions: defsByEntry.get(r.id) ?? [],
			tags: tagsByEntry.get(r.id) ?? [],
			examples: examplesByEntry.get(r.id) ?? []
		}))
		.sort((a, b) => {
			const aSimp = a.simplified === word ? 1 : 0;
			const bSimp = b.simplified === word ? 1 : 0;
			if (aSimp !== bSimp) return bSimp - aSimp;

			if (a.isSecondary !== b.isSecondary) return a.isSecondary ? 1 : -1;

			if (a.percentile !== b.percentile) return b.percentile - a.percentile;

			return b.definitions.length - a.definitions.length;
		});

	const characters: Record<string, CharacterInfo> = {};
	for (const c of charRows) {
		characters[c.char] = {
			char: c.char,
			radical: c.radical,
			strokeCount: c.stroke_count,
			decomposition: c.decomposition,
			etymologyType: c.etymology_type,
			etymologyHint: c.etymology_hint,
			semantic: c.semantic,
			phonetic: c.phonetic,
			definition: c.definition
		};
	}

	return { entries, characters };
}

export async function getTagPageData(db: D1Database, rawTag: string): Promise<TagEntry[]> {
	const slug = rawTag.toLowerCase();
	const result = await db
		.prepare(
			`SELECT e.id, e.simplified, e.traditional, e.pinyin, e.pinyin_marked, e.percentile,
			        (SELECT d.definition FROM definitions d
			         WHERE d.entry_id = e.id
			         ORDER BY d.position ASC LIMIT 1) AS first_definition
			 FROM entry_tags t
			 JOIN entries e ON e.id = t.entry_id
			 WHERE t.tag = ?1
			 ORDER BY e.percentile DESC, e.simplified ASC`
		)
		.bind(slug)
		.all<RawTagEntryRow>();

	return (result.results ?? []).map((r) => ({
		id: r.id,
		simplified: r.simplified,
		traditional: r.traditional,
		pinyin: r.pinyin.split(' ').filter(Boolean),
		pinyinMarked: r.pinyin_marked,
		percentile: r.percentile,
		firstDefinition: r.first_definition ?? ''
	}));
}

export interface DictionaryStats {
	entries: number;
	uniqueWords: number;
	definitions: number;
	characters: number;
	examples: number;
	exampleSources: { source: string; count: number }[];
	tags: { tag: string; count: number }[];
}

export async function getDictionaryStats(db: D1Database): Promise<DictionaryStats> {
	const results = await db.batch([
		db.prepare(
			'SELECT COUNT(*) AS entries, COUNT(DISTINCT simplified) AS unique_words FROM entries'
		),
		db.prepare('SELECT COUNT(*) AS definitions FROM definitions'),
		db.prepare('SELECT COUNT(*) AS characters FROM characters'),
		db.prepare('SELECT source, COUNT(*) AS count FROM examples GROUP BY source ORDER BY count DESC'),
		db.prepare('SELECT tag, COUNT(*) AS count FROM entry_tags GROUP BY tag ORDER BY count DESC')
	]);

	const entryRow = ((results[0]?.results ?? [])[0] ?? {}) as {
		entries?: number;
		unique_words?: number;
	};
	const defRow = ((results[1]?.results ?? [])[0] ?? {}) as { definitions?: number };
	const charRow = ((results[2]?.results ?? [])[0] ?? {}) as { characters?: number };
	const sourceRows = (results[3]?.results ?? []) as unknown as { source: string; count: number }[];
	const tagRows = (results[4]?.results ?? []) as unknown as { tag: string; count: number }[];

	const examples = sourceRows.reduce((sum, r) => sum + r.count, 0);

	return {
		entries: entryRow.entries ?? 0,
		uniqueWords: entryRow.unique_words ?? 0,
		definitions: defRow.definitions ?? 0,
		characters: charRow.characters ?? 0,
		examples,
		exampleSources: sourceRows,
		tags: tagRows
	};
}
