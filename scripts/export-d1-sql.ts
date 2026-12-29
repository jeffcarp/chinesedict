import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const ROOT = process.cwd();
const SQLITE_PATH = path.join(ROOT, 'data', 'chinesedict.sqlite');
const OUT_DIR = path.join(ROOT, 'data', 'd1');
const BATCH_SIZE = 50;
const MAX_STATEMENT_BYTES = 60_000; // stay safely under D1's 100 KB statement limit
const MAX_CHUNK_BYTES = 4 * 1024 * 1024; // 4 MB per file keeps D1 imports fast and safe

const TABLE_SCHEMAS = [
	`CREATE TABLE entries (
	id INTEGER PRIMARY KEY,
	traditional TEXT NOT NULL,
	simplified TEXT NOT NULL,
	pinyin TEXT NOT NULL,
	pinyin_marked TEXT NOT NULL,
	percentile INTEGER NOT NULL DEFAULT 0,
	is_secondary INTEGER NOT NULL DEFAULT 0
);`,
	`CREATE TABLE definitions (
	id INTEGER PRIMARY KEY,
	entry_id INTEGER NOT NULL,
	position INTEGER NOT NULL,
	definition TEXT NOT NULL
);`,
	`CREATE TABLE characters (
	char TEXT PRIMARY KEY,
	radical TEXT,
	stroke_count INTEGER,
	decomposition TEXT,
	etymology_type TEXT,
	etymology_hint TEXT,
	semantic TEXT,
	phonetic TEXT,
	definition TEXT
);`,
	`CREATE TABLE examples (
	id INTEGER PRIMARY KEY,
	zh_simplified TEXT NOT NULL,
	zh_original TEXT NOT NULL,
	pinyin TEXT NOT NULL,
	english TEXT NOT NULL,
	tokens_json TEXT NOT NULL,
	source TEXT NOT NULL,
	source_id TEXT,
	source_url TEXT
);`,
	`CREATE TABLE entry_examples (
	entry_id INTEGER NOT NULL,
	example_id INTEGER NOT NULL,
	definition_id INTEGER,
	match_method TEXT,
	PRIMARY KEY (entry_id, example_id)
);`,
	`CREATE TABLE entry_tags (
	entry_id INTEGER NOT NULL,
	tag TEXT NOT NULL,
	PRIMARY KEY (entry_id, tag)
);`
];

const INDEX_STATEMENTS = [
	'CREATE INDEX idx_entries_simplified ON entries(simplified);',
	'CREATE INDEX idx_entries_traditional ON entries(traditional);',
	'CREATE INDEX idx_definitions_entry ON definitions(entry_id);',
	'CREATE INDEX idx_entry_tags_tag ON entry_tags(tag);'
];

const TABLE_COLUMNS: { name: string; columns: string[] }[] = [
	{
		name: 'entries',
		columns: ['id', 'traditional', 'simplified', 'pinyin', 'pinyin_marked', 'percentile', 'is_secondary']
	},
	{ name: 'definitions', columns: ['id', 'entry_id', 'position', 'definition'] },
	{
		name: 'characters',
		columns: [
			'char',
			'radical',
			'stroke_count',
			'decomposition',
			'etymology_type',
			'etymology_hint',
			'semantic',
			'phonetic',
			'definition'
		]
	},
	{
		name: 'examples',
		columns: [
			'id',
			'zh_simplified',
			'zh_original',
			'pinyin',
			'english',
			'tokens_json',
			'source',
			'source_id',
			'source_url'
		]
	},
	{ name: 'entry_examples', columns: ['entry_id', 'example_id', 'definition_id', 'match_method'] },
	{ name: 'entry_tags', columns: ['entry_id', 'tag'] }
];

function sqlLiteral(value: unknown): string {
	if (value === null || value === undefined) return 'NULL';
	if (typeof value === 'number' || typeof value === 'bigint') return String(value);
	const str = String(value).replace(/\0/g, '').replace(/'/g, "''");
	return `'${str}'`;
}

function main() {
	if (!fs.existsSync(SQLITE_PATH)) {
		throw new Error(`SQLite database not found at ${SQLITE_PATH}. Run "npm run ingest" first.`);
	}

	fs.rmSync(OUT_DIR, { recursive: true, force: true });
	fs.mkdirSync(OUT_DIR, { recursive: true });

	const db = new DatabaseSync(SQLITE_PATH, { readOnly: true });
	const files: string[] = [];

	// 1) Schema file (no PRAGMA or BEGIN/COMMIT — D1 rejects them in imported SQL files)
	const schemaLines = [
		'DROP TABLE IF EXISTS entry_tags;',
		'DROP TABLE IF EXISTS entry_examples;',
		'DROP TABLE IF EXISTS examples;',
		'DROP TABLE IF EXISTS characters;',
		'DROP TABLE IF EXISTS definitions;',
		'DROP TABLE IF EXISTS entries;',
		...TABLE_SCHEMAS
	];
	const schemaFile = '01_schema.sql';
	fs.writeFileSync(path.join(OUT_DIR, schemaFile), schemaLines.join('\n') + '\n');
	files.push(schemaFile);

	// 2) Chunked data files with multi-row INSERTs (well below D1's 100 KB statement limit)
	let chunkIndex = 1;
	let currentStatements: string[] = [];
	let currentBytes = 0;

	const flushChunk = () => {
		if (currentStatements.length === 0) return;
		const filename = `02_data_${String(chunkIndex).padStart(2, '0')}.sql`;
		fs.writeFileSync(path.join(OUT_DIR, filename), currentStatements.join('\n') + '\n');
		files.push(filename);
		chunkIndex++;
		currentStatements = [];
		currentBytes = 0;
	};

	for (const table of TABLE_COLUMNS) {
		const colList = table.columns.join(', ');
		const stmt = db.prepare(`SELECT ${colList} FROM ${table.name}`);
		let batch: string[] = [];
		let batchBytes = 0;
		const headerBytes = Buffer.byteLength(`INSERT INTO ${table.name} (${colList}) VALUES\n;`, 'utf-8');

		const emitBatch = () => {
			if (batch.length === 0) return;
			const sql = `INSERT INTO ${table.name} (${colList}) VALUES\n${batch.join(',\n')};`;
			const bytes = Buffer.byteLength(sql, 'utf-8') + 1;
			if (currentBytes > 0 && currentBytes + bytes > MAX_CHUNK_BYTES) {
				flushChunk();
			}
			currentStatements.push(sql);
			currentBytes += bytes;
			batch = [];
			batchBytes = 0;
		};

		for (const row of stmt.iterate() as Iterable<Record<string, unknown>>) {
			const values = table.columns.map((col) => sqlLiteral(row[col])).join(', ');
			const rowSql = `(${values})`;
			const rowBytes = Buffer.byteLength(rowSql, 'utf-8') + 2;
			if (
				batch.length > 0 &&
				(batch.length >= BATCH_SIZE || headerBytes + batchBytes + rowBytes > MAX_STATEMENT_BYTES)
			) {
				emitBatch();
			}
			batch.push(rowSql);
			batchBytes += rowBytes;
		}
		emitBatch();
	}
	flushChunk();

	// 3) Indexes last for fast bulk load
	const indexFile = '03_indexes.sql';
	fs.writeFileSync(path.join(OUT_DIR, indexFile), INDEX_STATEMENTS.join('\n') + '\n');
	files.push(indexFile);

	db.close();

	console.log(`Exported ${files.length} D1 SQL files to ${path.relative(ROOT, OUT_DIR)}:`);
	for (const f of files) {
		const sizeMB = (fs.statSync(path.join(OUT_DIR, f)).size / 1e6).toFixed(2);
		console.log(`  ${f} (${sizeMB} MB)`);
	}
}

main();
