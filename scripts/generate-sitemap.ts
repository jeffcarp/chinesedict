import fs from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SITE_URL = 'https://chinesedict.fyi';
const MAX_URLS_PER_SITEMAP = 45_000;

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
	const sqlitePath = path.join(root, 'data', 'chinesedict.sqlite');
	const sitemapsDir = path.join(root, 'static', 'sitemaps');

	const db = new DatabaseSync(sqlitePath, { readOnly: true });
	const tagRows = db
		.prepare('SELECT DISTINCT tag FROM entry_tags ORDER BY tag ASC')
		.all() as { tag: string }[];
	const wordRows = db
		.prepare(
			`SELECT simplified, MAX(percentile) AS pct
			 FROM entries
			 GROUP BY simplified
			 ORDER BY pct DESC, simplified ASC`
		)
		.all() as { simplified: string; pct: number }[];
	db.close();

	await fs.rm(sitemapsDir, { recursive: true, force: true });
	await fs.mkdir(sitemapsDir, { recursive: true });

	const sitemapUrls: string[] = [];

	const coreUrls = [
		{ loc: `${SITE_URL}/`, changefreq: 'weekly', priority: '1.0' },
		{ loc: `${SITE_URL}/about`, changefreq: 'monthly', priority: '0.5' },
		...tagRows.map(({ tag }) => ({
			loc: `${SITE_URL}/tag/${encodeURIComponent(tag)}`,
			changefreq: 'monthly',
			priority: '0.8'
		}))
	];
	await fs.writeFile(path.join(sitemapsDir, 'sitemap-core.xml'), renderUrlSet(coreUrls));
	sitemapUrls.push(`${SITE_URL}/sitemaps/sitemap-core.xml`);

	let chunkIndex = 1;
	for (let i = 0; i < wordRows.length; i += MAX_URLS_PER_SITEMAP) {
		const chunk = wordRows.slice(i, i + MAX_URLS_PER_SITEMAP).map(({ simplified, pct }) => ({
			loc: `${SITE_URL}/word/${encodeURIComponent(simplified)}`,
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
		`Generated sitemap.xml with ${sitemapUrls.length} child sitemaps (${coreUrls.length} core + ${wordRows.length} words).`
	);
}

main().catch((err) => {
	console.error(err);
	process.exit(1);
});
