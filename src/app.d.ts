import type { D1Database, ExecutionContext, Fetcher } from '@cloudflare/workers-types';

// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		interface Platform {
			env: {
				DB: D1Database;
				ASSETS: Fetcher;
			};
			ctx: ExecutionContext;
			caches: CacheStorage;
		}
	}
}

export {};
