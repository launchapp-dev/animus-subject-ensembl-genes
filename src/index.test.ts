import { describe, expect, it } from "vitest";
import {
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
} from "./index";

const config = {
  apiUrl: "https://rest.ensembl.org",
  species: "homo_sapiens",
  symbol: "BRCA2",
  limit: 10,
  expand: false,
};

const gene = {
  id: "ENSG00000139618",
  version: 19,
  object_type: "Gene",
  species: "homo_sapiens",
  biotype: "protein_coding",
  display_name: "BRCA2",
  description: "BRCA2 DNA repair associated [Source:HGNC Symbol;Acc:HGNC:1101]",
  source: "ensembl_havana",
  db_type: "core",
  logic_name: "ensembl_havana_gene",
  assembly_name: "GRCh38",
  seq_region_name: "13",
  start: 32315086,
  end: 32400268,
  strand: 1,
  canonical_transcript: "ENST00000380152.8",
};

describe("Ensembl gene helpers", () => {
  it("builds ids", () => {
    expect(geneId(gene)).toBe("ENSG00000139618");
    expect(geneSubjectId("ENSG00000139618")).toBe("ensembl.gene:ENSG00000139618");
    expect(parseGeneSubjectId("ensembl.gene:ENSG00000139618")).toBe("ENSG00000139618");
    expect(() => parseGeneSubjectId("ensembl.gene:not valid")).toThrow(/expected id/);
  });

  it("maps genes to subjects", () => {
    const subject = subjectFromGene(config, gene, "2026-05-29T20:00:00Z");
    expect(subject.id).toBe("ensembl.gene:ENSG00000139618");
    expect(subject.kind).toBe("ensembl.gene");
    expect(subject.title).toBe("BRCA2");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("protein-coding");
    expect(subject.assignee).toBe("homo_sapiens");
    expect(subject.priority).toBe(2);
    expect(subject.url).toBe("https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=ENSG00000139618");
    expect(subject.custom?.location).toBe("13:32315086-32400268:+");
  });

  it("extracts gene fields", () => {
    expect(titleFromGene(gene)).toBe("BRCA2");
    expect(speciesPath("homo_sapiens")).toBe("Homo_sapiens");
    expect(ensemblUrl(gene)).toBe("https://www.ensembl.org/Homo_sapiens/Gene/Summary?g=ENSG00000139618");
    expect(locationFromGene(gene)).toBe("13:32315086-32400268:+");
    expect(descriptionFromGene(gene)).toBe("Gene | protein_coding | 13:32315086-32400268:+ | BRCA2 DNA repair associated [Source:HGNC Symbol;Acc:HGNC:1101]");
    expect(nativeStatus(gene)).toBe("protein-coding");
    expect(statusFromGene({})).toBe("ready");
    expect(priorityFromGene({ ...gene, biotype: "lncRNA" })).toBe(3);
    expect(priorityFromGene({ id: "x" })).toBe(4);
  });

  it("labels and filters genes", () => {
    expect(labelsFromGene(gene)).toEqual(["ensembl", "gene", "protein-coding", "species:homo-sapiens", "type:gene", "biotype:protein-coding", "region:13", "source:ensembl-havana"]);
    expect(matchesConfiguredFilters({ ...config, localQuery: "HGNC" }, gene)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "does-not-match" }, gene)).toBe(false);
    expect(matchesFilters(config, gene, { labels_all: ["ensembl", "biotype:protein-coding"] })).toBe(true);
  });

  it("normalizes xref responses", () => {
    expect(idsFromXrefs([{ id: "ENSG00000139618", type: "gene" }, { id: "ENST0001", type: "transcript" }, { id: "ENSG00000139618", type: "gene" }], 10)).toEqual(["ENSG00000139618"]);
    expect(idsFromXrefs([{ id: "ENSG1", type: "gene" }, { id: "ENSG2", type: "gene" }], 1)).toEqual(["ENSG1"]);
  });
});
