export interface Hit {
  term: string;
  index: number;
}
export function stripDefinitionSection(text: string): string;
export function scanText(text: string): Hit[];
export function collectFiles(root?: string): string[];
export function check(root?: string): string[];
