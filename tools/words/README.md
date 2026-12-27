# Dictionaries

`words/*.json` hold bb's interface in twelve languages. When bb changes its words, users see a line in the settings and their own model adds what is new. To refresh the shipped files instead:

```sh
WORK=$(mktemp -d); APP=/Applications/bb.app/Contents/Resources/app.asar.unpacked/node_modules/bb-app
TS=node_modules/typescript
node tools/words/extract.cjs $TS $WORK/bb.jsonl $APP/app/dist/assets/*.js
find $APP/server/dist/builtin-plugins -name '*.js' | grep -E '/dist/(app|server)\.js$|/dist/chunks/' | xargs node tools/words/extract.cjs $TS $WORK/plugins.jsonl
python3 -I tools/words/gather.py $WORK $APP/server/dist/builtin-plugins/marketplace.json
python3 -I tools/words/translate.py $WORK es Spanish claude-sonnet-5-6 330 4      # each language
npx tsx tools/words/own.mts "$PWD" $WORK/own.json                                 # the plugin's own words
python3 -I tools/words/translate.py $WORK es Spanish claude-sonnet-5-6 330 2 $WORK/own.json
python3 -I tools/words/pack.py $WORK ru es de fr pt-BR it uk pl tr zh-CN ja ko
```

A translation to correct by hand goes to `tools/words/fix/<lang>.json` as `{"English": "translation"}`.
