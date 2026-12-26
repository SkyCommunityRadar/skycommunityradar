/** Top views of aircraft for the map, nose up, in a 64 × 64 box: one silhouette per family, chosen from the ICAO type.
 * Each outline is written for the right half only (distance from the axis, y) and mirrored. */
type Pt = [number, number];
type Family = "narrow" | "wide" | "quad" | "prop" | "rear" | "light" | "heli";

const outline = (half: Pt[]): string => {
  const right = half.map(([d, y]) => `${32 + d} ${y}`);
  const left = [...half].reverse().filter(([d]) => d > 0).map(([d, y]) => `${32 - d} ${y}`);
  return `M${[...right, ...left].join("L")}Z`;
};
/** Engine nacelle on both sides, `d` from the axis. */
const engines = (d: number, y: number, w: number, h: number): string =>
  [32 + d, 32 - d].map((x) => `M${x - w / 2} ${y + 1.5}Q${x} ${y - 1.5} ${x + w / 2} ${y + 1.5}V${y + h}H${x - w / 2}Z`).join("");
const bar = (x1: number, x2: number, y: number): string => `M${x1} ${y - 0.7}H${x2}V${y + 0.7}H${x1}Z`;

const SHAPES: Record<Family, { size: number; d: string }> = {
  narrow: { size: 30, d: engines(10, 24.5, 4, 8) + outline([[0, 3], [1.6, 5], [2.7, 10], [2.8, 24], [26, 39], [26, 42], [2.8, 36], [2.3, 50], [10, 57], [10, 59.5], [1.2, 57.5], [0, 61]]) },
  wide: { size: 36, d: engines(12, 24.5, 5, 9) + outline([[0, 2], [2, 4], [3.5, 9], [3.6, 22], [29, 40], [30, 43.5], [3.6, 37], [2.8, 50], [12, 57.5], [12, 60], [1.4, 58], [0, 62]]) },
  quad: { size: 40, d: engines(11, 22.5, 4.6, 8) + engines(20, 29.5, 4.6, 8) + outline([[0, 2], [2.2, 4], [3.8, 9], [3.9, 20], [30, 41], [30.5, 44], [3.9, 37], [3, 50], [12.5, 57.5], [12.5, 60], [1.5, 58], [0, 62]]) },
  prop: { size: 28, d: engines(9.5, 21, 3.4, 11) + bar(36.5, 46.5, 20.5) + bar(17.5, 27.5, 20.5) + outline([[0, 5], [1.8, 7], [2.5, 12], [2.5, 25.5], [27, 27.5], [27, 31], [2.5, 33.5], [1.6, 51], [9.5, 53.5], [9.5, 57], [0, 58]]) },
  rear: { size: 27, d: engines(5, 41, 3.6, 9) + outline([[0, 3], [1.4, 6], [2.3, 11], [2.4, 26], [22, 40], [22, 43], [2.4, 38], [1.9, 54], [9.5, 59], [9.5, 61.5], [0, 60.5]]) },
  light: { size: 23, d: bar(24.5, 39.5, 9) + outline([[0, 8], [2.4, 11], [3, 20], [28, 21], [28, 28.5], [3, 30], [1.4, 48], [9.5, 49], [9.5, 54], [0, 55]]) },
  heli: { size: 26, d: `M32 14Q39 17 38 28Q37 36 33.4 38L33 54H37V57H33V60H31V57H27V54H31L30.6 38Q27 36 26 28Q25 17 32 14Z` + "M10.6 5.2L53.4 48L52 49.4L9.2 6.6ZM53.4 6.6L10.6 49.4L9.2 48L52 5.2Z" },
};

const RULES: [RegExp, Family][] = [
  [/^(EC\d|H1\d\d|H60|H64|R22|R44|R66|A109|A119|A139|A169|A189|AS3|AS5|AS6|B06|B407|B412|B429|S76|S92|G2CA|EH10|NH90)/, "heli"],
  [/^(A34|A38|B74|BLCF|A124|A225|IL62|IL76|IL86|IL96|C17$|C17A|C5M|B70|DC8|E3|K35|RJ\d|B46)/, "quad"],
  [/^(A30|A310|A33|A35|A3ST|B76|B77|B78|MD11|DC10|L101|K35R)/, "wide"],
  [/^(AT[4-7]|DH8|D328|SF34|SB20|JS\d|E110|E120|F27|F50|C130|C30J|A400|AN\d|B190|BE20|BE30|BE9|SW4|L410|SH3|C27J|DHC6|DHC7)/, "prop"],
  [/^(CRJ|E135|E145|E45|E35L|E50P|E55P|E545|E550|MD8|MD9|DC9|B71|B72|F70|F100|F28|GL\dT|GLEX|GLF|GA\dC|GALX|G150|G280|C25|C5\d|C6[58]|C700|C750|CL\d|LJ|FA\d|F2TH|F900|H25|HDJT|PC24|BE40|PRM1|T134|T154|EA50)/, "rear"],
  [/^(C1\d\d|C2\d\d|P28|PA\d|DA\d|DV20|SR2|S22T|BE3|BE5|BE7|M20|DR4|TB\d|RV\d|PC6|PC12|TBM|P06|P92|AA5|C72R|C82|C42|ULAC)/, "light"],
];

export function planeShape(type: string | null | undefined): { size: number; d: string } {
  const t = (type ?? "").toUpperCase();
  return SHAPES[RULES.find(([re]) => re.test(t))?.[1] ?? "narrow"];
}
