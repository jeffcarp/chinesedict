import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageServerLoad } from './$types';
import { getDictionary } from '$lib/stores';

export const prerender = true;

export const entries: EntryGenerator = async () => {
	const dictionary = await getDictionary();
	const tags = new Set<string>();
	for (const item of dictionary) {
		for (const tag of item.tags ?? []) {
			tags.add(tag);
		}
	}
	return [...tags].map((tag) => ({ tag }));
};

export const load: PageServerLoad = async ({ params }) => {
	const dictionary = await getDictionary();
	const entries = dictionary.filter((item) => item.tags?.includes(params.tag) ?? false);

	if (entries.length === 0) {
		throw error(404, { message: 'Tag not found.' });
	}

	return {
		tag: params.tag,
		entries
	};
};
