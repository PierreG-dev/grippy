import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { jsonifyBody, parseLossless, JsonSyntaxError } from "@/lib/pyjson";
import { secureFilename, splitext } from "@/lib/werkzeug";

const reference = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "python-reference.json"), "utf8"));

describe("jsonify (Flask)", () => {
  const cases: [string, string][] = reference.jsonify.map((c: { input: string; output: string }) => [c.input, c.output]);
  it.each(cases)("%s", (input, output) => {
    expect(jsonifyBody(parseLossless(input))).toBe(output);
  });

  it("refuse un JSON invalide avec la position", () => {
    expect(() => parseLossless('{"a":1,}')).toThrow(JsonSyntaxError);
    expect(() => parseLossless("{'a':1}")).toThrow(JsonSyntaxError);
    expect(() => parseLossless("[1] x")).toThrow(JsonSyntaxError);
  });
});

describe("secure_filename (Werkzeug, Linux)", () => {
  const cases: [string, string, string][] = reference.secure_filename.map((c: { input: string; output: string; ext: string }) => [
    c.input,
    c.output,
    c.ext,
  ]);
  it.each(cases)("%j", (input, output, ext) => {
    const s = secureFilename(input);
    expect(s).toBe(output);
    expect(splitext(s)[1]).toBe(ext);
  });
});

describe("noms à l'envoi", async () => {
  const { namesFor } = await import("@/lib/upload");
  it.each([
    ["Été 2026 (v2).PDF", "Été 2026 (v2).PDF", ".PDF"],
    ["日本.txt", "日本.txt", ".txt"],
    ["archive.tar.gz", "archive.tar.gz", ".gz"],
    ["C:\\Users\\moi\\rendu.zip", "rendu.zip", ".zip"],
    ["sans-extension", "sans-extension", ""],
    // Extension non simple : celle de secure_filename, comme avant.
    ["bizarre.é$", "bizarre.é$", ".e"],
  ])("%s", (input, original, ext) => {
    expect(namesFor(input)).toEqual({ original, ext });
  });
});
