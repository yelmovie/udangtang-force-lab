export interface ChoiceLock { readonly locked: boolean; left(): number; todo(): string[]; press(action: string, how?: { missed?: boolean; key?: string }): 'lock' | 'block' | 'look' | 'open' | 'pass' }
export function createChoiceLock(rule: { pick: string[]; look: string[]; all?: string[] | null; distinct?: number }): ChoiceLock;
export function rushed(times: number[], now: number, limit?: { taps?: number; ms?: number }): boolean;
