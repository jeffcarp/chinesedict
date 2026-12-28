import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageServerLoad } from './$types';
import { getDictionary } from '$lib/stores';

export const prerender = true;

export const entries: EntryGenerator = async () => {
	const dictionary = await getDictionary();
	const tags = new Set<string>();
	for (const item of dictionary) {
		for (const tag of item.tags ?? []) {
			tags.add(tag.toLowerCase());
		}
	}
	return [...tags].map((tag) => ({ tag }));
};

export const load: PageServerLoad = async ({ params }) => {
	const dictionary = await getDictionary();
	const slug = params.tag.toLowerCase();
	let displayTag = params.tag;
	const entries = dictionary.filter((item) => {
		const matched = (item.tags ?? []).find((t: string) => t.toLowerCase() === slug);
		if (matched) displayTag = matched;
		return Boolean(matched);
	});

	if (entries.length === 0) {
		throw error(404, { message: 'Tag not found.' });
	}

	return {
		tag: displayTag,
		slug,
		entries
	};
};
