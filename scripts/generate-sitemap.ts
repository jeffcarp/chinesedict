import fs from 'node:fs/promises';
import path from 'node:path';

const SITE_URL = 'https://chinesedict.fyi';
const MAX_URLS_PER_SITEMAP = 45_000;

interface DictionaryEntry {
	simplified: string;
	traditional: string;
	tags?: string[];
	percentile?: number;
}

function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function renderUrlSet(urls: { loc: string; priority?: string; changefreq?: string }[]): string {
	const entries = urls.map((u) => {
		const lines = [`    <loc>${escapeXml(u.loc)}</loc>`];
		if (u.changefreq) lines.push(`    <changefreq>${u.changefreq}</changefreq>`);
		if (u.priority) lines.push(`    <priority>${u.priority}</priority>`);
		return `  <url>\n${lines.join('\n')}\n  </url>`;
	});
	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>\n`;
}

function renderSitemapIndex(sitemaps: string[], lastmod: string): string {
	const entries = sitemaps.map(
		(loc) =>
			`  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </sitemap>`
	);
	return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</sitemapindex>\n`;
}

async function main() {
	const root = process.cwd();
	const dictPath = path.join(root, 'static', 'full_dictionary.json');
	const sitemapsDir = path.join(root, 'static', 'sitemaps');
	const data: DictionaryEntry[] = JSON.parse(await fs.readFile(dictPath, 'utf-8'));

	await fs.rm(sitemapsDir, { recursive: true, force: true });
	await fs.mkdir(sitemapsDir, { recursive: true });

	const tags = new Set<string>();
	const wordPercentile = new Map<string, number>();

	for (const entry of data) {
		for (const tag of entry.tags ?? []) tags.add(tag.toLowerCase());
		const prev = wordPercentile.get(entry.simplified) ?? -1;
		const pct = entry.percentile ?? 0;
		if (pct > prev) wordPercentile.set(entry.simplified, pct);
	}

	// Put high-frequency words first so sitemap-words-1.xml prioritizes the most useful terms.
	const sortedWords = [...wordPercentile.entries()].sort((a, b) => {
		if (a[1] !== b[1]) return b[1] - a[1];
		return a[0].localeCompare(b[0]);
	});

	const sitemapUrls: string[] = [];

	// Core static + tag pages
	const coreUrls = [
		{ loc: `${SITE_URL}/`, changefreq: 'weekly', priority: '1.0' },
		{ loc: `${SITE_URL}/about`, changefreq: 'monthly', priority: '0.5' },
		...[...tags]
			.sort()
			.map((tag) => ({
				loc: `${SITE_URL}/tag/${encodeURIComponent(tag)}`,
				changefreq: 'monthly',
				priority: '0.8'
			}))
	];
	await fs.writeFile(path.join(sitemapsDir, 'sitemap-core.xml'), renderUrlSet(coreUrls));
	sitemapUrls.push(`${SITE_URL}/sitemaps/sitemap-core.xml`);

	// Chunked word pages (unique simplified headwords; traditional forms are included in titles/meta)
	let chunkIndex = 1;
	for (let i = 0; i < sortedWords.length; i += MAX_URLS_PER_SITEMAP) {
		const chunk = sortedWords.slice(i, i + MAX_URLS_PER_SITEMAP).map(([word, pct]) => ({
			loc: `${SITE_URL}/word/${encodeURIComponent(word)}`,
			priority: pct >= 90 ? '0.7' : pct >= 50 ? '0.5' : '0.4'
		}));
		const filename = `sitemap-words-${chunkIndex}.xml`;
		await fs.writeFile(path.join(sitemapsDir, filename), renderUrlSet(chunk));
		sitemapUrls.push(`${SITE_URL}/sitemaps/${filename}`);
		chunkIndex++;
	}

	const today = new Date().toISOString().slice(0, 10);
	await fs.writeFile(
		path.join(root, 'static', 'sitemap.xml'),
		renderSitemapIndex(sitemapUrls, today)
	);

	console.log(
		`Generated sitemap.xml with ${sitemapUrls.length} child sitemaps (${coreUrls.length} core + ${sortedWords.length} words).`
	);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
