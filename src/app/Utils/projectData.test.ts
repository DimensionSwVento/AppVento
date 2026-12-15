import { describe, expect, it } from "vitest";
import {
  areaRangeForCapacity,
  calcNumAerogeneradores,
  eligibleCategorias,
} from "./projectData";

describe("areaRangeForCapacity", () => {
  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "devuelve null para capacidad inválida: %s",
    (mw) => {
      expect(areaRangeForCapacity(mw, "M")).toBeNull();
    },
  );

  it("banda de área alrededor de la esperada: [0.6×, 1.6×]", () => {
    // El área esperada se deriva de los hexes necesarios (turbinas ÷ turbinas/hex);
    // aquí solo verificamos la RELACIÓN de la banda, no el valor absoluto.
    const r = areaRangeForCapacity(35, "M")!;
    expect(r.min).toBeCloseTo(r.esperada * 0.6, 5);
    expect(r.max).toBeCloseTo(r.esperada * 1.6, 5);
    expect(r.min).toBeLessThan(r.esperada);
    expect(r.esperada).toBeLessThan(r.max);
  });

  it("usa la categoría M como referencia si no hay categoría", () => {
    expect(areaRangeForCapacity(35, null)).toEqual(areaRangeForCapacity(35, "M"));
  });

  it("categorías distintas producen rangos distintos (más turbinas/hex = menos área)", () => {
    const s = areaRangeForCapacity(12, "S")!;
    const l = areaRangeForCapacity(12, "L")!;
    expect(s.esperada).not.toBeCloseTo(l.esperada, 5);
  });
});

describe("calcNumAerogeneradores (nº por capacidad nominal)", () => {
  it("es 0 sin categoría o sin capacidad", () => {
    expect(calcNumAerogeneradores(0, "M")).toBe(0);
    expect(calcNumAerogeneradores(10, null)).toBe(0);
  });

  it("es al menos 1 con capacidad y categoría válidas", () => {
    expect(calcNumAerogeneradores(0.1, "M")).toBe(1);
  });

  it("deriva de ceil(capacidad ÷ potencia por turbina)", () => {
    // M = 582 kW = 0.582 MW → 5 MW ⇒ ceil(5/0.582) = 9 turbinas.
    expect(calcNumAerogeneradores(5, "M")).toBe(9);
  });

  it("aplica el tope duro de la categoría (máx. 30 pequeñas)", () => {
    // S = 29 kW → 1 MW ⇒ ceil(1/0.029) = 35, pero el tope de S es 30.
    expect(calcNumAerogeneradores(1, "S")).toBe(30);
  });
});

describe("eligibleCategorias (por capacidad de proyecto)", () => {
  it("vacío para capacidad inválida", () => {
    expect(eligibleCategorias(0)).toEqual([]);
    expect(eligibleCategorias(-5)).toEqual([]);
  });

  it("solo S para proyectos pequeños (< 0.5 MW)", () => {
    expect(eligibleCategorias(0.3)).toEqual(["S"]);
  });

  it("S y M se solapan entre 0.5 y 1 MW", () => {
    expect(eligibleCategorias(0.7)).toEqual(["S", "M"]);
  });

  it("solo M en el rango medio (p.ej. 10 MW)", () => {
    expect(eligibleCategorias(10)).toEqual(["M"]);
  });

  it("M y L se solapan entre 20 y 25 MW", () => {
    expect(eligibleCategorias(22)).toEqual(["M", "L"]);
  });

  it("solo L por encima de 25 MW", () => {
    expect(eligibleCategorias(30)).toEqual(["L"]);
  });
});
