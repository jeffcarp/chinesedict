import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getTagPageData } from '$lib/server/db';

function formatDisplayTag(slug: string): string {
	if (/^hsk\d+$/i.test(slug)) return slug.toUpperCase();
	return slug;
}

export const load: PageServerLoad = async ({ params, platform, setHeaders }) => {
	const db = platform?.env?.DB;
	if (!db) {
		throw error(503, {
			message: 'Dictionary database is unavailable.'
		});
	}

	const slug = params.tag.toLowerCase();
	const entries = await getTagPageData(db, slug);

	if (entries.length === 0) {
		throw error(404, { message: 'Tag not found.' });
	}

	setHeaders({
		'Cache-Control': 'public, max-age=604800, s-maxage=2592000'
	});

	return {
		tag: formatDisplayTag(slug),
		slug,
		entries
	};
};
