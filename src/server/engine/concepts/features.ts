/**
 * Concept evidence in a question: which library concepts its words, symbols
 * and quantities point at, and how strongly. Deterministic and explainable:
 * every point of score comes with the evidence string that produced it.
 *
 * Three kinds of evidence (classifier improvement steps 2 and 3):
 *   - terms     library phrases found in the tokenised text;
 *   - notation  formula and symbol patterns (ΔG, Ksp, dy/dx, ∫, sin²x);
 *   - quantity  a number followed by a unit, parsed by the engine's own unit
 *               parser (units.ts), mapped from its physical dimension to the
 *               concepts that use that kind of quantity (Ω → circuits,
 *               μF → capacitors, kJ mol⁻¹ → chemical thermodynamics).
 */

import { tokenize } from "../classify.ts";
import { parseUnit, type Dimension } from "../units.ts";
import { CONCEPTS, type Concept, type Subject } from "./library.ts";

export type ConceptEvidence = {
  readonly id: string;
  readonly subject: Subject;
  readonly score: number;
  readonly evidence: readonly string[];
};

type TermEntry = { key: string; weight: number; concepts: Concept[]; text: string };

/** Each phrase once, with the concepts that list it; shared phrases weigh less. */
const TERMS: readonly TermEntry[] = (() => {
  const byKey = new Map<string, TermEntry>();
  for (const c of CONCEPTS) {
    for (const t of c.terms) {
      const tokens = tokenize(t);
      if (tokens.length === 0) continue;
      const key = ` ${tokens.join(" ")} `;
      const e = byKey.get(key) ?? { key, weight: 0, concepts: [], text: t };
      if (!e.concepts.includes(c)) e.concepts.push(c);
      byKey.set(key, e);
    }
  }
  for (const e of byKey.values()) {
    const words = e.key.trim().split(" ").length;
    // A specific multi-word phrase is stronger evidence than one word.
    const base = words >= 3 ? 1.4 : words === 2 ? 1.0 : 0.6;
    e.weight = base / e.concepts.length;
  }
  return [...byKey.values()];
})();

/** Dimension (L, M, T, I, Θ, N, J) → concepts that use such a quantity. */
const DIMENSION_HINTS: readonly { dim: Dimension; label: string; hints: [string, number][] }[] = [
  { dim: [2, 1, -3, -2, 0, 0, 0], label: "resistance", hints: [["phy.current_electricity", 1.5]] },
  {
    dim: [-2, -1, 4, 2, 0, 0, 0],
    label: "capacitance",
    hints: [["phy.potential_capacitance", 1.5]],
  },
  {
    dim: [0, 1, -2, -1, 0, 0, 0],
    label: "magnetic field",
    hints: [
      ["phy.magnetic_effect", 1],
      ["phy.emi", 0.5],
      ["phy.magnetism_matter", 0.4],
    ],
  },
  { dim: [2, 1, -2, -1, 0, 0, 0], label: "magnetic flux", hints: [["phy.emi", 1.5]] },
  {
    dim: [2, 1, -2, -2, 0, 0, 0],
    label: "inductance",
    hints: [
      ["phy.emi", 1],
      ["phy.ac", 1],
    ],
  },
  {
    dim: [0, 0, 1, 1, 0, 0, 0],
    label: "charge",
    hints: [
      ["phy.electrostatics_field", 1],
      ["phy.potential_capacitance", 0.5],
    ],
  },
  {
    dim: [2, 1, -3, -1, 0, 0, 0],
    label: "voltage",
    hints: [
      ["phy.current_electricity", 0.7],
      ["phy.potential_capacitance", 0.5],
      ["phy.ac", 0.3],
      ["che.electrochemistry", 0.4],
    ],
  },
  {
    dim: [0, 0, 0, 1, 0, 0, 0],
    label: "current",
    hints: [
      ["phy.current_electricity", 0.7],
      ["phy.magnetic_effect", 0.5],
    ],
  },
  {
    dim: [2, 1, -2, 0, 0, -1, 0],
    label: "energy per mole",
    hints: [
      ["che.chem_thermo", 1],
      ["che.kinetics", 0.3],
    ],
  },
  {
    dim: [2, 1, -2, 0, -1, -1, 0],
    label: "entropy or molar heat capacity",
    hints: [
      ["che.chem_thermo", 1],
      ["phy.kinetic_theory", 0.3],
    ],
  },
  { dim: [0, 0, 0, 0, 0, 1, 0], label: "amount", hints: [["che.mole", 1]] },
  {
    dim: [-3, 0, 0, 0, 0, 1, 0],
    label: "concentration",
    hints: [
      ["che.solutions", 0.7],
      ["che.equilibrium", 0.7],
    ],
  },
  {
    dim: [0, 1, 0, 0, 0, -1, 0],
    label: "molar mass",
    hints: [
      ["che.mole", 1],
      ["che.solutions", 0.3],
    ],
  },
  {
    dim: [-1, 1, -2, 0, 0, 0, 0],
    label: "pressure or stress",
    hints: [
      ["phy.fluids", 0.5],
      ["phy.elasticity", 0.3],
      ["phy.kinetic_theory", 0.3],
    ],
  },
  {
    dim: [0, 0, 0, 0, 1, 0, 0],
    label: "temperature",
    hints: [
      ["phy.thermal_properties", 0.3],
      ["phy.kinetic_theory", 0.3],
      ["phy.thermodynamics", 0.3],
      ["che.chem_thermo", 0.2],
    ],
  },
  {
    dim: [1, 0, -1, 0, 0, 0, 0],
    label: "speed",
    hints: [
      ["phy.kinematics_1d", 0.4],
      ["phy.projectile", 0.2],
    ],
  },
  {
    dim: [1, 0, -2, 0, 0, 0, 0],
    label: "acceleration",
    hints: [
      ["phy.kinematics_1d", 0.3],
      ["phy.newton_laws", 0.3],
    ],
  },
  { dim: [1, 1, -2, 0, 0, 0, 0], label: "force", hints: [["phy.newton_laws", 0.5]] },
  {
    dim: [0, 1, -2, 0, 0, 0, 0],
    label: "force per length",
    hints: [
      ["phy.work_energy", 0.4],
      ["phy.shm", 0.4],
      ["phy.surface_tension", 0.4],
    ],
  },
  {
    dim: [2, 1, -3, 0, 0, 0, 0],
    label: "power",
    hints: [
      ["phy.work_energy", 0.5],
      ["phy.current_electricity", 0.3],
    ],
  },
  { dim: [2, 1, 0, 0, 0, 0, 0], label: "moment of inertia", hints: [["phy.rotation", 1]] },
  { dim: [-1, 1, -1, 0, 0, 0, 0], label: "viscosity", hints: [["phy.fluids", 1]] },
  {
    dim: [3, 0, 0, 0, 0, 0, 0],
    label: "volume",
    hints: [
      ["che.solutions", 0.3],
      ["che.mole", 0.3],
    ],
  },
];

const same = (a: Dimension, b: Dimension) => a.every((x, i) => x === b[i]);

/** Number then unit text, e.g. "4.4 g", "2 × 10^-3 mol L^-1", "6 Ω". */
const QUANTITY =
  /(?:\d+(?:\.\d+)?(?:\s*(?:×|x|\*)\s*10\s*\^?\s*[-−]?\d+)?)\s*((?:[A-Za-zΩμµÅ°][A-Za-z0-9ΩμµÅ°/·^\-−⁻¹²³]*)(?:\s+[A-Za-zΩμµ][A-Za-z0-9/·^\-−⁻¹²³]*){0,2})/g;

function normaliseUnitText(u: string): string {
  return u
    .replace(/µ/g, "μ")
    .replace(/−/g, "-")
    .replace(/⁻¹/g, "^-1")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/·/g, " ");
}

/** The longest leading run of words that parses as a unit, or undefined. */
function parseLeadingUnit(text: string): { unit: string; dim: Dimension } | undefined {
  const words = normaliseUnitText(text).trim().split(/\s+/);
  for (let n = words.length; n >= 1; n--) {
    const candidate = words.slice(0, n).join(" ");
    if (!/^[A-Za-zΩμÅ]/.test(candidate)) continue;
    try {
      const u = parseUnit(candidate);
      return { unit: candidate, dim: u.dim };
    } catch {
      // not a unit; try a shorter prefix
    }
  }
  return undefined;
}

function quantityHints(text: string): { conceptId: string; weight: number; evidence: string }[] {
  const out: { conceptId: string; weight: number; evidence: string }[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(QUANTITY)) {
    const raw = m[1] ?? "";
    if (/^°\s*C\b/.test(raw) || /^°C/.test(raw)) {
      if (!seen.has("celsius")) {
        seen.add("celsius");
        out.push({ conceptId: "phy.thermal_properties", weight: 0.4, evidence: "unit °C" });
      }
      continue;
    }
    const parsed = parseLeadingUnit(raw);
    if (!parsed) continue;
    const u = parsed.unit;
    // Rate constants (s⁻¹, min⁻¹) are kinetics, not oscillation frequency.
    if (/^(?:s|min|h)\s*\^\s*-1$/.test(u.replace(/\s+/g, ""))) {
      if (!seen.has("rate")) {
        seen.add("rate");
        out.push({ conceptId: "che.kinetics", weight: 1, evidence: `unit ${u}` });
      }
      continue;
    }
    if (/^(?:k|M|G)?Hz$/.test(u)) {
      if (!seen.has("hz")) {
        seen.add("hz");
        for (const [id, w] of [
          ["phy.waves", 0.5],
          ["phy.shm", 0.3],
          ["phy.ac", 0.3],
          ["phy.dual_nature", 0.3],
        ] as const)
          out.push({ conceptId: id, weight: w, evidence: `unit ${u}` });
      }
      continue;
    }
    if (/^(?:k|M)?eV$/.test(u)) {
      if (!seen.has(u)) {
        seen.add(u);
        const hints: [string, number][] =
          u === "MeV"
            ? [["phy.nuclei", 1.2]]
            : [
                ["phy.dual_nature", 0.7],
                ["phy.atoms_phy", 0.5],
                ["che.atomic_structure", 0.3],
              ];
        for (const [id, w] of hints) out.push({ conceptId: id, weight: w, evidence: `unit ${u}` });
      }
      continue;
    }
    if (/^(?:nm|Å|pm)$/.test(u)) {
      if (!seen.has("wavelength")) {
        seen.add("wavelength");
        for (const [id, w] of [
          ["phy.dual_nature", 0.5],
          ["phy.wave_optics", 0.3],
          ["che.atomic_structure", 0.4],
        ] as const)
          out.push({ conceptId: id, weight: w, evidence: `unit ${u}` });
      }
      continue;
    }
    const hint = DIMENSION_HINTS.find((h) => same(h.dim, parsed.dim));
    if (!hint || seen.has(hint.label)) continue;
    seen.add(hint.label);
    for (const [id, w] of hint.hints)
      out.push({ conceptId: id, weight: w, evidence: `${hint.label} (${u})` });
  }
  return out;
}

/** All concepts with any evidence in the text, strongest first. */
export function extractConcepts(text: string): ConceptEvidence[] {
  const acc = new Map<string, { score: number; evidence: string[] }>();
  const add = (id: string, w: number, ev: string) => {
    const e = acc.get(id) ?? { score: 0, evidence: [] };
    e.score += w;
    e.evidence.push(ev);
    acc.set(id, e);
  };

  const hay = ` ${tokenize(text).join(" ")} `;
  for (const t of TERMS) {
    if (!hay.includes(t.key)) continue;
    for (const c of t.concepts) add(c.id, t.weight, `"${t.text}"`);
  }
  for (const c of CONCEPTS) {
    for (const re of c.notation ?? [])
      if (re.test(text)) add(c.id, 1, `notation ${re.source.slice(0, 24)}`);
  }
  for (const q of quantityHints(text)) add(q.conceptId, q.weight, q.evidence);

  const bySubject = new Map(CONCEPTS.map((c) => [c.id, c.subject]));
  return [...acc.entries()]
    .map(([id, e]) => ({
      id,
      subject: bySubject.get(id) ?? "physics",
      score: Math.round(e.score * 1000) / 1000,
      evidence: e.evidence,
    }))
    .sort((a, b) => b.score - a.score);
}
