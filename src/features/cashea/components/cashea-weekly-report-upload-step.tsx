import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { FileSpreadsheet, Loader2, LockKeyhole, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActiveBusinessContext } from "@/features/business/components/active-business-context";
import { cn } from "@/lib/utils";
import type { ParsedCasheaWeeklyReport } from "../parse-cashea-weekly-report";
import { readCasheaWeeklyReportFile } from "../read-cashea-weekly-report-file";
import { CasheaDialogError } from "./cashea-dialog-summary";
import { CasheaWeeklyReportStep } from "./cashea-weekly-report-step";

type CasheaWeeklyReportUploadStepProps = {
  onReportLoaded: (report: ParsedCasheaWeeklyReport) => void;
};

export function CasheaWeeklyReportUploadStep({ onReportLoaded }: CasheaWeeklyReportUploadStepProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function processFile(file: File | undefined) {
    if (!file || isReading) return;
    setIsReading(true);
    setErrorMessage(null);

    try {
      const report = await readCasheaWeeklyReportFile(file);
      onReportLoaded(report);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "No pudimos leer el Reporte semanal Cashea. Verifica el archivo e intenta de nuevo.",
      );
    } finally {
      setIsReading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    void processFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!isReading) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    void processFile(file);
  }

  return (
    <CasheaWeeklyReportStep step="report" title="Reporte semanal Cashea" subtitle={<ActiveBusinessContext />}>
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          "group relative flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed px-4 py-8 text-center transition-colors sm:py-10",
          isDragging
            ? "border-primary bg-primary/10"
            : "border-primary/35 bg-primary/[0.025] hover:border-primary/65 hover:bg-primary/5",
        )}
      >
        <div className="text-primary relative mb-1 flex size-14 items-center justify-center" aria-hidden="true">
          <span
            className={cn(
              "bg-primary/10 absolute inset-0 rounded-xl motion-safe:transition-transform motion-safe:group-hover:-rotate-12",
              isDragging ? "-rotate-12" : "-rotate-6",
            )}
          />
          <span className="bg-card border-primary/20 relative flex size-14 items-center justify-center rounded-xl border shadow-xs">
            {isReading ? (
              <Loader2 className="size-7 animate-spin" />
            ) : (
              <FileSpreadsheet className="size-7" strokeWidth={1.6} />
            )}
          </span>
          {!isReading && (
            <span className="bg-primary text-primary-foreground absolute -right-2 -bottom-1 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide">
              XLSX
            </span>
          )}
        </div>

        <p role="status" className={cn("text-sm font-medium", !isReading && !isDragging && "hidden sm:block")}>
          {isReading ? "Leyendo reporte…" : isDragging ? "Suelta el Excel aquí" : "Arrastra aquí el Excel de Cashea"}
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          aria-label="Seleccionar archivo Excel de Reporte semanal Cashea"
          onChange={handleInputChange}
          disabled={isReading}
        />

        <Button
          type="button"
          className="after:absolute after:inset-0 after:rounded-lg"
          disabled={isReading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="size-4" aria-hidden="true" />
          Seleccionar Excel
        </Button>
      </div>

      {errorMessage && <CasheaDialogError>{errorMessage}</CasheaDialogError>}
      <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs">
        <LockKeyhole className="size-3.5 shrink-0" aria-hidden="true" />
        El Excel se procesa en este dispositivo.
      </p>
    </CasheaWeeklyReportStep>
  );
}
