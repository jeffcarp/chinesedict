export type SpeechLang = 'zh-CN' | 'zh-TW';

export function isSpeechSupported(): boolean {
	return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Speaks Chinese text using the browser's built-in Web Speech API.
 * Selects a matching zh-CN / zh-TW voice when available and falls back cleanly.
 */
export function speakChinese(text: string, lang: SpeechLang = 'zh-CN'): boolean {
	if (!isSpeechSupported() || !text.trim()) return false;

	try {
		const synth = window.speechSynthesis;
		synth.cancel();

		const utterance = new SpeechSynthesisUtterance(text);
		utterance.lang = lang;
		utterance.rate = 0.92;

		const voices = synth.getVoices();
		const targetPrefix = lang.toLowerCase();
		const exactVoice = voices.find((v) => v.lang.toLowerCase() === targetPrefix);
		const regionFallback = voices.find((v) =>
			v.lang.toLowerCase().startsWith(targetPrefix.slice(0, 2))
		);
		if (exactVoice ?? regionFallback) {
			utterance.voice = exactVoice ?? regionFallback ?? null;
		}

		synth.speak(utterance);
		return true;
	} catch {
		return false;
	}
}
