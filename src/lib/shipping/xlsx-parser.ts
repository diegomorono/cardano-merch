/**
 * Pseudo-code Logical Map:
 * 1. Implement extractSheet1XmlFromXlsx(buffer) using Node's built-in zlib.inflateRawSync
 *    to locate and decompress 'xl/worksheets/sheet1.xml' from a ZIP/XLSX buffer without external dependencies.
 * 2. Implement parseSheet1Rows(xml) to extract cell values (inline strings, shared strings, or numeric <v>).
 * 3. Implement parsePopCustomsQuotesXlsx(buffer, targetProductCodes, remoteUpdatedAt) to:
 *    - Extract 'pop' manufacturer zones and country lists from header rows.
 *    - Extract standard/express first & additional item rates for all target product codes.
 *    - Apply the exact POPCustoms rules (Rest Of World standard=0 -> unavailable; GLD_C5-M express=0 -> inherit GLD_C5-W;
 *      8-15d Standard / 3-7d Express).
 *    - Validate every NormalizedShippingRate before returning.
 */

import { inflateRawSync } from "zlib";
import countriesData from "../countries-data.json";
import { usdToCents, validateNormalizedRate } from "./schema";
import { CATALOG_PRODUCT_CODES, resolveZoneForCountry } from "./seed-normalizer";
import { NormalizedShippingRate } from "./types";

const LOCAL_FILE_HEADER_SIG = 0x04034b50;
const CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const END_OF_CENTRAL_DIR_SIG = 0x06054b50;

export function extractZipEntry(zipBuffer: Buffer, targetFileName: string): Buffer {
  // Locate End of Central Directory (EOCD)
  let eocdOffset = -1;
  for (let i = zipBuffer.length - 22; i >= Math.max(0, zipBuffer.length - 65557); i--) {
    if (zipBuffer.readUInt32LE(i) === END_OF_CENTRAL_DIR_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid XLSX/ZIP buffer: End of Central Directory signature not found.");
  }

  const centralDirOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);

  let cursor = centralDirOffset;
  for (let idx = 0; idx < totalEntries; idx++) {
    if (zipBuffer.readUInt32LE(cursor) !== CENTRAL_DIR_HEADER_SIG) {
      throw new Error("Invalid XLSX/ZIP central directory header.");
    }
    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const fileNameLen = zipBuffer.readUInt16LE(cursor + 28);
    const extraLen = zipBuffer.readUInt16LE(cursor + 30);
    const commentLen = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const fileName = zipBuffer.toString("utf8", cursor + 46, cursor + 46 + fileNameLen);
    cursor += 46 + fileNameLen + extraLen + commentLen;

    if (fileName === targetFileName) {
      if (zipBuffer.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_HEADER_SIG) {
        throw new Error(`Invalid local file header for ${targetFileName}`);
      }
      const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
      const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const slice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

      if (compressionMethod === 0) return Buffer.from(slice);
      if (compressionMethod === 8) return inflateRawSync(slice);
      throw new Error(`Unsupported ZIP compression method ${compressionMethod} for ${targetFileName}`);
    }
  }

  throw new Error(`Entry ${targetFileName} not found in XLSX archive.`);
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

export function parseSheet1Rows(xml: string): string[][] {
  const rows: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\b[^>]*>([\s\S]*?)<\/c>/g;
  const textRegex = /<(?:t|v)\b[^>]*>([\s\S]*?)<\/(?:t|v)>/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowContent = rowMatch[1];
    const cells: string[] = [];
    let cellMatch: RegExpExecArray | null;
    cellRegex.lastIndex = 0;

    while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
      const cellContent = cellMatch[1];
      let combined = "";
      let textMatch: RegExpExecArray | null;
      textRegex.lastIndex = 0;
      while ((textMatch = textRegex.exec(cellContent)) !== null) {
        combined += decodeXmlEntities(textMatch[1]);
      }
      cells.push(combined.trim());
    }

    if (cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  }

  return rows;
}

interface ParsedZoneRate {
  stdFirst: number;
  stdNext: number;
  expFirst: number;
  expNext: number;
}

export function parsePopCustomsQuotesXlsx(
  xlsxBuffer: Buffer,
  remoteUpdatedAt: string | null = null
): NormalizedShippingRate[] {
  const sheetXml = extractZipEntry(xlsxBuffer, "xl/worksheets/sheet1.xml").toString("utf8");
  const rows = parseSheet1Rows(sheetXml);

  const popZones: Array<{ zone: string; countries: string[] }> = [];
  const productRates = new Map<string, Map<string, ParsedZoneRate>>();

  let inPopZones = false;
  let currentProduct: string | null = null;
  let currentManufacturer = "pop";

  const targetSet = new Set<string>(CATALOG_PRODUCT_CODES.filter((c) => c !== "DEFAULT"));

  for (const vals of rows) {
    const first = vals[0] ?? "";

    if (first.startsWith("manufacturer:")) {
      inPopZones = first === "manufacturer: pop";
      continue;
    }

    if (inPopZones && first.startsWith("shipping zone:")) {
      const zoneName = first.replace("shipping zone:", "").trim();
      const countriesRaw = (vals[1] ?? "").replace("countries:", "").trim();
      const countries = countriesRaw
        .split(",")
        .map((c) => c.trim().toUpperCase())
        .filter((c) => /^[A-Z]{2}$/.test(c));
      if (zoneName && countries.length > 0) {
        popZones.push({ zone: zoneName, countries });
      }
      continue;
    }

    if (first === "product code") {
      inPopZones = false;
      continue;
    }

    // Product header row: [code, name, manufacturer, zone, 'standard', sf, sn, 'express', ef, en]
    if (vals.length >= 10 && targetSet.has(first)) {
      currentProduct = first;
      currentManufacturer = vals[2] || "pop";
      const zoneName = vals[3];
      if (!productRates.has(currentProduct)) {
        productRates.set(currentProduct, new Map());
      }
      productRates.get(currentProduct)!.set(zoneName, {
        stdFirst: Number(vals[5] || 0),
        stdNext: Number(vals[6] || 0),
        expFirst: Number(vals[8] || 0),
        expNext: Number(vals[9] || 0),
      });
      continue;
    }

    // Continuation zone row for currentProduct: [zone, 'standard', sf, sn, 'express', ef, en]
    if (currentProduct && currentManufacturer === "pop" && vals.length >= 7 && vals[1] === "standard") {
      const zoneName = first;
      productRates.get(currentProduct)!.set(zoneName, {
        stdFirst: Number(vals[2] || 0),
        stdNext: Number(vals[3] || 0),
        expFirst: Number(vals[5] || 0),
        expNext: Number(vals[6] || 0),
      });
      continue;
    }

    if (vals.length >= 10 && !targetSet.has(first)) {
      currentProduct = null;
    }
  }

  if (popZones.length === 0 || productRates.size === 0) {
    throw new Error("Parsed POPCustoms XLSX contained zero zones or zero matching catalog products.");
  }

  const countryCodes = new Set<string>(
    countriesData.map((c) => c.code.trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c))
  );
  countryCodes.add("ROW");

  const defaultMap = productRates.get("YF61") ?? productRates.values().next().value;
  const womensTeeMap = productRates.get("GLD_C5-W");

  const normalized: NormalizedShippingRate[] = [];
  for (const countryCode of Array.from(countryCodes).sort()) {
    const { zoneName } =
      countryCode === "ROW"
        ? { zoneName: "Rest Of World" }
        : resolveZoneForCountry(countryCode, popZones);

    for (const productCode of CATALOG_PRODUCT_CODES) {
      const lookupCode = productCode === "DEFAULT" ? "YF61" : productCode;
      const pMap = productRates.get(lookupCode) ?? defaultMap;
      const zr =
        pMap?.get(zoneName) ??
        pMap?.get("Rest Of World") ??
        defaultMap?.get(zoneName) ??
        defaultMap?.get("Rest Of World") ??
        { stdFirst: 0, stdNext: 0, expFirst: 25, expNext: 0 };

      const dzr = defaultMap?.get(zoneName) ?? defaultMap?.get("Rest Of World") ?? zr;
      const wzr = womensTeeMap?.get(zoneName) ?? womensTeeMap?.get("Rest Of World");

      const isRowZeroStd = zoneName === "Rest Of World" && zr.stdFirst === 0 && zr.stdNext === 0;
      const stdAvailable = !isRowZeroStd;
      const stdBaseCents = stdAvailable ? usdToCents(zr.stdFirst) : 0;
      const stdNextCents = stdAvailable ? usdToCents(zr.stdNext) : 0;

      const stdCandidate: NormalizedShippingRate = {
        countryCode,
        regionCode: "",
        productCode,
        zoneName,
        manufacturer: "pop",
        shippingMethod: "standard",
        available: stdAvailable,
        baseRateCents: stdBaseCents,
        perItemRateCents: stdNextCents,
        freeShippingEnabled: stdAvailable && stdBaseCents === 0 && stdNextCents === 0,
        freeShippingThresholdCents: null,
        currency: "USD",
        estimatedDaysMin: 8,
        estimatedDaysMax: 15,
        sourceUpdatedAt: remoteUpdatedAt,
      };
      const stdCheck = validateNormalizedRate(stdCandidate, normalized.length);
      if (!stdCheck.ok || !stdCheck.data) {
        throw new Error(`Invalid XLSX standard rate: ${stdCheck.errors.join("; ")}`);
      }
      normalized.push(stdCheck.data);

      let expFirst = zr.expFirst;
      let expNext = zr.expNext;
      if (expFirst === 0 && expNext === 0) {
        if (productCode === "GLD_C5-M" && wzr && wzr.expFirst > 0) {
          expFirst = wzr.expFirst;
          expNext = wzr.expNext;
        } else {
          expFirst = dzr.expFirst > 0 ? dzr.expFirst : 25;
          expNext = dzr.expNext;
        }
      }

      const expCandidate: NormalizedShippingRate = {
        countryCode,
        regionCode: "",
        productCode,
        zoneName,
        manufacturer: "pop",
        shippingMethod: "express",
        available: true,
        baseRateCents: usdToCents(expFirst),
        perItemRateCents: usdToCents(expNext),
        freeShippingEnabled: false,
        freeShippingThresholdCents: null,
        currency: "USD",
        estimatedDaysMin: 3,
        estimatedDaysMax: 7,
        sourceUpdatedAt: remoteUpdatedAt,
      };
      const expCheck = validateNormalizedRate(expCandidate, normalized.length);
      if (!expCheck.ok || !expCheck.data) {
        throw new Error(`Invalid XLSX express rate: ${expCheck.errors.join("; ")}`);
      }
      normalized.push(expCheck.data);
    }
  }

  return normalized;
}
