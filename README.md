# animus-subject-ensembl-genes

Ensembl genes subject backend plugin for Animus.

This plugin uses the public Ensembl REST API to resolve gene symbols and expose Ensembl gene records as Animus subjects.

## Usage

```sh
animus plugin install launchapp-dev/animus-subject-ensembl-genes
```

Optional environment:

- `ENSEMBL_SYMBOL`: gene symbol query, default `BRCA2`
- `ENSEMBL_SPECIES`: Ensembl species name or alias, default `homo_sapiens`
- `ENSEMBL_API_URL`: API base URL, default `https://rest.ensembl.org`
- `ENSEMBL_LOCAL_QUERY`: local post-fetch text filter
- `ENSEMBL_LIMIT`: max genes from 1 to 50, default `10`
- `ENSEMBL_EXPAND`: expand `lookup/id` responses with transcripts and exons, default `false`

## Development

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run manifest
```
