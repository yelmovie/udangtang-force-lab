export interface Spot { id: string; x: number; y: number; r: number }
export function spotAt<S extends Spot>(spots: S[], x: number, y: number, width: number, height: number, pad?: number): S | null;
export function createSpotReader<S extends Spot>(spots: S[], need?: number): {
  press(x: number, y: number, width: number, height: number, pad?: number): { state: 'hit' | 'again' | 'miss'; spot: S | null; done: boolean };
  found(): S[];
};
