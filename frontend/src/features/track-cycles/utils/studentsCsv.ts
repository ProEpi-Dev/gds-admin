import { format } from "date-fns";
import type { StudentProgress } from "../../../types/track-cycle.types";
import {
  getDisplayProgressPercentage,
  getProgressStatusLabel,
} from "../../track-progress/utils/progressDisplay";

const HEADERS = [
  "Nome",
  "E-mail",
  "Matrícula",
  "Status",
  "Progresso (%)",
  "Iniciado em",
  "Concluído em",
];

function formatDate(value?: string | null): string {
  return value ? format(new Date(value), "dd/MM/yyyy HH:mm") : "";
}

/**
 * Aspas em toda célula e, para o Excel não executar fórmula vinda do nome que
 * o próprio aluno digitou, um apóstrofo antes de =, +, - ou @ no início.
 */
function escapeCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV com ";" (o Excel em português abre direto), em ordem alfabética de nome. */
export function buildStudentsCsv(students: StudentProgress[]): string {
  const rows = [...students]
    .sort((a, b) =>
      a.participation.user.name.localeCompare(b.participation.user.name, "pt-BR"),
    )
    .map((s) => [
      s.participation.user.name,
      s.participation.user.email,
      s.participation.user.external_identifier ?? "",
      getProgressStatusLabel(s.status),
      getDisplayProgressPercentage(s).toFixed(2).replace(".", ","),
      formatDate(s.started_at),
      formatDate(s.completed_at),
    ]);

  return [HEADERS, ...rows]
    .map((line) => line.map(escapeCell).join(";"))
    .join("\n");
}

export function studentsCsvFileName(cycleName: string, date = new Date()): string {
  const slug = cycleName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
  return `participantes_${slug || "ciclo"}_${format(date, "yyyy-MM-dd")}.csv`;
}

export function downloadStudentsCsv(students: StudentProgress[], cycleName: string) {
  const blob = new Blob(["﻿" + buildStudentsCsv(students)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = studentsCsvFileName(cycleName);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
