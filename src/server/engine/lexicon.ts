/**
 * Concept lexicon: words and symbols students meet in questions, mapped to
 * the vocabulary official syllabi use. A question says "a stone is thrown
 * at 30°"; the syllabus says "projectile motion". The classifier adds these
 * syllabus terms to the query (never to the syllabus side).
 *
 * This is curated domain knowledge, not learned weights. Each entry should be
 * a general concept signal, not a patch for one test item. Extend it as the
 * evaluation finds systematic misses (docs/AI_ARCHITECTURE.md §2).
 */
export const CONCEPT_LEXICON: readonly (readonly [RegExp, string])[] = [
  // Physics
  [
    /\bproject(?:ed|ile)|\bthrown\b|trajector|horizontal range|time of flight|maximum height/i,
    "projectile motion plane",
  ],
  [
    /\bfrom rest\b|uniform(?:ly)? accelerat|km\/h|\bdecelerat|\bdisplacement\b|\bvelocity\b/i,
    "motion straight line uniformly accelerated velocity",
  ],
  [/\bfriction/i, "friction static kinetic laws"],
  [
    /contact force|\bpushes?\b|\bpulled\b|\btension\b|\bblocks?\b|newton'?s? (?:first|second|third)/i,
    "newton laws motion force",
  ],
  [/\bspring\b|elastic potential|compressed by|stretched by/i, "potential energy spring"],
  [/kinetic energy|work done|work needed|work required|\bpower\b/i, "work energy theorem kinetic"],
  [
    /escape (?:speed|velocity)|\borbit|satellite|\bplanet\b|gravitational/i,
    "gravitation escape velocity",
  ],
  [
    /pendulum|\bs\.?h\.?m\b|simple harmonic|oscillat|amplitude/i,
    "oscillations simple harmonic periodic",
  ],
  [/\bwave(?:length|s)?\b|frequency|\bsound\b|resonance/i, "wave motion speed"],
  [/capacit/i, "capacitance capacitor energy"],
  [/coulomb|point charges?|\bμc\b|electric field/i, "coulomb law electric charges field"],
  [
    /resistor|\bohms?\b|\bΩ\b|internal resistance|battery|\bemf\b|terminal voltage|kirchhoff/i,
    "current electricity resistance cell emf",
  ],
  [/magnetic field|solenoid|biot|ampere|lorentz/i, "magnetic effects current"],
  [
    /induced emf|faraday|lenz|inductance|alternating/i,
    "electromagnetic induction alternating current",
  ],
  [
    /\blens\b|\bmirror|focal length|refract|image distance|magnification|prism/i,
    "optics lens mirror refraction",
  ],
  [/interference|diffraction|young'?s|polari[sz]/i, "wave optics interference"],
  [
    /photoelectric|work function|de broglie|threshold frequency/i,
    "dual nature radiation photoelectric",
  ],
  [/nucle(?:us|ar)|radioactiv|half-life of a radioactive|binding energy/i, "nuclei radioactivity"],
  [
    /internal energy|heat absorbed|absorbs? \d+ j|isotherm|adiabat|carnot/i,
    "first law thermodynamics heat work internal energy",
  ],
  [/significant figures|dimension(?:al|s)|least count|\bsi unit/i, "units measurements dimensions"],
  // Chemistry
  [
    /\bpo?h\b|\[h\+\]|\bkw\b|\bacid|\bbase\b|buffer|\bhcl\b|\bnaoh\b|dissociat/i,
    "ionic equilibrium acid base ionization ph",
  ],
  [/le chatelier|equilibrium constant|\bkc\b|\bkp\b/i, "chemical equilibrium constant"],
  [
    /half-life|rate constant|first[- ]order|order of (?:the )?reaction|activation energy|arrhenius/i,
    "chemical kinetics rate reaction order",
  ],
  [
    /Δg|Δh|Δs|enthalpy|entropy|gibbs|spontane/i,
    "thermodynamics gibbs energy spontaneity enthalpy entropy",
  ],
  [
    /\be°|electrode potential|galvanic|daniell|nernst|electrolys/i,
    "electrochemistry electrochemical cells electrode potential",
  ],
  [
    /\bmoles?\b|molar mass|avogadro|stoichiometr|limiting reagent/i,
    "mole concept atomic molecular masses",
  ],
  [/molarity|molality|made up to|mole fraction|colligative|raoult/i, "solutions concentration"],
  [
    /hybridi[sz]|vsepr|bond order|lewis structure|dipole moment/i,
    "chemical bonding molecular structure",
  ],
  [/quantum number|orbital|electronic configuration|bohr|aufbau/i, "atomic structure"],
  // Mathematics
  [/\broots?\b|quadratic|discriminant/i, "quadratic equations roots"],
  [/complex number|\biota\b|argand|modulus and argument/i, "complex numbers"],
  [
    /committee|in how many ways|arrange|arrangements|permutation|combination|choose \d+|chosen from/i,
    "permutations combinations counting",
  ],
  [/coefficient of|binomial|expansion of/i, "binomial theorem expansion"],
  [/\bdice\b|\bdie\b|probability|\bcoins?\b|playing cards|at random/i, "probability events"],
  [/determinant|\bmatri(?:x|ces)\b/i, "matrices determinants"],
  [/integral|integrate|∫|antiderivative|area under/i, "integrals definite integral"],
  [
    /derivative|differentiat|d\/dx|maxima|minima|tangent to the curve/i,
    "differentiability derivatives",
  ],
  [
    /arithmetic progression|geometric progression|\ba\.?p\.?\b|\bg\.?p\.?\b|sum to infinity|first \d+ terms|common (?:ratio|difference)/i,
    "sequence series progression",
  ],
  [
    /distance of (?:the )?point|from the line|slope|intercept|straight line/i,
    "straight lines slope distance point",
  ],
  [/circle|parabola|ellipse|hyperbola|conic/i, "conic sections circle"],
  [/\bvectors?\b|dot product|cross product/i, "vector algebra"],
  [/\bsin\b|\bcos\b|\btan\b|trigonometr/i, "trigonometric functions"],
  [/limit of|continuous at|continuity/i, "limits continuity"],
  // Biology
  [
    /genotype|phenotype|dominant|recessive|monohybrid|dihybrid|\ballele|offspring|mendel|\bcross\b/i,
    "mendelian inheritance heredity variation",
  ],
  [
    /\bdna\b|\brna\b|adenine|guanine|cytosine|thymine|chargaff|replication|transcription|translation/i,
    "molecular basis inheritance dna",
  ],
  [
    /glycolysis|\batp\b|krebs|respiration|fermentation|electron transport/i,
    "respiration glycolysis cellular",
  ],
  [
    /calvin|chloroplast|photosynth|stroma|thylakoid|chlorophyll|light reaction/i,
    "photosynthesis calvin cycle light reaction",
  ],
  [
    /mitosis|meiosis|chromatid|anaphase|metaphase|prophase|telophase|cell cycle/i,
    "cell cycle division mitosis meiosis",
  ],
  [
    /organelle|mitochondri|ribosome|golgi|endoplasmic|nucleus of the cell|plasma membrane/i,
    "cell structure organelles",
  ],
  [/enzyme|protein|carbohydrate|lipid|amino acid/i, "biomolecules"],
  [/ecosystem|food chain|population|biodiversity|ecological/i, "ecology ecosystem population"],
];

export function expandQuery(text: string): string {
  const extra = CONCEPT_LEXICON.filter(([re]) => re.test(text)).map(([, terms]) => terms);
  return extra.length > 0 ? `${text} ${extra.join(" ")}` : text;
}
