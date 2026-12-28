import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getWordPageData } from '$lib/server/db';

export const load: PageServerLoad = async ({ params, platform, setHeaders }) => {
	const db = platform?.env?.DB;
	if (!db) {
		throw error(503, {
			message: 'Dictionary database is unavailable.'
		});
	}

	const data = await getWordPageData(db, params.word);
	if (!data) {
		throw error(404, {
			message: 'Word not found in dictionary'
		});
	}

	setHeaders({
		'Cache-Control': 'public, max-age=604800, s-maxage=2592000'
	});

	return {
		word: params.word,
		entries: data.entries,
		characters: data.characters
	};
};
