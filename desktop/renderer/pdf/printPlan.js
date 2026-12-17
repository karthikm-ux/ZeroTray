export const PRINT_BATCH = 10;

export function printPlan(pages, copies) {
  const batches = [];
  for (let i = 0; i < pages.length; i += PRINT_BATCH) batches.push(pages.slice(i, i + PRINT_BATCH));
  if (batches.length === 1) return [{ pages: batches[0], copies }];
  return Array.from({ length: copies }, () => batches.map((b) => ({ pages: b, copies: 1 }))).flat();
}
