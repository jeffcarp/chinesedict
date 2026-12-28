# Via: https://www.mdbg.net/chinese/dictionary?page=cc-cedict
download_latest_dict:
	curl -fSL https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz -o ./data/cedict_1_0_ts_utf-8_mdbg.txt.gz
	gunzip -f ./data/cedict_1_0_ts_utf-8_mdbg.txt.gz

update_dict:
	npm run ingest
	npm run export:d1
	npm run build:sitemap
