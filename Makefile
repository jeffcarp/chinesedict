proto:
	protoc \
		--python_out=scripts/. \
		dictionary.proto

# Via: https://www.mdbg.net/chinese/dictionary?page=cc-cedict
download_latest_dict:
	curl -fSL https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz -o ./data/cedict_1_0_ts_utf-8_mdbg.txt.gz
	gunzip -f ./data/cedict_1_0_ts_utf-8_mdbg.txt.gz

update_dict:
	uv run python scripts/update.py -u cedict chengyu hsk percentile
	uv run python scripts/make_svelte_data.py
	npm run build:sitemap
