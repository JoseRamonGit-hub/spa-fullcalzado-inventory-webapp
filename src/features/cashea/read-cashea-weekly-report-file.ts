import {
  parseCasheaWeeklyReportWorkbook,
  type ParsedCasheaWeeklyReport,
  type SpreadsheetCellValue,
  type SpreadsheetSheetData,
} from "./parse-cashea-weekly-report";

const MAX_REPORT_FILE_SIZE_BYTES = 10 * 1024 * 1024;

export async function readCasheaWeeklyReportFile(file: File): Promise<ParsedCasheaWeeklyReport> {
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    throw new Error("El Reporte semanal Cashea debe ser un archivo en formato .xlsx.");
  }

  if (file.size === 0) {
    throw new Error("El archivo seleccionado está vacío.");
  }

  if (file.size > MAX_REPORT_FILE_SIZE_BYTES) {
    throw new Error("El archivo supera el tamaño máximo permitido (10 MB).");
  }

  const { default: readXlsxFile, InvalidInputError, InvalidSpreadsheetError } = await import("read-excel-file/browser");

  let rawSheets: Array<{ sheet: string; data: SpreadsheetCellValue[][] }>;
  try {
    rawSheets = await readXlsxFile(file);
  } catch (error) {
    if (error instanceof InvalidInputError || error instanceof InvalidSpreadsheetError) {
      throw new Error(
        "No pudimos abrir el archivo. Verifica que sea el Reporte semanal Cashea original en formato .xlsx.",
        { cause: error },
      );
    }
    throw new Error("No pudimos leer el archivo Excel seleccionado. Intenta descargarlo nuevamente desde Cashea.", {
      cause: error,
    });
  }

  const sheets: SpreadsheetSheetData[] = rawSheets.map((item) => ({
    sheetName: item.sheet,
    rows: item.data,
  }));

  return parseCasheaWeeklyReportWorkbook(sheets);
}
