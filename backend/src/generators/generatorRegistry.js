import { EcrTxtGenerator } from './EcrTxtGenerator.js';
import { EpfCalcXlsxGenerator } from './EpfCalcXlsxGenerator.js';
import { EsiCalcXlsxGenerator } from './EsiCalcXlsxGenerator.js';
import { EsicContributionXlsGenerator } from './EsicContributionXlsGenerator.js';
import { PaysheetXlsxGenerator } from './PaysheetXlsxGenerator.js';

const generators = [
  new PaysheetXlsxGenerator(),
  new EcrTxtGenerator(),
  new EsicContributionXlsGenerator(),
  new EpfCalcXlsxGenerator(),
  new EsiCalcXlsxGenerator(),
];

const generatorByType = new Map(generators.map((g) => [g.reportType, g]));

export function getReportGenerator(reportType) {
  const gen = generatorByType.get(reportType);
  if (!gen) {
    throw new Error(`No generator registered for reportType "${reportType}"`);
  }
  return gen;
}
