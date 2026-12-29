import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getDictionaryStats } from '$lib/server/db';

export const load: PageServerLoad = async ({ platform, setHeaders }) => {
	const db = platform?.env?.DB;
	if (!db) {
		throw error(503, { message: 'Dictionary database is unavailable.' });
	}

	const stats = await getDictionaryStats(db);

	setHeaders({
		'Cache-Control': 'public, max-age=86400, s-maxage=604800'
	});

	return { stats };
};
