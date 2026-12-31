// Line numbers move during edits. Track each rule independently in each file
// so resolving a different warning cannot make room for a new one.
export function countWarnings(warnings) {
  const counts = {};
  for (const { file, ruleId } of warnings) {
    const key = `${file}  ${ruleId}`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort());
}

export function compareWarnings(previous, current) {
  return Object.keys(current)
    .filter((key) => current[key] > (previous[key] ?? 0))
    .map((key) => `${key} (${previous[key] ?? 0} → ${current[key]})`);
}
