import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getDictionary } from '$lib/stores';

interface DictionaryEntry {
    traditional: string;
    simplified: string;
    pinyin: string[];
    tags?: string[];
    examples?: { example: string }[];
    percentile?: number;
    characters?: string[];
    definitions: {
        definition: string;
        example?: {
            example: string;
            pinyin?: string[];
            english?: string;
            translation?: string;
        };
    }[];
}

function isSurnameOnly(entry: DictionaryEntry): boolean {
    const firstPinyin = entry.pinyin?.[0] ?? '';
    const startsCapitalized = /^[A-Z]/.test(firstPinyin);
    const allSurname =
        entry.definitions.length > 0 &&
        entry.definitions.every((d) => /^surname\b/i.test(d.definition.trim()));
    return startsCapitalized && allSurname;
}

export const load: PageServerLoad = async ({ params, setHeaders }) => {
    const dictionary: DictionaryEntry[] = await getDictionary();
    const matches = dictionary.filter(
        (item) => item.simplified === params.word || item.traditional === params.word
    );

    if (matches.length === 0) {
        throw error(404, {
            message: 'Word not found in dictionary'
        });
    }

    // Prefer exact simplified matches, then non-surname readings, higher percentile,
    // and entries with more definitions.
    const entries = [...matches].sort((a, b) => {
        const aSimp = a.simplified === params.word ? 1 : 0;
        const bSimp = b.simplified === params.word ? 1 : 0;
        if (aSimp !== bSimp) return bSimp - aSimp;

        const aSurname = isSurnameOnly(a) ? 1 : 0;
        const bSurname = isSurnameOnly(b) ? 1 : 0;
        if (aSurname !== bSurname) return aSurname - bSurname;

        const aPct = a.percentile ?? 0;
        const bPct = b.percentile ?? 0;
        if (aPct !== bPct) return bPct - aPct;

        return b.definitions.length - a.definitions.length;
    });

    setHeaders({
        'Cache-Control': 'public, max-age=604800, s-maxage=2592000',
        'Netlify-CDN-Cache-Control': 'public, max-age=2592000, durable'
    });

    return {
        word: params.word,
        entries
    };
};
