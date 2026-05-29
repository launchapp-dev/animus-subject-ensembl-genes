import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-ensembl-genes";
const VERSION = "0.1.0";
const SUBJECT_KIND = "ensembl.gene";
const DEFAULT_API_URL = "https://rest.ensembl.org";
const DEFAULT_SPECIES = "homo_sapiens";
const DEFAULT_SYMBOL = "BRCA2";

interface Config {
  apiUrl: string;
  species: string;
  symbol: string;
  localQuery?: string;
  limit: number;
  expand: boolean;
}

interface EnsemblXref {
  id?: string;
  type?: string;
  dbname?: string;
  display_id?: string;
  primary_id?: string;
  description?: string;
  synonyms?: string[];
  version?: string;
}

interface EnsemblGene {
  id?: string;
  version?: number;
  object_type?: string;
  species?: string;
  biotype?: string;
  display_name?: string;
  description?: string;
  source?: string;
  db_type?: string;
  logic_name?: string;
  assembly_name?: string;
  seq_region_name?: string;
  start?: number;
  end?: number;
  strand?: number;
  canonical_transcript?: string;
  Transcript?: Array<Record<string, unknown>>;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("ENSEMBL_API_URL"), DEFAULT_API_URL),
    species: optionalEnv("ENSEMBL_SPECIES") ?? DEFAULT_SPECIES,
    symbol: optionalEnv("ENSEMBL_SYMBOL") ?? DEFAULT_SYMBOL,
    localQuery: optionalEnv("ENSEMBL_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("ENSEMBL_LIMIT"), 10, 50),
    expand: readBoolean(optionalEnv("ENSEMBL_EXPAND"), false),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalizeLabelValue(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

function geneId(record: EnsemblGene): string {
  return record.id ?? "";
}

function geneSubjectId(id: string): string {
  return `${SUBJECT_KIND}:${encodePart(id)}`;
}

function parseGeneSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const value = decodePart(raw).trim();
  if (!/^[A-Za-z0-9_.:-]+$/.test(value)) throw new Error(`expected id '${SUBJECT_KIND}:<stable-id>', got '${id}'`);
  return value;
}

function titleFromGene(record: EnsemblGene): string {
  return record.display_name || geneId(record);
}

function nativeStatus(record: EnsemblGene): string {
  return normalizeLabelValue(record.biotype || record.object_type || "gene");
}

function statusFromGene(record: EnsemblGene): SubjectStatus {
  return geneId(record) && titleFromGene(record) ? "done" : "ready";
}

function priorityFromGene(record: EnsemblGene): number {
  if (normalizeLabelValue(record.biotype || "") === "protein-coding") return 2;
  if (normalizeLabelValue(record.object_type || "") === "gene") return 3;
  return 4;
}

function labelsFromGene(record: EnsemblGene): string[] {
  const labels = new Set<string>(["ensembl", "gene", nativeStatus(record)]);
  if (record.species) labels.add(`species:${normalizeLabelValue(record.species)}`);
  if (record.object_type) labels.add(`type:${normalizeLabelValue(record.object_type)}`);
  if (record.biotype) labels.add(`biotype:${normalizeLabelValue(record.biotype)}`);
  if (record.seq_region_name) labels.add(`region:${normalizeLabelValue(record.seq_region_name)}`);
  if (record.source) labels.add(`source:${normalizeLabelValue(record.source)}`);
  return [...labels];
}

function speciesPath(species: string | undefined): string {
  if (!species) return "Multi";
  return species.split("_").map((part, index) => (index === 0 ? part.charAt(0).toUpperCase() + part.slice(1) : part)).join("_");
}

function ensemblUrl(record: EnsemblGene): string | undefined {
  const id = geneId(record);
  return id ? `https://www.ensembl.org/${speciesPath(record.species)}/Gene/Summary?g=${encodePart(id)}` : undefined;
}

function locationFromGene(record: EnsemblGene): string | undefined {
  if (!record.seq_region_name || record.start === undefined || record.end === undefined) return undefined;
  const strand = record.strand === -1 ? "-" : record.strand === 1 ? "+" : undefined;
  return [record.seq_region_name, `${record.start}-${record.end}`, strand].filter(Boolean).join(":");
}

function descriptionFromGene(record: EnsemblGene): string {
  return [record.object_type, record.biotype, locationFromGene(record), record.description].filter(Boolean).join(" | ");
}

function subjectFromGene(_config: Config, record: EnsemblGene, fetchedAt = new Date().toISOString()): Subject {
  return {
    id: geneSubjectId(geneId(record)),
    kind: SUBJECT_KIND,
    title: titleFromGene(record),
    description: descriptionFromGene(record),
    status: statusFromGene(record),
    created_at: fetchedAt,
    updated_at: fetchedAt,
    labels: labelsFromGene(record),
    assignee: record.species,
    url: ensemblUrl(record),
    native_status: nativeStatus(record),
    priority: priorityFromGene(record),
    custom: {
      stable_id: record.id,
      version: record.version,
      display_name: record.display_name,
      object_type: record.object_type,
      species: record.species,
      biotype: record.biotype,
      source: record.source,
      db_type: record.db_type,
      logic_name: record.logic_name,
      assembly_name: record.assembly_name,
      seq_region_name: record.seq_region_name,
      start: record.start,
      end: record.end,
      strand: record.strand,
      location: locationFromGene(record),
      canonical_transcript: record.canonical_transcript,
      transcript_count: record.Transcript?.length,
      raw: record,
    },
  };
}

function idsFromXrefs(response: EnsemblXref[], limit: number): string[] {
  const ids = response.filter((record) => normalizeLabelValue(record.type || "") === "gene" && record.id).map((record) => record.id as string);
  return [...new Set(ids)].slice(0, limit);
}

function matchesConfiguredFilters(config: Config, record: EnsemblGene): boolean {
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    geneId(record),
    titleFromGene(record),
    record.object_type,
    record.species,
    record.biotype,
    record.description,
    record.source,
    record.db_type,
    record.logic_name,
    record.assembly_name,
    record.seq_region_name,
    locationFromGene(record),
    record.canonical_transcript,
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: EnsemblGene, params: SubjectListParams): boolean {
  if (!geneId(record) || !matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromGene(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

class EnsemblGenesClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(path: string, configure?: (url: URL) => void): Promise<T> {
    const url = new URL(`${this.config.apiUrl}${path}`);
    configure?.(url);
    url.searchParams.set("content-type", "application/json");
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Ensembl API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async searchIds(): Promise<string[]> {
    const response = await this.requestJson<EnsemblXref[]>(`/xrefs/symbol/${encodePart(this.config.species)}/${encodePart(this.config.symbol)}`, (url) => {
      url.searchParams.set("object_type", "gene");
    });
    return idsFromXrefs(response, this.config.limit);
  }

  async get(id: string): Promise<EnsemblGene> {
    return this.requestJson<EnsemblGene>(`/lookup/id/${encodePart(id)}`, (url) => {
      if (this.config.expand) url.searchParams.set("expand", "1");
    });
  }

  async list(): Promise<EnsemblGene[]> {
    const ids = await this.searchIds();
    return Promise.all(ids.map((id) => this.get(id)));
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: EnsemblGenesClient; config: Config } | null = null;
  const runtime = (): { client: EnsemblGenesClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new EnsemblGenesClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records.filter((record) => matchesFilters(config, record, params)).map((record) => subjectFromGene(config, record)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromGene(config, await client.get(parseGeneSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["protein-coding", "lncrna", "mirna", "pseudogene", "gene"],
        status_dispatch_hints: [{ native_status: "protein-coding", status: "done" }],
        custom_fields: ["stable_id", "version", "display_name", "object_type", "species", "biotype", "source", "db_type", "logic_name", "assembly_name", "seq_region_name", "start", "end", "strand", "location", "canonical_transcript", "transcript_count", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.searchIds();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  EnsemblGenesClient,
  descriptionFromGene,
  ensemblUrl,
  geneId,
  geneSubjectId,
  idsFromXrefs,
  labelsFromGene,
  locationFromGene,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseGeneSubjectId,
  priorityFromGene,
  speciesPath,
  statusFromGene,
  subjectFromGene,
  titleFromGene,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Ensembl genes subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "ENSEMBL_SYMBOL", description: `Optional Ensembl gene symbol query. Defaults to ${DEFAULT_SYMBOL}.`, required: false },
    { name: "ENSEMBL_SPECIES", description: `Optional Ensembl species name or alias. Defaults to ${DEFAULT_SPECIES}.`, required: false },
    { name: "ENSEMBL_API_URL", description: `Optional Ensembl REST API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "ENSEMBL_LOCAL_QUERY", description: "Optional local text query applied to genes after fetch.", required: false },
    { name: "ENSEMBL_LIMIT", description: "Optional maximum gene count from 1 to 50. Defaults to 10.", required: false },
    { name: "ENSEMBL_EXPAND", description: "Optional boolean to expand lookup/id responses with transcripts and exons. Defaults to false.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
