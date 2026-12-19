// A count with its noun: 1 task, 2 tasks.
export const plural = (n: number, noun: string) => (n === 1 ? `1 ${noun}` : `${n} ${noun}s`)
