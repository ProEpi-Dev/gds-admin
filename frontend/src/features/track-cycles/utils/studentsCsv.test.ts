import { describe, expect, it } from "vitest";
import type { StudentProgress } from "../../../types/track-cycle.types";
import { buildStudentsCsv, studentsCsvFileName } from "./studentsCsv";

function student(
  name: string,
  overrides: Partial<StudentProgress> = {},
  externalIdentifier: string | null = "261042915",
): StudentProgress {
  return {
    id: 1,
    participation_id: 1,
    track_cycle_id: 27,
    status: "in_progress",
    progress_percentage: 66.6667,
    started_at: "2026-11-30T12:00:00.000Z",
    completed_at: undefined,
    participation: {
      user: {
        id: 1,
        name,
        email: `${name.toLowerCase().replace(/\s/g, ".")}@example.com`,
        external_identifier: externalIdentifier,
      },
    },
    ...overrides,
  };
}

describe("buildStudentsCsv", () => {
  it("gera cabeçalho e uma linha por aluno, em ordem alfabética", () => {
    const lines = buildStudentsCsv([student("Bruna"), student("Álvaro")]).split("\n");

    expect(lines[0]).toBe(
      '"Nome";"E-mail";"Matrícula";"Status";"Progresso (%)";"Iniciado em";"Concluído em"',
    );
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/^"Álvaro";"álvaro@example.com";"261042915";"Em progresso";"66,67";"30\/11\/2026 \d\d:00";""$/);
    expect(lines[2]).toMatch(/^"Bruna";/);
  });

  it("concluído aparece com 100% e data de conclusão", () => {
    const [, line] = buildStudentsCsv([
      student("Ana", {
        status: "completed",
        progress_percentage: 93.33,
        completed_at: "2026-12-02T15:30:00.000Z",
      }),
    ]).split("\n");

    expect(line).toContain('"Concluído";"100,00"');
    expect(line).toMatch(/"02\/12\/2026 \d\d:30"$/);
  });

  it("matrícula ausente fica vazia", () => {
    const [, line] = buildStudentsCsv([student("Ana", {}, null)]).split("\n");

    expect(line.split(";")[2]).toBe('""');
  });

  it("escapa aspas e neutraliza fórmula no nome", () => {
    const [, line] = buildStudentsCsv([student('=HYPERLINK("x") "Zé"')]).split("\n");

    expect(line.startsWith(`"'=HYPERLINK(""x"") ""Zé"""`)).toBe(true);
  });
});

describe("studentsCsvFileName", () => {
  it("usa o nome do ciclo sem acentos nem símbolos", () => {
    expect(
      studentsCsvFileName(
        "Questionário de reposição da palestra 23/11",
        new Date(2026, 11, 8),
      ),
    ).toBe("participantes_questionario_de_reposicao_da_palestra_23_11_2026-12-08.csv");
  });
});
